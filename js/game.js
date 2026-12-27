/* NİTRO ROTASI — oyun çekirdeği: fizik, yapay zekâ, yarış akışı, kamera */
(function () {
  'use strict';
  const U = NR.U;
  const CFG = NR.CFG;
  const P = CFG.physics;
  const GEAR_BOUNDS = [0, 45, 85, 125, 170, 225, 360];
  // Kalite seviyeleri: [dokunmatik, masaüstü]. 0 = tam görünüm; düşük seviyeler yalnızca
  // çözünürlük/güncelleme sıklığını azaltır, sahnenin görünümü değişmez.
  // dpr: piksel oranı sınırı, shadow/reflect/ai: kaç karede bir güncelleneceği (ai 0 = hiç),
  // smoke: duman ışın adımı, blur/mbSkip: hareket bulanıklığı örnek/hız, rays: güneş ışını örneği, mb: bulanıklık açık.
  // Telefon modu: bulanıklık ve AI yansımaları kapalı, düşük çözünürlük/gölge/yansıma sıklığı.
  const QUALITY = [
    { dpr: [1, 2], shadow: [4, 1], reflect: [6, 1], ai: [0, 6], smoke: [8, 14], blur: [6, 12], mbSkip: [1, 1], rays: [12, 48], mb: [0, 1] },
    { dpr: [0.85, 1.5], shadow: [5, 2], reflect: [8, 2], ai: [0, 12], smoke: [6, 11], blur: [5, 10], mbSkip: [1, 1], rays: [10, 40], mb: [0, 1] },
    { dpr: [0.72, 1], shadow: [6, 2], reflect: [10, 3], ai: [0, 12], smoke: [5, 9], blur: [4, 8], mbSkip: [2, 1], rays: [8, 32], mb: [0, 1] },
    { dpr: [0.6, 1], shadow: [8, 3], reflect: [14, 4], ai: [0, 18], smoke: [4, 6], blur: [3, 6], mbSkip: [2, 2], rays: [6, 24], mb: [0, 1] }
  ];

  function _cmpStandings(a, b) {
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.q - a.q;
  }

  class Game {
    constructor(canvas) {
      this.canvas = canvas;
      this._isTouch = NR.isTouchDevice();
      this.settings = { difficulty: 'normal', laps: CFG.track.defaultLaps, muted: false, map: 'circuit', car: 'hyper', mode: null };
      this.records = {
        easy: { bestLap: null, bestRace: null, wins: 0, races: 0 },
        normal: { bestLap: null, bestRace: null, wins: 0, races: 0 },
        hard: { bestLap: null, bestRace: null, wins: 0, races: 0 }
      };
      this.recordsByMap = { circuit: this.records };
      this._loadSave();
      if (this.settings.mode !== 'mobile' && this.settings.mode !== 'pc') {
        this.settings.mode = this._isTouch ? 'mobile' : 'pc';
      }
      // Grafik profili: 'mobile' = telefon modu (hızlı, düşük hedefler), 'pc' = bilgisayar modu (tam kalite).
      this._profile = this.settings.mode;
      this._qualityLevel = -1;
      this._qualityCfg = null;
      this._perfWarmup = this._profile === 'mobile' ? 40 : 90;
      this._perfFrames = 0;
      this._perfSum = 0;
      this._perfGood = 0;
      this._perfCooldown = 0;
      this._needsRender = true;
      this._shadowFrame = -1;
      this._aiReflectCursor = 0;
      // Dokunmatik cihazlarda MSAA kapalı: telefon GPU'sunda bant genişliği maliyetini kaldırır
      // (bilgisayar modu yüksek iç çözünürlükle telafi eder; masaüstünde değişiklik yok).
      this.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !this._isTouch, powerPreference: 'high-performance' });
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      this._applyDeviceCaps();

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 7000);
      this._applyQuality(0);
      this._selectRecords();

      this.track = new NR.Track(this.scene, this.renderer, NR.mapConfig(this.settings.map));
      this.sceneOptimization = NR.optimizeTrack(this.track);
      this.effects = new NR.Effects(this.scene);
      this.audio = new NR.AudioEngine();
      this.audio.setMuted(this.settings.muted);

      // HUD
      this.hud = new NR.HUD();
      this.hud.mapStatic = { track: this.track };
      this.hud.resize();

      // Durum
      this.state = 'MENU';
      this.prevState = null;
      this.raceTime = 0;
      this.totalLaps = this.settings.laps;
      this.raceDistance = this.totalLaps * this.track.L;
      this.menuTime = 0;
      this.visualTime = 0;
      this.countdown = 0;
      this.lastCountShown = null;
      this.cdHideTimer = 0;
      this.finishDelay = 0;
      this.finishCamTime = 0;
      this.resultsShown = false;
      this.finishPosition = 0;
      this.cameraModeIndex = 0;
      this.camYaw = 0;
      this.camFov = 60;
      this.camPos = new THREE.Vector3();
      this.camLook = new THREE.Vector3();
      this._desiredPos = new THREE.Vector3();
      this._desiredLook = new THREE.Vector3();
      this._desiredFov = 62;
      this._tmpV = new THREE.Vector3();
      this._menuPos = new THREE.Vector3();
      this._menuLook = new THREE.Vector3();
      this._inp = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
      this._inpIdle = { throttle: 0, brake: 0.16, steer: 0, handbrake: false, nitro: false };
      this._inpIdleRoll = { throttle: 0, brake: 0.13, steer: 0, handbrake: false, nitro: false };
      this._obbA = { x: 0, z: 0, fx: 0, fz: 0, rx: 0, rz: 0, hl: 0, hw: 0 };
      this._obbB = { x: 0, z: 0, fx: 0, fz: 0, rx: 0, rz: 0, hl: 0, hw: 0 };
      this._axes = [[0, 0], [0, 0], [0, 0], [0, 0]];
      this._standings = [];
      this._prScratch = { idx: 0, s: 0, lat: 0, tx: 0, tz: 0, rx: 0, rz: 0, dist: 0 };
      this._touchPointers = new Map();
      this._touchBtns = [];
      this.shake = 0;
      this.wrongWay = 0;
      this.keys = new Set();
      this.touch = { left: false, right: false, gas: false, brake: false, drift: false, nitro: false };
      this.debugAutopilot = false;
      this.lastTime = 0;

      // Araçlar
      this.cars = [];
      this.player = null;
      this._buildCars();
      this.totalLaps = this.settings.laps;
      this.raceDistance = this.totalLaps * this.track.L;
      this.resetGrid();

      this.menuTime = 0;
      this.camFov = 46;
      this._snapMenuCamera();
      this._bindEvents();
      this._loop = this._loop.bind(this);
    }

    /* ================= Kayıt ================= */
    _loadSave() {
      try {
        const raw = localStorage.getItem(CFG.storageKey);
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data && data.settings) {
          if (CFG.difficulties[data.settings.difficulty]) this.settings.difficulty = data.settings.difficulty;
          if (CFG.track.lapsOptions.indexOf(Number(data.settings.laps)) >= 0) this.settings.laps = Number(data.settings.laps);
          this.settings.muted = !!data.settings.muted;
          if (Object.prototype.hasOwnProperty.call(NR.maps, data.settings.map)) this.settings.map = data.settings.map;
          if (NR.fleet.some(function (c) { return c.id === data.settings.car; })) this.settings.car = data.settings.car;
          if (data.settings.mode === 'mobile' || data.settings.mode === 'pc') this.settings.mode = data.settings.mode;
        }
        if (data && data.recordsByMap) {
          for (const id of Object.keys(NR.maps)) if (data.recordsByMap[id]) this.recordsByMap[id] = data.recordsByMap[id];
          this.records = this.recordsByMap.circuit || this.records;
        } else if (data && data.records) {
          for (const k of Object.keys(this.records)) {
            if (data.records[k]) {
              const r = data.records[k];
              this.records[k].bestLap = (typeof r.bestLap === 'number' && isFinite(r.bestLap)) ? r.bestLap : null;
              this.records[k].bestRace = (typeof r.bestRace === 'number' && isFinite(r.bestRace)) ? r.bestRace : null;
              this.records[k].wins = Number(r.wins) || 0;
              this.records[k].races = Number(r.races) || 0;
            }
          }
        }
      } catch (e) { /* kayıt okunamadı — sorun değil */ }
    }

    _save() {
      try {
        localStorage.setItem(CFG.storageKey, JSON.stringify({ settings: this.settings, recordsByMap: this.recordsByMap }));
      } catch (e) { /* depolama kapalıysa sessizce geç */ }
    }

    _updateMapInfo() {
      const el = document.getElementById('map-info');
      if (!el) return;
      const tr = this.track, peak = Math.max(...tr.py);
      const type = tr.cfg.theme === 'terrain' ? 'Eğimli çakıl yolu' : tr.cfg.theme === 'city' ? 'Dar şehir sokakları' : 'Geniş asfalt pist';
      el.textContent = type + ' · ' + (tr.L / 1000).toFixed(2) + ' km · ' + tr.cfg.width + ' m genişlik' + (peak > 0.1 ? ' · ' + peak.toFixed(0) + ' m yükselti' : '');
    }

    _selectRecords() {
      const id = this.settings.map;
      if (!this.recordsByMap[id]) this.recordsByMap[id] = {
        easy: { bestLap: null, bestRace: null, wins: 0, races: 0 },
        normal: { bestLap: null, bestRace: null, wins: 0, races: 0 },
        hard: { bestLap: null, bestRace: null, wins: 0, races: 0 }
      };
      this.records = this.recordsByMap[id];
    }

    _releaseScene() {
      this.sceneOptimization.restore();
      for (const car of this.cars) if (car.visual.reflect && car.visual.reflect.dispose) car.visual.reflect.dispose();
      const geometries = new Set(), materials = new Set(), textures = new Set();
      this.scene.traverse(function (obj) {
        if (obj.geometry) geometries.add(obj.geometry);
        if (obj.material) for (const m of (Array.isArray(obj.material) ? obj.material : [obj.material])) materials.add(m);
      });
      for (const m of materials) {
        for (const v of Object.values(m)) if (v && v.isTexture && v.userData.worldOwned) textures.add(v);
        m.dispose();
      }
      for (const g of geometries) g.dispose();
      for (const t of textures) t.dispose();
    }

    _changeWorld() {
      this._releaseScene();
      NR.resetWorldDetailCache();
      this.scene = new THREE.Scene();
      this.track = new NR.Track(this.scene, this.renderer, NR.mapConfig(this.settings.map));
      this.sceneOptimization = NR.optimizeTrack(this.track);
      this.effects = new NR.Effects(this.scene);
      this.cars = []; this._buildCars();
      this._selectRecords();
      this.hud.mapStatic = { track: this.track };
      this.hud.buildMinimapBg();
      this._updateMapInfo();
      this.resetGrid();
      this.reflectionFrame = 0;
      this._shadowFrame = -1;
      this._aiReflectCursor = 0;
      this._aiEnvReady = false;
      this._needsRender = true;
      this._snapMenuCamera();
      this.hud.renderRecords(this.records, this.settings.difficulty);
      this._save();
    }

    _changeCar() {
      const car = this.player, old = car.visual;
      if (old.reflect && old.reflect.dispose) old.reflect.dispose();
      this.scene.remove(old.group);
      const geometry = new Set(), material = new Set();
      old.group.traverse(function (o) {
        if (o.geometry) geometry.add(o.geometry);
        if (o.material) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) material.add(m);
      });
      for (const g of geometry) g.dispose();
      for (const m of material) m.dispose();
      const def = NR.fleet.find(c => c.id === this.settings.car) || NR.fleet[0];
      car.def = Object.assign({}, def, { name: 'SEN' });
      car.colorHex = def.color; car.colorCss = U.hexToCss(def.color);
      car.visual = NR.createCar(car.def, true);
      NR.optimizeCar(car.visual, car.def, true);
      this.scene.add(car.visual.group);
      car._tailState = 0;
      this._applyVisual(car, 0, true);
      this.reflectionFrame = 0;
      this._shadowFrame = -1;
      this._aiReflectCursor = 0;
      this._needsRender = true;
      this._save();
    }

    /* ================= Araçları oluştur ================= */
    _buildCars() {
      const self = this;
      const mk = function (def, id, isPlayer, gridIndex) {
        const visual = NR.createCar(def, isPlayer);
        NR.optimizeCar(visual, def, isPlayer);
        self.scene.add(visual.group);
        const car = {
          id: id, def: def, name: def.name, isPlayer: isPlayer,
          colorHex: def.color, colorCss: U.hexToCss(def.color),
          visual: visual, gridIndex: gridIndex,
          x: 0, z: 0, yaw: 0, vx: 0, vz: 0, vf: 0, vl: 0, speed: 0, slip: 0,
          steer: 0, power: 1, nitro: 0.6, boost: false, boosting: false, braking: false, handbrake: false,
          throttle: 0, idx: 0, s: 0, lat: 0, prevS: 0, q: 0, behind: 0,
          wheelSpin: 0, roll: 0, pitch: 0, wallContact: null,
          completedLaps: 0, lapStart: 0, lastLap: null, bestLap: null, lapTimes: [],
          finished: false, finishTime: null,
          hitSoundCooldown: 0, smokeAcc: 0, nitroAcc: 0, boostFx: 0, _wasBoosting: false,
          ai: isPlayer ? null : {
            skill: def.skill || 1, bias: def.bias || 0, basePower: 0.9, powerCur: 1,
            aLat: 16, lastSteer: 0, stuck: 0, recoveries: 0,
            inp: { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false }, wp: {}
          }
        };
        return car;
      };
      const selected = NR.fleet.find(function (c) { return c.id === self.settings.car; }) || NR.fleet[0];
      this.cars.push(mk(Object.assign({}, selected, { name: 'SEN' }), 0, true, 5));
      for (let i = 0; i < CFG.drivers.length; i++) {
        this.cars.push(mk(CFG.drivers[i], i + 1, false, i));
      }
      this.player = this.cars[0];
    }

    resetGrid() {
      const tr = this.track, L = tr.L;
      this.totalLaps = this.settings.laps;
      this.raceDistance = this.totalLaps * L;
      this.raceTime = 0;
      for (const car of this.cars) {
        const slot = CFG.grid[car.gridIndex];
        const sStart = U.wrap(tr.sLine - slot.behind, 0, L);
        const w = tr.worldAt(sStart, slot.lat);
        car.x = w.x; car.z = w.z; car.yaw = w.yaw;
        car.vx = 0; car.vz = 0; car.vf = 0; car.vl = 0; car.speed = 0; car.slip = 0;
        car.steer = 0; car.nitro = 0.6; car.boost = false; car.boosting = false;
        car.braking = false; car.handbrake = false; car.throttle = 0; car.power = 1;
        car.wallContact = null; car.hitSoundCooldown = 0; car.smokeAcc = 0; car.nitroAcc = 0;
        car.boostFx = 0; car._wasBoosting = false; car.roll = 0; car.pitch = 0; car.wheelSpin = 0;
        const pr = tr.project(car.x, car.z, Math.round(sStart / tr.segLen) % tr.N);
        car.idx = pr.idx; car.s = pr.s; car.lat = pr.lat; car.prevS = pr.s;
        car.q = -slot.behind; car.behind = slot.behind;
        car.completedLaps = 0; car.lapStart = 0; car.lastLap = null; car.bestLap = null;
        car.lapTimes = []; car.finished = false; car.finishTime = null;
        if (car.ai) {
          const diff = CFG.difficulties[this.settings.difficulty];
          car.ai.basePower = car.ai.skill * diff.power;
          car.ai.aLat = diff.aLat * (0.985 + 0.015 * car.ai.skill);
          car.ai.powerCur = 1; car.ai.stuck = 0; car.ai.lastSteer = 0; car.ai.recoveries = 0;
          car.power = car.ai.basePower;
        }
        this._applyVisual(car, 0.016, true);
      }
      this.wrongWay = 0;
      this.shake = 0;
      if (this.hud) this.hud.setWrongWay(false);
    }

    /* ================= Olay bağlama ================= */
    _bindEvents() {
      const self = this;
      const $ = function (id) { return document.getElementById(id); };
      const on = function (id, ev, fn) { const el = $(id); if (el) el.addEventListener(ev, fn); };

      const mapSelect = $('map-select'), carSelect = $('car-select');
      mapSelect.value = self.settings.map; carSelect.value = self.settings.car;
      on('map-select', 'change', function () {
        if (self.state !== 'MENU' || self.worldBusy) return;
        const next = mapSelect.value;
        if (!Object.prototype.hasOwnProperty.call(NR.maps, next) || next === self.settings.map) return;
        self.worldBusy = true; self.hud.setLoading(true, 'Harita hazırlanıyor…');
        requestAnimationFrame(function () { setTimeout(function () {
          try { self.settings.map = next; self._changeWorld(); }
          finally { self.worldBusy = false; self.hud.setLoading(false); }
        }, 0); });
      });
      on('car-select', 'change', function () {
        if (self.state !== 'MENU' || self.worldBusy || !NR.fleet.some(c => c.id === carSelect.value)) return;
        self.settings.car = carSelect.value; self._changeCar();
      });
      on('btn-start', 'click', function () { if (!self.worldBusy) { self.audio.unlock(); self.startRace(); } });
      on('btn-pause', 'click', function () { self.togglePause(); });
      on('btn-mute', 'click', function () { self.audio.unlock(); self.toggleMute(); });
      on('btn-resume', 'click', function () { self.resume(); });
      on('btn-restart-pause', 'click', function () { self.startRace(); });
      on('btn-menu-pause', 'click', function () { self.toMenu(); });
      on('btn-restart', 'click', function () { self.startRace(); });
      on('btn-menu', 'click', function () { self.toMenu(); });

      document.querySelectorAll('[data-diff]').forEach(function (b) {
        b.addEventListener('click', function () {
          const d = b.getAttribute('data-diff');
          if (!CFG.difficulties[d]) return;
          self.settings.difficulty = d; self.audio.unlock(); self.audio.click();
          self._save(); self.hud.setMenuSelection(self.settings.difficulty, self.settings.laps, self.settings.mode);
          self.hud.renderRecords(self.records, self.settings.difficulty);
        });
      });
      document.querySelectorAll('[data-laps]').forEach(function (b) {
        b.addEventListener('click', function () {
          const n = Number(b.getAttribute('data-laps'));
          if (CFG.track.lapsOptions.indexOf(n) < 0) return;
          self.settings.laps = n; self.audio.unlock(); self.audio.click();
          self._save(); self.hud.setMenuSelection(self.settings.difficulty, self.settings.laps, self.settings.mode);
        });
      });
      document.querySelectorAll('[data-mode]').forEach(function (b) {
        b.addEventListener('click', function () {
          self.audio.unlock(); self.audio.click();
          self.setMode(b.getAttribute('data-mode'));
        });
      });

      // Dokunmatik cihaz sınıfı: kaba işaretçi, gerçek dokunma veya hover yokluğu
      const enableTouch = function () { document.body.classList.add('touch'); };
      if (self._isTouch) enableTouch();
      window.addEventListener('touchstart', enableTouch, { passive: true, once: true });

      // Dokunmatikte ek düğmeler: kamera, yola dön, tam ekran
      on('btn-cam', 'click', function () { self.audio.unlock(); self.cycleCamera(); });
      on('btn-reset', 'click', function () { self.audio.unlock(); self.resetPlayerToTrack(); });
      on('btn-fs', 'click', function () { self.audio.unlock(); self.toggleFullscreen(); });
      on('btn-fs-menu', 'click', function () { self.audio.unlock(); self.toggleFullscreen(); });
      const el = document.documentElement;
      if (!(el.requestFullscreen || el.webkitRequestFullscreen)) document.body.classList.add('no-fs');
      const onFsChange = function () {
        self._onResize();
        setTimeout(function () { self._onResize(); }, 120);
        setTimeout(function () { self._onResize(); }, 420);
      };
      document.addEventListener('fullscreenchange', onFsChange);
      document.addEventListener('webkitfullscreenchange', onFsChange);
      window.addEventListener('orientationchange', function () {
        setTimeout(function () { self._onResize(); }, 120);
        setTimeout(function () { self._onResize(); }, 420);
      });
      if (window.screen && screen.orientation && screen.orientation.addEventListener) {
        screen.orientation.addEventListener('change', function () { self._onResize(); });
      }

      // Dokunmatik kontroller: her düğme kendi pointerId'lerini izler; çoklu dokunuş desteklenir
      self._touchBtns = document.querySelectorAll('[data-act]');
      const touchWrap = $('touch');
      if (touchWrap) touchWrap.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
      self._touchBtns.forEach(function (b) {
        const act = b.getAttribute('data-act');
        if (window.PointerEvent) {
          b.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            try { b.setPointerCapture(e.pointerId); } catch (err) { /* yok say */ }
            self._pressTouch(act, e.pointerId);
          });
          const up = function (e) { self._releaseTouchPointer(act, e.pointerId); };
          b.addEventListener('pointerup', up);
          b.addEventListener('pointercancel', up);
          b.addEventListener('lostpointercapture', up);
        } else {
          // Pointer Events olmayan eski tarayıcılar için dokunma/fare yedeği
          let tid = null;
          b.addEventListener('touchstart', function (e) {
            e.preventDefault();
            tid = e.changedTouches[0].identifier;
            self._pressTouch(act, 't' + tid);
          }, { passive: false });
          const end = function () { if (tid != null) { self._releaseTouchPointer(act, 't' + tid); tid = null; } };
          b.addEventListener('touchend', end);
          b.addEventListener('touchcancel', end);
          b.addEventListener('mousedown', function (e) { e.preventDefault(); self._pressTouch(act, 'm'); });
          b.addEventListener('mouseup', function () { self._releaseTouchPointer(act, 'm'); });
          b.addEventListener('mouseleave', function () { self._releaseTouchPointer(act, 'm'); });
        }
        b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      });

      window.addEventListener('keydown', function (e) {
        if (e.target && ['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
        const c = e.code;
        if (c === 'ArrowUp' || c === 'ArrowDown' || c === 'ArrowLeft' || c === 'ArrowRight' || c === 'Space') e.preventDefault();
        if (e.repeat) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        self.keys.add(c);
        if (c === 'Escape' || c === 'KeyP') self.togglePause();
        else if (c === 'KeyM') { self.audio.unlock(); self.toggleMute(); }
        else if (c === 'KeyC') self.cycleCamera();
        else if (c === 'KeyR') { if (self.state === 'RACING') self.resetPlayerToTrack(); }
        else if (c === 'Enter') {
          if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
          if (self.state === 'MENU') { self.audio.unlock(); self.startRace(); }
          else if (self.state === 'FINISHED' && self.resultsShown) { self.audio.unlock(); self.startRace(); }
        } else if (c === 'Space' && self.state === 'PAUSED') { self.resume(); }
        self.audio.unlock();
      });
      window.addEventListener('keyup', function (e) { self.keys.delete(e.code); });
      window.addEventListener('blur', function () {
        self.keys.clear();
        self._releaseTouch();
        if (self.state === 'RACING' || self.state === 'COUNTDOWN') self.pause();
      });
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          self._releaseTouch();
          if (self.state === 'RACING' || self.state === 'COUNTDOWN') self.pause();
        } else {
          self.lastTime = performance.now();
        }
      });
      window.addEventListener('resize', function () { self._onResize(); });
      if (window.visualViewport && window.visualViewport.addEventListener) {
        window.visualViewport.addEventListener('resize', function () { self._onResize(); });
      }
      window.addEventListener('pointerdown', function () { self.audio.unlock(); }, { once: true });
    }

    /* ================= Dokunmatik girdi yardımcıları ================= */
    _setTouchAct(act, on) {
      if (this.touch[act] === on) return;
      this.touch[act] = on;
      const btns = this._touchBtns;
      for (let i = 0; i < btns.length; i++) {
        if (btns[i].getAttribute('data-act') === act) btns[i].classList.toggle('active', on);
      }
    }

    _pressTouch(act, id) {
      this.audio.unlock();
      this.keys.clear();
      let set = this._touchPointers.get(act);
      if (!set) { set = new Set(); this._touchPointers.set(act, set); }
      set.add(id);
      this._setTouchAct(act, true);
    }

    _releaseTouchPointer(act, id) {
      const set = this._touchPointers.get(act);
      if (!set) return;
      set.delete(id);
      if (set.size === 0) { this._touchPointers.delete(act); this._setTouchAct(act, false); }
    }

    _releaseTouch() {
      this._touchPointers.clear();
      for (const k of Object.keys(this.touch)) this.touch[k] = false;
      const btns = this._touchBtns;
      for (let i = 0; i < btns.length; i++) btns[i].classList.remove('active');
    }

    /* ================= Tam ekran ================= */
    _fullscreenElement() {
      return document.fullscreenElement || document.webkitFullscreenElement || null;
    }

    toggleFullscreen() {
      const el = document.documentElement;
      try {
        if (!this._fullscreenElement()) {
          const req = el.requestFullscreen || el.webkitRequestFullscreen;
          if (!req) return;
          const p = req.call(el, { navigationUI: 'hide' });
          if (p && p.then) p.then(function () { NR.lockLandscape(); }).catch(function () {});
          else NR.lockLandscape();
        } else {
          const exit = document.exitFullscreen || document.webkitExitFullscreen;
          if (exit) {
            const p = exit.call(document);
            if (p && p.catch) p.catch(function () {});
          }
        }
      } catch (e) { /* tam ekran reddedildi — sorun değil */ }
    }

    /* ================= Kalite / çözünürlük ölçekleme ================= */
    // Profilo göre yansıma küpü, gölge haritası, PMREM sıklığı ve doku anizotropisi.
    _applyDeviceCaps() {
      const mobile = this._profile === 'mobile';
      NR.cubeSizeP = mobile ? 128 : 512;
      NR.cubeSizeAI = mobile ? 96 : 256;
      NR.pmremEvery = mobile ? 4 : 2;
      NR.shadowSize = mobile ? 512 : 2048;
      if (this.renderer) NR.maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), mobile ? 4 : 16);
      if (NR.optimization) {
        NR.optimization.highDistance = mobile ? 18 : 38;
        NR.optimization.billboardDistance = mobile ? 70 : 105;
      }
    }

    _applyShadowSize() {
      const sun = this.track && this.track.sun;
      if (!sun || !sun.shadow) return;
      const res = NR.shadowSize || 2048;
      if (sun.shadow.mapSize.x !== res) {
        sun.shadow.mapSize.set(res, res);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
      this._shadowFrame = -1;
      this._needsRender = true;
    }

    _applyAniso() {
      const v = NR.maxAniso || 4, seen = new Set();
      this.scene.traverse(function (o) {
        const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null;
        if (!mats) return;
        for (const m of mats) {
          for (const k in m) {
            const tex = m[k];
            if (!tex || !tex.isTexture || tex.isRenderTargetTexture || tex.isCubeTexture || tex.isFramebufferTexture || seen.has(tex)) continue;
            seen.add(tex);
            if (tex.anisotropy !== v) { tex.anisotropy = v; tex.needsUpdate = true; }
          }
        }
      });
    }

    // Yansıma küplerini yeni boyutla hemen yeniden üretir; eski dokuya bakan envMap kalmaz.
    _rebuildReflections() {
      const cars = this.cars;
      if (!cars || !cars.length) return;
      for (const car of cars) {
        const r = car.visual.reflect;
        if (r && r.dispose) r.dispose();
      }
      for (const car of cars) {
        const r = car.visual.reflect;
        if (r) r(this.renderer, this.scene);
      }
      this.reflectionFrame = 0;
      this._aiReflectCursor = 0;
      this._aiEnvReady = true;
    }

    // Menüdeki "TELEFON MODU" / "BİLGİSAYAR MODU" seçimi; anında uygulanır ve kaydedilir.
    setMode(mode) {
      if (mode !== 'mobile' && mode !== 'pc') return;
      if (this.settings.mode === mode) return;
      this.settings.mode = mode;
      this._profile = mode;
      this._applyDeviceCaps();
      this._rebuildReflections();
      this._applyShadowSize();
      this._applyAniso();
      this._qualityLevel = -1;
      this._qualityCfg = null;
      this._perfWarmup = 20;
      this._applyQuality(0);
      this._save();
      if (this.hud) this.hud.setMenuSelection(this.settings.difficulty, this.settings.laps, this.settings.mode);
    }

    _applyQuality(level) {
      level = U.clamp(level | 0, 0, QUALITY.length - 1);
      if (level === this._qualityLevel && this._qualityCfg) return;
      const mobile = this._profile === 'mobile';
      const q = QUALITY[level], t = mobile ? 0 : 1;
      this._qualityLevel = level;
      this._qualityCfg = {
        dpr: q.dpr[t], shadow: q.shadow[t], reflect: q.reflect[t], ai: q.ai[t], smoke: q.smoke[t],
        blur: q.blur[t], mbSkip: q.mbSkip[t], rays: q.rays[t], mb: q.mb[t]
      };
      if (NR.setSmokeSteps) NR.setSmokeSteps(q.smoke[t]);
      if (NR.motionBlur && NR.motionBlur.settings) {
        NR.motionBlur.settings.taps = q.blur[t];
        NR.motionBlur.settings.interval = q.mbSkip[t];
        NR.motionBlur.settings.enabled = !!q.mb[t];
      }
      if (NR.setGodRaySamples) NR.setGodRaySamples(q.rays[t]);
      this._perfFrames = 0;
      this._perfSum = 0;
      this._perfGood = 0;
      this._perfCooldown = mobile ? 1.5 : 2.5;
      this._shadowFrame = -1;
      this._needsRender = true;
      this._applyPixelRatio();
    }

    _applyPixelRatio() {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      const cap = this._qualityCfg ? this._qualityCfg.dpr : 2;
      this.pixelRatio = Math.min(window.devicePixelRatio || 1, cap);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.renderer.setSize(w, h, false);
      if (this.camera) {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
    }

    // Kare süresini pencere pencere ölçer; yalnızca güncelleme sıklığı/çözünürlük kademesi değişir.
    _samplePerf(raw) {
      if (this._perfWarmup > 0) { this._perfWarmup--; return; }
      if (document.hidden || this.worldBusy) return;
      if (!(raw > 0) || raw > 0.25) { this._perfFrames = 0; this._perfSum = 0; return; }
      if (this._perfCooldown > 0) { this._perfCooldown -= raw; return; }
      this._perfFrames++;
      this._perfSum += raw;
      const touch = this._profile === 'mobile';
      if (this._perfFrames < (touch ? 30 : 50)) return;
      const avg = this._perfSum / this._perfFrames;
      this._perfFrames = 0;
      this._perfSum = 0;
      const slow = touch ? 0.0225 : 0.023;
      const fast = touch ? 0.0125 : 0.0135;
      let next = this._qualityLevel;
      if (avg > slow && this._qualityLevel < QUALITY.length - 1) {
        next = this._qualityLevel + 1;
      } else if (avg < fast && this._qualityLevel > 0) {
        this._perfGood++;
        if (this._perfGood >= 4) { next = this._qualityLevel - 1; this._perfGood = 0; }
      } else {
        this._perfGood = Math.min(0, this._perfGood + 1);
      }
      if (next !== this._qualityLevel) {
        const down = next > this._qualityLevel;
        this._applyQuality(next);
        // Düşürdükten hemen sonra tekrar yükselmesin: birkaç ölçüm penceresi bekle.
        if (down) this._perfGood = -4;
      }
    }

    _onResize() {
      this._applyPixelRatio();
      if (this.hud) this.hud.resize();
      this._needsRender = true;
    }

    /* ================= Başlat / menü ================= */
    start() {
      this._updateMapInfo();
      this.hud.setMenuSelection(this.settings.difficulty, this.settings.laps, this.settings.mode);
      this.hud.setMuted(this.settings.muted);
      this.hud.renderRecords(this.records, this.settings.difficulty);
      this.hud.buildLeaderboard(this.cars);
      this.state = 'MENU';
      this.menuTime = 0;
      this.hud.setScreen('menu');
      this.hud.setLoading(false);
      this._needsRender = true;
      this.lastTime = performance.now();
      requestAnimationFrame(this._loop);
    }

    _loop(now) {
      requestAnimationFrame(this._loop);
      const raw = (now - this.lastTime) / 1000;
      this.lastTime = now;
      let dt = raw;
      if (!isFinite(dt) || dt < 0) dt = 0;
      if (dt > 0.05) dt = 0.05;
      const frozen = this.state === 'PAUSED' || (this.state === 'FINISHED' && this.resultsShown);
      if (frozen && !this._needsRender) return;
      this.update(dt);
      this._needsRender = false;
      this.render();
      if (!frozen) this._samplePerf(raw);
    }

    render() {
      this.sceneOptimization.restore();
      for (const car of this.cars) if (car.visual.updateLod) car.visual.updateLod(this.camera);
      const cfg = this._qualityCfg || QUALITY[0];
      const v = this.player && this.player.visual;
      this.reflectionFrame = (this.reflectionFrame || 0) + 1;
      if (v && v.reflect && this.reflectionFrame % cfg.reflect === 0) v.reflect(this.renderer, this.scene);
      if (cfg.ai > 0) {
        if (this.reflectionFrame % cfg.ai === 0) {
          const cars = this.cars, n = cars.length, p = this.player;
          for (let k = 0; k < n; k++) {
            const idx = (this._aiReflectCursor + k) % n, c = cars[idx];
            if (c.isPlayer || !c.visual.reflect) continue;
            const dx = c.x - p.x, dz = c.z - p.z;
            if (dx * dx + dz * dz >= 7225) continue;
            c.visual.reflect(this.renderer, this.scene);
            this._aiReflectCursor = (idx + 1) % n;
            break;
          }
        }
      } else if (!this._aiEnvReady) {
        // Telefon modu: rakip yansıma küpleri yalnızca bir kez doldurulur, her karede yenilenmez.
        this._aiEnvReady = true;
        for (const c of this.cars) if (!c.isPlayer && c.visual.reflect) c.visual.reflect(this.renderer, this.scene);
      }
      this.sceneOptimization.update(this.camera);
      this.renderer.shadowMap.autoUpdate = false;
      const sf = this._shadowFrame;
      this.renderer.shadowMap.needsUpdate = sf < 0 || sf % cfg.shadow === 0;
      this._shadowFrame = sf < 0 ? 1 : sf + 1;
      this.renderer.render(this.scene, this.camera);
      NR.motionBlur(this.renderer, this.camera, this.scene);
      NR.godRays(this.renderer, this.camera);
    }

    startRace() {
      this.audio.unlock(); this.audio.click();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      this._releaseTouch();
      this.totalLaps = this.settings.laps;
      this.resetGrid();
      this.state = 'COUNTDOWN';
      this._needsRender = true;
      this._shadowFrame = -1;
      this._aiReflectCursor = 0;
      this.reflectionFrame = 0;
      this.countdown = 3.0;
      this.lastCountShown = null;
      this.cdHideTimer = 0;
      this.raceTime = 0;
      this.finishDelay = 0; this.finishCamTime = 0; this.resultsShown = false;
      this.finishPosition = 0;
      this.shake = 0; this.wrongWay = 0;
      this.cameraModeIndex = 0;
      this.hud.buildLeaderboard(this.cars);
      this.hud.updateLeaderboard(this.cars.slice(), this.player, 0, this.totalLaps);
      this.hud.setScreen('none');
      this.hud.hideMessage();
      this.hud.setWrongWay(false);
      this.hud.setCountdown(null);
      this.track.setStartLights('off');
      this.audio.lastGear = 1;
      this.camYaw = this.player.yaw;
      this._snapCamera();
      this.hud.setNitro(true);
      this._updateHud();
      this._drawMinimapOnly();
    }

    toMenu() {
      this.state = 'MENU';
      this.menuTime = 0;
      this._needsRender = true;
      this._shadowFrame = -1;
      this.finishDelay = 0; this.resultsShown = false;
      this.hud.setCountdown(null);
      this.hud.hideMessage();
      this.hud.setWrongWay(false);
      this.hud.setNitro(false);
      this.track.setStartLights('off');
      this.audio.lastGear = 1;
      this.audio.update({ speed: 0, throttle: 0, slip: 0, boosting: false, active: false });
      this.resetGrid();
      this.hud.setMenuSelection(this.settings.difficulty, this.settings.laps);
      this.hud.renderRecords(this.records, this.settings.difficulty);
      this.hud.setScreen('menu');
      this.camFov = 46;
      this._snapMenuCamera();
    }

    toggleMute() {
      this.settings.muted = !this.settings.muted;
      this.audio.setMuted(this.settings.muted);
      this.hud.setMuted(this.settings.muted);
      this._save();
    }

    /* ================= Duraklatma ================= */
    pause() {
      if (this.state !== 'RACING' && this.state !== 'COUNTDOWN') return;
      this.prevState = this.state;
      this.state = 'PAUSED';
      this.keys.clear();
      this._releaseTouch();
      this.audio.update({ speed: 0, throttle: 0, slip: 0, boosting: false, active: false });
      this.hud.setScreen('pause');
    }

    resume() {
      if (this.state !== 'PAUSED') return;
      this.state = this.prevState || 'RACING';
      this.prevState = null;
      this._needsRender = true;
      this.hud.setScreen('none');
      this.audio.unlock();
      this.lastTime = performance.now();
    }

    togglePause() {
      if (this.state === 'PAUSED') this.resume();
      else if (this.state === 'RACING' || this.state === 'COUNTDOWN') { this.audio.click(); this.pause(); }
    }

    cycleCamera() {
      if (this.state === 'MENU' || this.state === 'PAUSED') return;
      this.cameraModeIndex = (this.cameraModeIndex + 1) % CFG.cameraModes.length;
      const mode = CFG.cameraModes[this.cameraModeIndex];
      if (this.state === 'RACING' || this.state === 'COUNTDOWN') {
        this.camYaw = this.player.yaw;
        this._snapCamera();
        this.hud.showCamPill(mode.name);
      }
      this.audio.click();
    }

    /* ================= Girdi ================= */
    _getPlayerInput() {
      const k = this.keys, t = this.touch, inp = this._inp;
      const left = k.has('KeyA') || k.has('ArrowLeft') || t.left;
      const right = k.has('KeyD') || k.has('ArrowRight') || t.right;
      const gas = k.has('KeyW') || k.has('ArrowUp') || t.gas;
      const brake = k.has('KeyS') || k.has('ArrowDown') || t.brake;
      const drift = k.has('Space') || t.drift;
      const nitro = k.has('ShiftLeft') || k.has('ShiftRight') || t.nitro;
      inp.throttle = gas ? 1 : 0;
      inp.brake = brake ? 1 : 0;
      inp.steer = (right ? 1 : 0) - (left ? 1 : 0);
      inp.handbrake = drift;
      inp.nitro = nitro;
      return inp;
    }

    /* ================= Araç fiziği ================= */
    _stepCar(car, inp, dt) {
      if (dt <= 0) return;
      let fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
      let rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
      let vf = car.vx * fx + car.vz * fz;
      let vl = car.vx * rx + car.vz * rz;

      // Direksiyon yumuşatma
      const steerTarget = U.clamp(inp.steer || 0, -1, 1);
      const sRate = P.steerRate * (Math.abs(steerTarget) < 0.01 ? 1.2 : 1);
      car.steer += U.clamp(steerTarget - car.steer, -sRate * dt, sRate * dt);

      const power = car.power || 1;
      const boostOn = !!car.boost && inp.throttle > 0;
      let vmax = P.vmaxBase * power + (boostOn ? P.nitroTopExtra : 0);
      const accel = P.accelBase * power;
      const throttle = inp.throttle || 0;
      const brake = inp.brake || 0;

      if (throttle > 0) {
        if (vf < -0.5) {
          vf += P.brake * throttle * dt;
        } else {
          const r = Math.max(0, vf / vmax);
          vf += accel * throttle * (1 - Math.pow(r, 2.2)) * dt;
          if (boostOn) vf += P.nitroAccel * throttle * (1 - 0.35 * Math.min(1, vf / vmax)) * dt;
        }
      }
      if (brake > 0) {
        if (vf > 0.4) {
          vf -= P.brake * brake * dt;
          if (vf < 0) vf = 0;
        } else {
          vf -= P.reverseAccel * brake * dt;
          if (vf < -P.reverseMax) vf = -P.reverseMax;
        }
      }
      const hb = !!inp.handbrake;
      if (hb && Math.abs(vf) > 0.8) {
        vf -= Math.sign(vf) * P.handbrakeDecel * dt;
      }
      if (this.track.cfg.elevation) {
        const alignment = Math.cos(U.wrapAngle(car.yaw - this.track.yaw[car.idx]));
        vf -= 9.81 * this.track.gradeAt(car.s) * alignment * dt;
      }
      // Hava direnci, yuvarlanma ve motor freni
      vf -= (P.aeroDrag * vf * Math.abs(vf) + P.rollRes * vf + P.coast * vf) * dt;
      // Aşırı hızı yumuşakça sınırla
      if (vf > vmax) vf -= (vf - vmax) * Math.min(1, 1.4 * dt);
      // Yanal tutunma
      const grip = hb ? P.gripHandbrake : P.grip * (this.track.cfg.theme === 'terrain' ? 0.78 : 1);
      vl *= Math.exp(-grip * dt);
      // Çok düşük hızda sıfıra oturt
      if (throttle === 0 && brake === 0 && Math.abs(vf) < 0.12) vf = 0;

      const vx = fx * vf + rx * vl;
      const vz = fz * vf + rz * vl;

      // Dönüş
      const absV = Math.abs(vf);
      const speedFactor = Math.min(1, absV / 5);
      let yawRate = car.steer * (P.yawBase / (1 + absV / P.yawSpeedDiv)) * speedFactor;
      if (hb) yawRate *= 1.28;
      if (absV > 0.05) car.yaw -= yawRate * Math.sign(vf) * dt;

      car.x += vx * dt;
      car.z += vz * dt;
      car.vx = vx; car.vz = vz;
      car.vf = vf; car.vl = vl;
      car.speed = Math.hypot(vx, vz);
      car.slip = Math.abs(vl);
      car.braking = (brake > 0.1 && vf > 0.3) || (hb && absV > 0.8);
      car.handbrake = hb;
      car.throttle = throttle;
    }

    _constrainCar(car, dt) {
      const tr = this.track, limit = tr.limitLat;
      const pr = tr.project(car.x, car.z, car.idx, this._prScratch);
      let lat = pr.lat, impact = 0;
      car.wallContact = null;
      if (Math.abs(lat) > limit) {
        const sign = lat > 0 ? 1 : -1;
        const over = Math.abs(lat) - limit;
        car.x -= pr.rx * sign * over;
        car.z -= pr.rz * sign * over;
        const vn = (car.vx * pr.rx + car.vz * pr.rz) * sign;
        if (vn > 0) {
          car.vx -= pr.rx * sign * vn * P.wallBounce;
          car.vz -= pr.rz * sign * vn * P.wallBounce;
          const loss = U.clamp(1 - vn * 0.018, 0.74, 1);
          car.vx *= loss; car.vz *= loss;
          impact = vn;
        }
        const fr = Math.max(0, 1 - 0.5 * dt);
        car.vx *= fr; car.vz *= fr;
        const pr2 = tr.project(car.x, car.z, pr.idx, this._prScratch);
        car.idx = pr2.idx; car.s = pr2.s; car.lat = sign * limit;
        car.wallContact = {
          x: car.x + pr2.rx * sign * P.carHalfWidth,
          z: car.z + pr2.rz * sign * P.carHalfWidth,
          nx: -pr2.rx * sign, nz: -pr2.rz * sign
        };
      } else {
        car.idx = pr.idx; car.s = pr.s; car.lat = lat;
      }
      const ds = U.wrap(car.s - car.prevS + tr.L / 2, 0, tr.L) - tr.L / 2;
      car.prevS = car.s;
      car.q += ds;
      return impact;
    }

    _updateNitro(car, inp, dt) {
      const want = inp.nitro && inp.throttle > 0 && car.nitro > 0.02 && car.vf > 1.5;
      if (want && !car._wasBoosting && car.isPlayer) this.audio.boostStart();
      car.boost = want;
      if (want) {
        car.nitro = Math.max(0, car.nitro - P.nitroDrain * dt);
        car.nitroAcc += dt;
        while (car.nitroAcc > 0.028) {
          car.nitroAcc -= 0.028;
          const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
          const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
          const side = Math.random() > 0.5 ? 0.43 : -0.43;
          this.effects.nitroTrail(car.x + fx * 2.4 + rx * side, this.track.heightAt(car.s) + 0.45, car.z + fz * 2.4 + rz * side, car.vx, car.vz);
        }
        car.boostFx = 1;
      } else {
        let regen = P.nitroRegen * (car.isPlayer ? 1 : 1.65);
        if (car.slip > 2.2 && car.speed > 8) regen += P.nitroDriftRegen * Math.min(1, (car.slip - 2.2) / 5);
        car.nitro = Math.min(1, car.nitro + regen * dt);
        car.boostFx = Math.max(0, car.boostFx - dt * 2.5);
      }
      car._wasBoosting = want;
    }

    /* ================= Yapay zekâ sürücü ================= */
    _aiInput(car, dt) {
      const ai = car.ai, tr = this.track, diff = CFG.difficulties[this.settings.difficulty];
      const L = tr.L, N = tr.N, seg = tr.segLen;
      const out = ai.inp;

      if (car.finished) {
        car.power = ai.basePower * 0.9;
        out.throttle = 0; out.brake = 0.2; out.steer = ai.lastSteer * 0.35; out.handbrake = false; out.nitro = false;
        return out;
      }

      // Lastik bandı: geride kalan hafifçe hızlanır, çok öndeki hafifçe yavaşlar
      const gap = this.player.q - car.q;
      let rubber = 1;
      if (gap > 18) rubber = 1 + Math.min(diff.rubberUp, (gap - 18) * 0.0005);
      else if (gap < -18) rubber = 1 - Math.min(diff.rubberDown, (-gap - 18) * 0.0002);
      ai.powerCur = U.damp(ai.powerCur, rubber, 1.2, dt);
      car.power = ai.basePower * ai.powerCur;

      const speed = Math.max(0, car.vf);
      const maxYawBase = P.yawBase / (1 + speed / P.yawSpeedDiv);

      // 1) Viraj hızı hedefi (ileriye bakış + fren mesafesi)
      let targetSpeed = P.vmaxBase * car.power * 1.04;
      const aLat = ai.aLat * (tr.cfg.theme === 'terrain' ? 0.64 : tr.cfg.theme === 'city' ? 0.78 : 1);
      const brakeDecel = 26.0;
      const lookDist = 22 + speed * 1.5 + speed * speed * 0.016;
      const steps = Math.min(230, Math.ceil(lookDist / seg));
      for (let k = 3; k <= steps; k += 2) {
        const i = (car.idx + k) % N;
        const kk = Math.abs(tr.curvature[i]);
        if (kk < 0.0004) continue;
        const vCorner = Math.sqrt(aLat / kk);
        const d = Math.max(0, k * seg - 3);
        const allowed = Math.sqrt(vCorner * vCorner + 2 * brakeDecel * d);
        if (allowed < targetSpeed) targetSpeed = allowed;
      }

      // 2) Hedef nokta: ideal çizgi + kişisel tercih + diğer araçlardan kaçınma
      const turnAhead = Math.abs(tr.curvature[(car.idx + Math.round(12 / seg)) % N]);
      const ld = U.clamp((11 + speed * 0.56) / (1 + turnAhead * 45), 8, 42);
      const aIdx = Math.floor(U.wrap(car.s + ld, 0, L) / seg) % N;
      let targetLat = tr.racingLine[aIdx] + ai.bias;
      let avoidSlow = 1;
      for (const other of this.cars) {
        if (other === car) continue;
        const ds = U.wrap(other.s - car.s + L / 2, 0, L) - L / 2;
        if (ds <= -3.5 || ds > 17) continue;
        const dLat = other.lat - car.lat;
        const wSum = 3.15;
        if (Math.abs(dLat) > wSum) continue;
        let want = other.lat + (dLat >= 0 ? -wSum : wSum);
        want = U.clamp(want, -tr.limitLat + 1.25, tr.limitLat - 1.25);
        const weight = U.clamp(1 - Math.abs(ds + 2) / 17, 0, 1);
        targetLat = U.lerp(targetLat, want, U.clamp(weight * 1.5, 0, 1));
        if (ds > 0 && ds < 10 && Math.abs(dLat) < 2.1) {
          const rel = (other.speed || 0) - speed;
          if (rel < 2.5) avoidSlow = Math.min(avoidSlow, 0.76 + 0.24 * (ds / 10));
        }
      }
      targetLat = U.clamp(targetLat, -tr.limitLat + 1.25, tr.limitLat - 1.25);
      targetSpeed *= avoidSlow;

      // 3) Saf takip direksiyonu
      const tw = tr.worldAt(car.s + ld, targetLat, ai.wp);
      const dx = tw.x - car.x, dz = tw.z - car.z;
      const desiredYaw = Math.atan2(-dx, -dz);
      const ang = U.wrapAngle(desiredYaw - car.yaw);
      let steerCmd;
      const effYaw = maxYawBase * Math.min(1, speed / 5);
      if (Math.abs(ang) > 1.25) {
        steerCmd = ang > 0 ? -1 : 1;
      } else if (effYaw > 0.03 && speed > 0.3) {
        const yawRateWanted = (2 * speed * Math.sin(ang)) / ld;
        steerCmd = -yawRateWanted / effYaw;
      } else {
        steerCmd = ang > 0 ? -0.5 : 0.5;
      }
      steerCmd = U.clamp(steerCmd, -1, 1);
      ai.lastSteer = steerCmd;

      // 4) Gaz / fren
      let throttle = 0, brake = 0;
      const dSp = targetSpeed - speed;
      if (dSp > 0.3) throttle = U.clamp(dSp * 0.5, 0.12, 1);
      else if (dSp < -0.7) brake = U.clamp(-dSp * 0.2, 0.04, 1);
      if (car.slip > 7) throttle *= 0.35;
      // Düzlükte ve fren noktasından uzakta nitroyu kullan.
      let straight = true;
      for (let k = 0; k <= Math.min(steps, Math.ceil((18 + speed * 0.85) / seg)); k += 4) {
        if (Math.abs(tr.curvature[(car.idx + k) % N]) > 0.0065) { straight = false; break; }
      }
      const nitro = straight && speed > 18 && throttle > 0.85 && brake < 0.01 &&
        Math.abs(ang) < 0.12 && car.nitro > 0.08;
      out.throttle = throttle; out.brake = brake; out.steer = steerCmd; out.handbrake = false; out.nitro = nitro;
      return out;
    }

    _resetCarToTrack(car) {
      const tr = this.track;
      const w = tr.worldAt(car.s, 0);
      car.x = w.x; car.z = w.z; car.yaw = w.yaw;
      car.vx = 0; car.vz = 0; car.vf = 0; car.vl = 0; car.speed = 0; car.slip = 0;
      car.steer = 0; car.wallContact = null; car.boost = false;
      const pr = tr.project(car.x, car.z, car.idx);
      car.idx = pr.idx; car.s = pr.s; car.lat = pr.lat; car.prevS = pr.s;
      if (car.ai) { car.ai.recoveries++; car.ai.lastSteer = 0; }
    }

    resetPlayerToTrack() {
      if (this.state !== 'RACING') return;
      this._resetCarToTrack(this.player);
      this.player.boost = false;
      this.wrongWay = 0;
      this.hud.setWrongWay(false);
      this.camYaw = this.player.yaw;
      this._snapCamera();
      this.hud.showCamPill('Yola döndün');
      this.audio.click();
    }

    /* ================= Çarpışmalar ================= */
    _fillOBB(o, car) {
      o.x = car.x; o.z = car.z;
      o.fx = -Math.sin(car.yaw); o.fz = -Math.cos(car.yaw);
      o.rx = Math.cos(car.yaw); o.rz = -Math.sin(car.yaw);
      o.hl = 2.06; o.hw = 0.93;
    }

    _handleCarCollisions() {
      const cars = this.cars;
      const axes = this._axes, a = this._obbA, b = this._obbB;
      for (let i = 0; i < cars.length; i++) {
        for (let j = i + 1; j < cars.length; j++) {
          const A = cars[i], B = cars[j];
          const dx = B.x - A.x, dz = B.z - A.z;
          if (dx * dx + dz * dz > 30) continue;
          this._fillOBB(a, A);
          this._fillOBB(b, B);
          axes[0][0] = a.fx; axes[0][1] = a.fz;
          axes[1][0] = a.rx; axes[1][1] = a.rz;
          axes[2][0] = b.fx; axes[2][1] = b.fz;
          axes[3][0] = b.rx; axes[3][1] = b.rz;
          let minOverlap = Infinity, nx = 0, nz = 0, separated = false;
          for (let k = 0; k < 4; k++) {
            const ax = axes[k][0], az = axes[k][1];
            const proj = dx * ax + dz * az;
            const ra = a.hl * Math.abs(a.fx * ax + a.fz * az) + a.hw * Math.abs(a.rx * ax + a.rz * az);
            const rb = b.hl * Math.abs(b.fx * ax + b.fz * az) + b.hw * Math.abs(b.rx * ax + b.rz * az);
            const overlap = ra + rb - Math.abs(proj);
            if (overlap <= 0) { separated = true; break; }
            if (overlap < minOverlap) {
              minOverlap = overlap;
              const sign = proj >= 0 ? 1 : -1;
              nx = ax * sign; nz = az * sign;
            }
          }
          if (separated || minOverlap === Infinity) continue;
          // Konum düzeltme (A'yı -n, B'yi +n yönünde ayır)
          A.x -= nx * minOverlap * 0.5; A.z -= nz * minOverlap * 0.5;
          B.x += nx * minOverlap * 0.5; B.z += nz * minOverlap * 0.5;
          const rvx = B.vx - A.vx, rvz = B.vz - A.vz;
          const vn = rvx * nx + rvz * nz;
          if (vn < 0) {
            const jimp = -(1 + 0.25) * vn * 0.5;
            A.vx -= nx * jimp; A.vz -= nz * jimp;
            B.vx += nx * jimp; B.vz += nz * jimp;
            const impact = -vn;
            const playerInvolved = A.isPlayer || B.isPlayer;
            const pl = A.isPlayer ? A : (B.isPlayer ? B : null);
            if (impact > 1.3) {
              this.effects.sparks((A.x + B.x) * 0.5, this.track.heightAt(A.s) + 0.7, (A.z + B.z) * 0.5, nx, nz, Math.min(14, 4 + Math.round(impact)), impact, [1.0, 0.68, 0.3]);
              if (playerInvolved && pl && pl.hitSoundCooldown <= 0) {
                this.audio.bump();
                pl.hitSoundCooldown = 0.3;
                this.shake = Math.max(this.shake, Math.min(0.42, impact * 0.03));
              }
            }
          }
        }
      }
    }

    /* ================= Görsel güncelleme ================= */
    _applyVisual(car, dt, snap) {
      const v = car.visual, g = v.group, b = v.body;
      const roadY = this.track.heightAt(car.s);
      g.position.set(car.x, roadY, car.z);
      g.rotation.order = 'YXZ';
      g.rotation.x = Math.atan(this.track.gradeAt(car.s) * Math.cos(U.wrapAngle(car.yaw - this.track.yaw[car.idx])));
      g.rotation.y = car.yaw;
      // Tekerlekler
      car.wheelSpin -= (car.vf * dt) / P.wheelRadius;
      const steerVis = -car.steer * P.steerVisual;
      for (const w of v.wheels) {
        w.spinner.rotation.x = car.wheelSpin;
        if (w.front) w.pivot.rotation.y = steerVis * 0.85;
      }
      // Gövde yatışı
      const speedK = U.clamp(Math.abs(car.vf) / 55, 0, 1.25);
      const rollTarget = car.steer * speedK * 0.055 + U.clamp(car.vl * 0.004, -0.05, 0.05);
      const pitchTarget = car.braking ? -0.03 * speedK : (car.throttle > 0 ? 0.018 * speedK : 0);
      car.roll = snap ? 0 : U.damp(car.roll, rollTarget, 7, dt);
      car.pitch = snap ? 0 : U.damp(car.pitch, pitchTarget, 6, dt);
      b.rotation.z = car.roll;
      b.rotation.x = car.pitch;
      // Stop lambaları
      const brakeOn = car.braking || (car.handbrake && car.speed > 3);
      const tailHex = brakeOn ? 0xff4658 : (car.boost ? 0xff7433 : 0xc4202e);
      if (car._tailState !== tailHex) { car._tailState = tailHex; v.tailMat.color.setHex(tailHex); }
      // Nitro alevleri
      const boosting = !!car.boost && car.throttle > 0;
      for (const fg of v.flames) {
        fg.visible = boosting;
        if (boosting) {
          const flick = 0.8 + Math.random() * 0.65;
          const w = 0.9 + Math.random() * 0.28;
          fg.children[0].scale.set(w, flick, w);
          fg.children[1].scale.set(w * 0.5, flick * 0.72, w * 0.5);
        }
      }
    }

    _emitEffects(dt) {
      for (const car of this.cars) {
        const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
        const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
        // Lastik dumanı
        const sliding = car.speed > 7 && (car.slip > 2.3 || (car.handbrake && car.speed > 6));
        if (sliding) {
          const strength = U.clamp((car.slip - 1.8) / 7 + (car.handbrake ? 0.4 : 0), 0, 1.4);
          car.smokeAcc += dt * (7 + strength * 22);
          while (car.smokeAcc >= 1) {
            car.smokeAcc -= 1;
            const side = Math.random() > 0.5 ? 0.86 : -0.86;
            const x = car.x - fx * 1.42 + rx * side;
            const z = car.z - fz * 1.42 + rz * side;
            this.effects.tireSmoke(x, z, car.vx, car.vz, strength, !car.isPlayer, this.track.heightAt(car.s));
          }
        } else {
          car.smokeAcc = 0;
        }
        // Duvar sürtünmesi kıvılcımları
        if (car.wallContact && car.speed > 6) {
          if (Math.random() < Math.min(1, dt * 38)) {
            const wc = car.wallContact;
            this.effects.sparks(wc.x, this.track.heightAt(car.s) + 0.6, wc.z, wc.nx, wc.nz, 2, 4, [1.0, 0.62, 0.22]);
          }
        }
      }
    }

    _onWallHit(car, impact) {
      if (impact > 1.6 && car.wallContact) {
        const wc = car.wallContact;
        this.effects.sparks(wc.x, this.track.heightAt(car.s) + 0.6, wc.z, wc.nx, wc.nz, Math.min(16, 4 + Math.round(impact)), impact, [1.0, 0.62, 0.22]);
        if (car.isPlayer && car.hitSoundCooldown <= 0 && impact > 2.4) {
          this.audio.crash(impact);
          car.hitSoundCooldown = 0.28;
          this.shake = Math.max(this.shake, Math.min(0.55, impact * 0.035));
        }
      }
    }

    /* ================= Araç güncelleme döngüsü ================= */
    _updateCars(dt, racing) {
      const inpP = racing ? this._getPlayerInput() : this._inpIdle;

      if (racing) this._updateNitro(this.player, inpP, dt);
      else { this.player.boost = false; this.player._wasBoosting = false; }

      for (const car of this.cars) {
        if (car.hitSoundCooldown > 0) car.hitSoundCooldown -= dt;
        let inp;
        if (car.isPlayer) {
          inp = (racing && this.debugAutopilot && car.ai) ? this._aiInput(car, dt) : inpP;
        } else {
          inp = this._aiInput(car, dt);
        }
        if (!car.isPlayer && racing) this._updateNitro(car, inp, dt);
        if (!racing && car.isPlayer) {
          this._stepCar(car, this._inpIdleRoll, dt);
        } else {
          this._stepCar(car, inp, dt);
        }
        const impact = this._constrainCar(car, dt);
        if (impact > 0) this._onWallHit(car, impact);
        car.braking = (inp.brake > 0.1 && car.vf > 0.3) || (car.handbrake && Math.abs(car.vf) > 0.8);
        car.throttle = inp.throttle || 0;
        // Yapay zekâ takılırsa yola döndür
        if (car.ai && racing) {
          if (car.speed < 1.2 && this.raceTime > 2.5) car.ai.stuck += dt;
          else car.ai.stuck = Math.max(0, car.ai.stuck - dt * 2);
          if (car.ai.stuck > 1.5) {
            car.ai.stuck = 0;
            this._resetCarToTrack(car);
          }
        }
        // Ters yön kontrolü (oyuncu)
        if (car.isPlayer && racing) {
          const dot = Math.cos(U.wrapAngle(car.yaw - this.track.yaw[car.idx]));
          if (dot < -0.25 && car.speed > 5) this.wrongWay += dt;
          else this.wrongWay = Math.max(0, this.wrongWay - dt * 2.5);
          this.hud.setWrongWay(this.wrongWay > 0.9);
        }
      }
      this._handleCarCollisions();
      this._emitEffects(dt);
      const p = this.player;
      this.audio.update({
        speed: p.vf, throttle: p.throttle, slip: p.slip,
        boosting: !!p.boost, active: true
      });
    }

    /* ================= Tur / sıralama / bitiş ================= */
    _updateProgress(racing) {
      if (!racing) return;
      const L = this.track.L, D = this.raceDistance, total = this.totalLaps;
      for (const car of this.cars) {
        while (car.completedLaps < total && car.q >= (car.completedLaps + 1) * L) {
          const lapTime = this.raceTime - car.lapStart;
          car.lapTimes.push(lapTime);
          const isBest = car.bestLap == null || lapTime < car.bestLap;
          if (isBest) car.bestLap = lapTime;
          car.lastLap = lapTime;
          car.lapStart = this.raceTime;
          car.completedLaps++;
          if (car.isPlayer) {
            if (car.completedLaps < total) {
              if (car.completedLaps === total - 1) {
                this.hud.showMessage('SON TUR!', U.formatTime(lapTime) + ' — sonuna kadar bas!', 2100);
                this.audio.finalLap();
              } else if (isBest && car.lapTimes.length > 1) {
                this.hud.showMessage('EN HIZLI TUR!', U.formatTime(lapTime), 1900);
                this.audio.bestLap();
              } else {
                this.hud.showMessage('TUR ' + car.completedLaps + ' TAMAM', U.formatTime(lapTime), 1600);
                this.audio.lapChime();
              }
            }
          }
        }
        if (!car.finished && car.q >= D) {
          car.finished = true;
          car.finishTime = this.raceTime;
          if (car.isPlayer) {
            this._finishRace();
            break;
          }
        }
      }
    }

    getStandings() {
      const arr = this._standings;
      arr.length = 0;
      for (let i = 0; i < this.cars.length; i++) arr.push(this.cars[i]);
      arr.sort(_cmpStandings);
      return arr;
    }

    _finishRace() {
      if (this.state !== 'RACING') return;
      const p = this.player;
      const standings = this.getStandings();
      const pos = standings.indexOf(p) + 1;
      this.finishPosition = pos;
      this.state = 'FINISHED';
      this.finishDelay = 1.35;
      this.finishCamTime = 0;
      this.resultsShown = false;
      this.player.boost = false;
      this.player._wasBoosting = false;
      this.hud.setCountdown(null);
      this.hud.setWrongWay(false);
      this.hud.showMessage(pos === 1 ? 'ŞAMPİYON!' : 'FİNİŞ!', pos + '. sırada bitirdin • ' + U.formatTime(p.finishTime), 1800);
      this.audio.fanfare(pos === 1);
      this.effects.confettiBurst(p.x, this.track.heightAt(p.s) + 0.3, p.z);
      this.shake = Math.max(this.shake, 0.15);

      // Kayıtları güncelle
      const key = this.settings.difficulty;
      const rec = this.records[key] || (this.records[key] = { bestLap: null, bestRace: null, wins: 0, races: 0 });
      rec.races += 1;
      if (pos === 1) rec.wins += 1;
      if (p.bestLap != null && (rec.bestLap == null || p.bestLap < rec.bestLap)) rec.bestLap = p.bestLap;
      if (rec.bestRace == null || p.finishTime < rec.bestRace) rec.bestRace = p.finishTime;
      this._save();
    }

    _showResults() {
      const standings = this.getStandings();
      const D = this.raceDistance;
      const winnerTime = standings[0].finishTime != null ? standings[0].finishTime : this.raceTime;
      let fastest = null;
      for (const c of this.cars) {
        if (c.bestLap != null && (!fastest || c.bestLap < fastest.time)) fastest = { name: c.name, time: c.bestLap };
      }
      const rows = standings.map((c, i) => {
        let timeText;
        if (c.finished && c.finishTime != null) timeText = U.formatTime(c.finishTime);
        else {
          const remaining = Math.max(0, D - c.q);
          const projected = this.raceTime + remaining / Math.max(16, c.speed || 26);
          timeText = '+' + Math.max(0.1, projected - winnerTime).toFixed(1) + ' sn';
        }
        return { pos: i + 1, name: c.name, colorCss: c.colorCss, isPlayer: c.isPlayer, timeText: timeText };
      });
      const pos = standings.indexOf(this.player) + 1;
      this.hud.showResults({
        position: pos,
        total: this.cars.length,
        rows: rows,
        playerTime: this.player.finishTime,
        playerBest: this.player.bestLap,
        fastest: fastest
      });
      this.resultsShown = true;
      this.audio.update({ speed: 0, throttle: 0, slip: 0, boosting: false, active: false });
      this.audio.click();
    }

    /* ================= Geri sayım ================= */
    _tickCountdown(dt) {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n >= 1 && n <= 3 && n !== this.lastCountShown) {
        this.lastCountShown = n;
        this.hud.setCountdown(String(n), false);
        this.track.setStartLights('red', 4 - n);
        this.audio.beepCount();
      }
      if (this.countdown <= 0) {
        this.state = 'RACING';
        this.raceTime = 0;
        this.lastCountShown = null;
        this.cdHideTimer = 0.85;
        for (const car of this.cars) car.lapStart = 0;
        this.hud.setCountdown('GO!', true);
        this.track.setStartLights('green');
        this.audio.beepGo();
        this.lastTime = performance.now();
      }
    }

    _tickTimers(dt) {
      if (this.cdHideTimer > 0) {
        this.cdHideTimer -= dt;
        if (this.cdHideTimer <= 0) this.hud.setCountdown(null);
      }
    }

    /* ================= Kamera ================= */
    _snapCamera() {
      const mode = CFG.cameraModes[this.cameraModeIndex];
      this.camYaw = this.player.yaw;
      if (mode.bumper) {
        const p = this.player;
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        this.camPos.set(p.x + fx * 0.95, this.track.heightAt(p.s) + 1.05, p.z + fz * 0.95);
        this.camLook.set(p.x + fx * 24, this.track.heightAt(p.s + 24) + 0.95, p.z + fz * 24);
        this.camFov = mode.fov;
      } else {
        this._computeChaseDesired();
        this.camPos.copy(this._desiredPos);
        this.camLook.copy(this._desiredLook);
        this.camFov = this._desiredFov;
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    _computeChaseDesired() {
      const p = this.player;
      const mode = CFG.cameraModes[this.cameraModeIndex];
      const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
      const rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
      const speedK = U.clamp((p.speed || 0) / 78, 0, 1.15);
      if (mode.bumper) {
        this._desiredPos.set(p.x + fx * 0.95, this.track.heightAt(p.s) + 1.03, p.z + fz * 0.95);
        this._desiredLook.set(p.x + fx * 24, this.track.heightAt(p.s + 24) + 0.95, p.z + fz * 24);
        this._desiredFov = mode.fov + speedK * 10 + (p.boost ? 5 : 0);
      } else {
        const dist = mode.dist + speedK * 0.65 - (p.boost ? 0.3 : 0);
        const h = mode.height + speedK * 0.15;
        const side = -p.steer * 0.42 * (0.4 + speedK);
        this._desiredPos.set(p.x - fx * dist + rx * side, this.track.heightAt(p.s - dist) + h, p.z - fz * dist + rz * side);
        this._desiredLook.set(p.x + fx * mode.lookAhead, this.track.heightAt(p.s + mode.lookAhead) + mode.lookHeight, p.z + fz * mode.lookAhead);
        this._desiredFov = mode.fov + speedK * 12 + (p.boost ? 6 : 0);
      }
    }

    _updateChaseCamera(dt) {
      const p = this.player;
      this.camYaw += U.wrapAngle(p.yaw - this.camYaw) * (1 - Math.exp(-5.5 * dt));
      this._computeChaseDesired();
      const bumper = CFG.cameraModes[this.cameraModeIndex].bumper;
      this.camPos.lerp(this._desiredPos, 1 - Math.exp(-(bumper ? 18 : 7.5) * dt));
      this.camLook.lerp(this._desiredLook, 1 - Math.exp(-11 * dt));
      this.camFov += (this._desiredFov - this.camFov) * (1 - Math.exp(-4.5 * dt));
      this.camera.position.copy(this.camPos);
      if (p.boost) {
        this.camera.position.y += Math.sin(this.visualTime * 55) * 0.016;
        this.camera.position.x += Math.cos(this.visualTime * 47) * 0.012;
      }
      if (this.shake > 0.001) {
        const s = this.shake;
        this.camera.position.x += (Math.random() - 0.5) * s;
        this.camera.position.y += (Math.random() - 0.5) * s * 0.6;
        this.camera.position.z += (Math.random() - 0.5) * s;
        this.shake *= Math.exp(-6.5 * dt);
      }
      this.camera.lookAt(this.camLook);
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    _menuDesired(outPos, outLook) {
      const p = this.player, t = this.menuTime;
      const a = 0.52 + Math.sin(t * 0.13) * 0.85;
      const R = 10.6 + Math.sin(t * 0.07) * 1.0;
      const h = 2.9 + Math.sin(t * 0.09) * 0.65;
      const cx = p.x + Math.sin(a) * R, cz = p.z + Math.cos(a) * R;
      outPos.set(cx, this.track.heightAt(p.s) + h, cz);
      const dx = p.x - cx, dz = p.z - cz;
      const dl = Math.hypot(dx, dz) || 1;
      const nx = dx / dl, nz = dz / dl;
      const rx = -nz, rz = nx;
      outLook.set(p.x - rx * 3.4, this.track.heightAt(p.s) + 0.95, p.z - rz * 3.4);
    }

    _snapMenuCamera() {
      const pos = this._menuPos, look = this._menuLook;
      this._menuDesired(pos, look);
      this.camPos.copy(pos); this.camLook.copy(look);
      this.camFov = 46;
      this.camera.position.copy(pos); this.camera.lookAt(look);
      this.camera.fov = 46; this.camera.updateProjectionMatrix();
    }

    _updateMenuCamera(dt) {
      const pos = this._menuPos, look = this._menuLook;
      this._menuDesired(pos, look);
      this.camPos.lerp(pos, 1 - Math.exp(-2.5 * dt));
      this.camLook.lerp(look, 1 - Math.exp(-3 * dt));
      this.camFov += (46 - this.camFov) * (1 - Math.exp(-3 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    _updateFinishCamera(dt) {
      const p = this.player;
      const t = this.finishCamTime;
      const beta = 0.42 + t * 0.24;
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      const R = 9.4 + Math.min(2.0, t * 0.4);
      const h = 2.65 + Math.min(1.2, t * 0.25);
      this._tmpV.set(
        p.x + (fx * Math.cos(beta) + rx * Math.sin(beta)) * R,
        this.track.heightAt(p.s) + h,
        p.z + (fz * Math.cos(beta) + rz * Math.sin(beta)) * R
      );
      this.camPos.lerp(this._tmpV, 1 - Math.exp(-2.6 * dt));
      this._desiredLook.set(p.x, this.track.heightAt(p.s) + 0.85, p.z);
      this.camLook.lerp(this._desiredLook, 1 - Math.exp(-4.5 * dt));
      this.camFov += (52 - this.camFov) * (1 - Math.exp(-3 * dt));
      this.camera.position.copy(this.camPos);
      if (this.shake > 0.001) {
        const s = this.shake;
        this.camera.position.x += (Math.random() - 0.5) * s;
        this.camera.position.y += (Math.random() - 0.5) * s * 0.6;
        this.camera.position.z += (Math.random() - 0.5) * s;
        this.shake *= Math.exp(-5 * dt);
      }
      this.camera.lookAt(this.camLook);
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    /* ================= HUD ================= */
    _gearFor(kmh) {
      let gear = 1;
      for (let i = 1; i < GEAR_BOUNDS.length - 1; i++) {
        if (kmh >= GEAR_BOUNDS[i]) gear = i + 1;
      }
      return Math.min(6, gear);
    }

    _updateHud() {
      const p = this.player, total = this.totalLaps;
      const standings = this.getStandings();
      const pos = standings.indexOf(p) + 1;
      const finished = this.state === 'FINISHED';
      const lap = Math.min(total, Math.max(1, p.completedLaps + 1));
      const raceTime = finished ? p.finishTime : this.raceTime;
      const lapTime = finished ? (p.lastLap != null ? p.lastLap : 0) : Math.max(0, this.raceTime - p.lapStart);
      this.hud.updateTiming({
        pos: pos, totalLaps: total, lap: finished ? total : lap,
        raceTime: raceTime, lapTime: lapTime, bestLap: p.bestLap
      });
      const kmh = Math.abs(p.vf) * 3.6;
      this.hud.updateTelemetry({
        speedKmh: kmh, gear: this._gearFor(kmh), boosting: !!p.boost, nitro: p.nitro
      });
      this.hud.updateLeaderboard(standings, p, this.raceTime, total);
      // Telefon modunda küçük harita her ikinci karede çizilir (CPU tasarrufu).
      if (this._profile !== 'mobile' || ((this._hudTick = (this._hudTick || 0) + 1) & 1) === 0) this.hud.drawMinimap(this.cars, p);
    }

    _drawMinimapOnly() {
      this.hud.drawMinimap(this.cars, this.player);
    }

    /* ================= Ana güncelleme ================= */
    update(dt) {
      this.visualTime += dt;
      const state = this.state;
      if (state === 'FINISHED' && this.resultsShown) return;

      if (state === 'MENU') {
        this.menuTime += dt;
        this._updateMenuCamera(dt);
        this.track.updateSun(this.player.x, this.player.z);
        this.track.update(dt, this.camera);
        this.effects.update(dt, this.camera, this.renderer);
        return;
      }
      if (state === 'PAUSED') {
        this.track.update(0, this.camera);
        this.effects.update(0, this.camera, this.renderer);
        return;
      }
      if (state === 'COUNTDOWN') {
        const inp = this._getPlayerInput();
        this.audio.update({ speed: 0, throttle: inp.throttle, slip: 0, boosting: false, active: true });
        this._tickCountdown(dt);
        this._tickTimers(dt);
        for (const car of this.cars) this._applyVisual(car, dt, false);
        this._updateChaseCamera(dt);
        this.track.updateSun(this.player.x, this.player.z);
        this.track.update(dt, this.camera);
        this.effects.update(dt, this.camera, this.renderer);
        this._updateHud();
        return;
      }

      if (state === 'RACING' || state === 'FINISHED') {
        this._tickTimers(dt);
        const racing = this.state === 'RACING';
        if (racing) this.raceTime += dt;
        this._updateCars(dt, racing);
        if (racing) this._updateProgress(true);
        for (const car of this.cars) this._applyVisual(car, dt, false);

        if (this.state === 'FINISHED') {
          this.finishCamTime += dt;
          this.finishDelay = Math.max(0, this.finishDelay - dt);
          if (this.finishDelay <= 0 && !this.resultsShown) this._showResults();
          this._updateFinishCamera(dt);
        } else {
          this._updateChaseCamera(dt);
        }
        this.track.updateSun(this.player.x, this.player.z);
        this.track.update(dt, this.camera);
        this.effects.update(dt, this.camera, this.renderer);
        this._updateHud();
      }
    }
  }

  NR.Game = Game;
})();





