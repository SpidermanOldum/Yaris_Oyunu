/* NİTRO ROTASI — oyun çekirdeği: fizik, yapay zekâ, yarış akışı, kamera */
(function () {
  'use strict';
  const U = NR.U;
  const CFG = NR.CFG;
  const P = CFG.physics;
  // Kalite seviyeleri: [dokunmatik, masaüstü]. 0 = tam görünüm; düşük seviyeler yalnızca
  // çözünürlük/güncelleme sıklığını azaltır, sahnenin görünümü değişmez.
  // dpr: piksel oranı sınırı, shadow/reflect/ai: kaç karede bir güncelleneceği (ai 0 = hiç),
  // smoke: duman ışın adımı, blur/mbSkip: hareket bulanıklığı örnek/hız, rays: güneş ışını örneği, mb: bulanıklık açık.
  // Telefon modu: bulanıklık ve AI yansımaları kapalı, düşük çözünürlük/gölge/yansıma sıklığı.
  // bloom: parlak bölgelerde ışık taşması (yalnızca bilgisayar modu, üst iki kalite kademesi).
  // bloom: parlak bölgelerde ışık taşması, grade: sinematik renk düzenleme (yalnızca bilgisayar modu).
  // PC modunda 1920×1080 hedefine göre iç çözünürlük ölçeği (60 FPS için kademeyle düşer).
  const PC_RENDER_TARGET = [1920, 1080];
  const PC_RENDER_SCALE = [1.0, 0.85, 0.72, 0.6, 0.6667, 0.55];
  const PC_SHADOW_SIZE = [2048, 2048, 2048, 1024, 1024, 512];
  const QUALITY = [
    { dpr: [1, 2], shadow: [6, 3], reflect: [0, 5], ai: [0, 0], smoke: [8, 14], blur: [6, 8], mbSkip: [1, 1], rays: [0, 12], mb: [0, 1], bloom: [0, 1], grade: [0, 1] },
    { dpr: [0.85, 1.5], shadow: [8, 4], reflect: [0, 7], ai: [0, 0], smoke: [6, 11], blur: [5, 8], mbSkip: [1, 1], rays: [0, 8], mb: [0, 1], bloom: [0, 1], grade: [0, 1] },
    { dpr: [0.72, 1], shadow: [10, 5], reflect: [0, 9], ai: [0, 0], smoke: [5, 9], blur: [4, 6], mbSkip: [2, 1], rays: [0, 4], mb: [0, 1], bloom: [0, 1], grade: [0, 1] },
    { dpr: [0.6, 0.8], shadow: [12, 6], reflect: [0, 0], ai: [0, 0], smoke: [4, 6], blur: [3, 4], mbSkip: [2, 2], rays: [0, 0], mb: [0, 0], bloom: [0, 1], grade: [0, 1] },
    { dpr: [0.55, 0.6], shadow: [14, 8], reflect: [0, 0], ai: [0, 0], smoke: [4, 4], blur: [3, 3], mbSkip: [2, 2], rays: [0, 0], mb: [0, 0], bloom: [0, 0], grade: [0, 0] },
    { dpr: [0.5, 0.5], shadow: [16, 12], reflect: [0, 0], ai: [0, 0], smoke: [3, 3], blur: [2, 3], mbSkip: [2, 2], rays: [0, 0], mb: [0, 0], bloom: [0, 0], grade: [0, 0] }
  ];
  // Bilgisayar HDR çizgi hattı kademeleri: AO, SSR, SSGI, TAA, bloom, ışın, hareket bulanıklığı
  const FX_TIERS = [
    { ao: 1.0, ssr: 0.6, taa: 0, ssgi: 0.14, bloom: 0.36, rays: 12, mb: 0 },
    { ao: 0.8, ssr: 0.45, taa: 0, ssgi: 0.08, bloom: 0.30, rays: 8, mb: 0 },
    { ao: 0.65, ssr: 0.32, taa: 0, ssgi: 0, bloom: 0.24, rays: 4, mb: 0 },
    { ao: 0.45, ssr: 0.22, taa: 0, ssgi: 0, bloom: 0.2, rays: 0, mb: 0 },
    { ao: 0.35, ssr: 0, taa: 0, ssgi: 0, bloom: 0, rays: 0, mb: 0 },
    { ao: 0.3, ssr: 0, taa: 0, ssgi: 0, bloom: 0, rays: 0, mb: 0 }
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
      this.settings = { difficulty: 'normal', laps: CFG.track.defaultLaps, muted: false, map: 'circuit', car: 'hyper', mode: null, playMode: 'race', open: null, timeOfDay: 'cycle', weather: 'auto' };
      this.settings.gfx = this._defaultGfx();
      this._viewScale = 1; this._fovScale = 1; this._renderCfg = null;
      this._gfxDetailScene = null; this._gfxDetailList = [];
      this._fpsFrames = 0; this._fpsTime = 0; this._fpsEl = null;
      this._ensureOpenProgress();
      this.records = {
        easy: { bestLap: null, bestRace: null, wins: 0, races: 0 },
        normal: { bestLap: null, bestRace: null, wins: 0, races: 0 },
        hard: { bestLap: null, bestRace: null, wins: 0, races: 0 }
      };
      this.recordsByMap = { circuit: this.records };
      this._loadSave();
      this._ensureOpenProgress();
      if (['race', 'open', 'time'].indexOf(this.settings.playMode) < 0) this.settings.playMode = 'race';
      this.ghosts = this._loadGhosts();
      if (this.settings.mode !== 'mobile' && this.settings.mode !== 'pc') {
        this.settings.mode = this._isTouch ? 'mobile' : 'pc';
      }
      // Grafik profili: 'mobile' = telefon modu (hızlı, düşük hedefler), 'pc' = bilgisayar modu (tam kalite).
      this._profile = this.settings.mode;
      this._qualityLevel = -1;
      this._qualityCfg = null;
      this._perfWarmup = this._profile === 'mobile' ? 30 : 10;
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
      this._gpuName = '';
      try {
        const gl = this.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
        this._gpuName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      } catch (e) { /* bilgi yok */ }
      this._savedQuality = this._loadQualityPref();

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 7000);
      this._applyQuality(this._profile === 'pc' ? this._savedQuality : 0);
      this._selectRecords();

      this.track = new NR.Track(this.scene, this.renderer, NR.mapConfig(this.settings.map));
      this.sceneOptimization = NR.optimizeTrack(this.track);
      this.distanceCuller = NR.makeDistanceCuller(this.scene, false);
      this._applyShadowSize();
      this._applyGfxSettings();
      this.effects = new NR.Effects(this.scene);
      this.audio = new NR.AudioEngine();
      this.audio.setMuted(this.settings.muted);
      this.audio.setVolume(this.settings.gfx.volume);

      // HUD
      this.hud = new NR.HUD();
      this.hud.mapStatic = { track: this.track };
      this.hud.resize();

      // Durum
      this.state = 'MENU';
      this.prevState = null;
      this._open = false;
      this.openWorld = null;
      this._openWorldCar = null;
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

      this._stage = null;
      this._finishInfo = null;
      this._resultData = null;
      this._timeAttack = false;
      this._ghostEnabled = true;
      this._ghostData = null;
      this.ghostVisual = null;
      this._ghostMat = null;
      this._lapRec = [];
      this._lapSampleAcc = 0;
      this._ghostCursor = 0;
      this._ghostLapToken = -1;
      this._newGhostThisRun = false;
      this._ghostNewThisLap = false;
      this._drift = { active: false, pending: 0, mult: 1, time: 0, grace: 0 };
      this._runDriftRecord = false;
      this._runRecords = null;
      this.serviceRemaining = 0;
      // Araçlar
      this.cars = [];
      this.player = null;
      this._buildCars();
      this._applyCarDetail(!!(this.settings.gfx && this.settings.gfx.liteCar));
      this.totalLaps = this.settings.laps;
      this.raceDistance = this.totalLaps * this.track.L;
      this.resetGrid();

      this.menuTime = 0;
      this.camFov = 46;
      this._snapMenuCamera();
      this._bindEvents();
      this.environment = new NR.Environment(this);
      this.gamepad = NR.GamepadInput ? new NR.GamepadInput(this) : null;
      if (NR.Garage) NR.Garage.init(this);
      if (NR.PhotoMode) NR.PhotoMode.init(this);
      this._loop = this._loop.bind(this);
    }

    /* ================= Kayıt ================= */
    _defaultGfx() {
      return {
        res: 1.0, hdr: true, post: true, ao: true, ssr: true, taa: false, bloom: true, rays: true, mb: false,
        shadows: true, shadowRes: 2048, shadowFreq: 2, viewDist: 1.0, grass: true, liteCar: false,
        reflect: true, aniso: 16, fov: 62, shake: true, showFps: false, volume: 0.5,
        autoFps: 0, lampBudget: 8
      };
    }

    _sanitizeGfx(raw) {
      const d = this._defaultGfx();
      if (!raw || typeof raw !== 'object') return d;
      const num = function (v, lo, hi, def) { v = Number(v); return (isFinite(v) && v >= lo && v <= hi) ? v : def; };
      const bool = function (v, def) { return typeof v === 'boolean' ? v : def; };
      d.res = num(raw.res, 0.25, 1.0, d.res);
      d.hdr = bool(raw.hdr, d.hdr); d.post = bool(raw.post, d.post); d.ao = bool(raw.ao, d.ao); d.ssr = bool(raw.ssr, d.ssr);
      d.taa = bool(raw.taa, d.taa); d.bloom = bool(raw.bloom, d.bloom); d.rays = bool(raw.rays, d.rays); d.mb = bool(raw.mb, d.mb);
      d.shadows = bool(raw.shadows, d.shadows);
      d.shadowRes = [512, 1024, 2048, 4096].indexOf(Number(raw.shadowRes)) >= 0 ? Number(raw.shadowRes) : d.shadowRes;
      d.shadowFreq = [1, 2, 3, 6, 12].indexOf(Number(raw.shadowFreq)) >= 0 ? Number(raw.shadowFreq) : d.shadowFreq;
      d.viewDist = num(raw.viewDist, 0.5, 1.0, d.viewDist);
      d.grass = bool(raw.grass, d.grass); d.liteCar = bool(raw.liteCar, d.liteCar); d.reflect = bool(raw.reflect, d.reflect);
      d.aniso = [4, 8, 16].indexOf(Number(raw.aniso)) >= 0 ? Number(raw.aniso) : d.aniso;
      d.fov = num(raw.fov, 50, 90, d.fov); d.shake = bool(raw.shake, d.shake); d.showFps = bool(raw.showFps, d.showFps);
      d.volume = Math.round(num(raw.volume, 0, 1, d.volume) * 100) / 100;
      d.autoFps = [0, 30, 60].indexOf(Number(raw.autoFps)) >= 0 ? Number(raw.autoFps) : 0;
      d.lampBudget = [0, 2, 4, 8].indexOf(Number(raw.lampBudget)) >= 0 ? Number(raw.lampBudget) : 8;
      return d;
    }

    _loadSave() {
      try {
        const raw = localStorage.getItem(CFG.storageKey);
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data && data.settings) {
          this.settings.gfx = this._sanitizeGfx(data.settings.gfx);
          // V32 geçişi: eski kayıtlarda iz/hayalet bırakan TAA ve hareket bulanıklığını tek seferlik kapat
          if (!data.v32Migrated) {
            this.settings.gfx.taa = false;
            this.settings.gfx.mb = false;
            if (this.settings.gfx.shadowFreq > 2) this.settings.gfx.shadowFreq = 2;
          }
          if (CFG.difficulties[data.settings.difficulty]) this.settings.difficulty = data.settings.difficulty;
          if (CFG.track.lapsOptions.indexOf(Number(data.settings.laps)) >= 0) this.settings.laps = Number(data.settings.laps);
          this.settings.muted = !!data.settings.muted;
          if (['cycle','6','12','17','23'].includes(data.settings.timeOfDay)) this.settings.timeOfDay = data.settings.timeOfDay;
          if (['auto','clear','rain','storm','snow'].includes(data.settings.weather)) this.settings.weather = data.settings.weather;
          if (Object.prototype.hasOwnProperty.call(NR.maps, data.settings.map)) this.settings.map = data.settings.map;
          if (NR.fleet.some(function (c) { return c.id === data.settings.car; })) this.settings.car = data.settings.car;
          if (data.settings.mode === 'mobile' || data.settings.mode === 'pc') this.settings.mode = data.settings.mode;
          if (data.settings.playMode === 'race' || data.settings.playMode === 'open' || data.settings.playMode === 'time') this.settings.playMode = data.settings.playMode;
          if (data.settings.open && typeof data.settings.open === 'object') this.settings.open = data.settings.open;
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
        localStorage.setItem(CFG.storageKey, JSON.stringify({ v32Migrated: true, settings: this.settings, recordsByMap: this.recordsByMap }));
      } catch (e) { /* depolama kapalıysa sessizce geç */ }
    }

    // Eski kayıtlara yeni alanları (zamana karşı + drift rekoru) ekler.
    _ensureRecords(obj) {
      if (!obj || typeof obj !== 'object') obj = {};
      const num = function (v) { return (typeof v === 'number' && isFinite(v) && v > 0) ? v : null; };
      for (const k of ['easy', 'normal', 'hard']) {
        if (!obj[k] || typeof obj[k] !== 'object') obj[k] = { bestLap: null, bestRace: null, wins: 0, races: 0 };
        const r = obj[k];
        r.bestLap = num(r.bestLap); r.bestRace = num(r.bestRace);
        r.wins = Number(r.wins) || 0; r.races = Number(r.races) || 0;
      }
      if (!obj.time || typeof obj.time !== 'object') obj.time = { bestLap: null, bestRace: null, runs: 0 };
      obj.time.bestLap = num(obj.time.bestLap); obj.time.bestRace = num(obj.time.bestRace);
      obj.time.runs = Number(obj.time.runs) || 0;
      obj.driftBest = Math.max(0, Math.round(Number(obj.driftBest) || 0));
      return obj;
    }

    // Açık dünya ilerlemesini (yıldızlar, hız tuzağı rekorları, sprint süreleri) doğrular.
    _ensureOpenProgress() {
      const o = (this.settings.open && typeof this.settings.open === 'object') ? this.settings.open : null;
      const meta = NR.OpenWorld.META;
      const stars = [];
      for (let i = 0; i < meta.stars; i++) stars.push(!!(o && o.stars && o.stars[i]));
      const traps = {}, sprints = {};
      if (o && o.traps) for (const k of Object.keys(o.traps)) { const v = Number(o.traps[k]); if (isFinite(v) && v > 0) traps[k] = Math.round(v); }
      if (o && o.sprints) for (const k of Object.keys(o.sprints)) { const v = Number(o.sprints[k]); if (isFinite(v) && v > 0) sprints[k] = v; }
      const driftBest = Math.max(0, Math.round(Number(o && o.driftBest) || 0));
      this.settings.open = { stars: stars, traps: traps, sprints: sprints, driftBest: driftBest };
      return this.settings.open;
    }

    _loadGhosts() {
      try {
        const raw = localStorage.getItem('nitro-rotasi-ghost-v1');
        if (!raw) return {};
        const data = JSON.parse(raw);
        const out = {};
        if (!data || typeof data !== 'object') return out;
        for (const id of Object.keys(NR.maps)) {
          const g = data[id];
          if (!g || typeof g !== 'object') continue;
          const lap = Number(g.lap), s = g.samples;
          if (!(lap > 0) || !Array.isArray(s) || s.length < 12 || s.length % 6 !== 0) continue;
          let ok = true;
          for (let i = 0; i < s.length; i++) {
            if (typeof s[i] !== 'number' || !isFinite(s[i])) { ok = false; break; }
            if (i % 6 === 1 && (s[i] < -20000 || s[i] > 20000)) { ok = false; break; }
            if (i % 6 === 3 && (s[i] < -20000 || s[i] > 20000)) { ok = false; break; }
          }
          if (!ok) continue;
          out[id] = { lap: lap, car: (typeof g.car === 'string' && NR.fleet.some(function (c) { return c.id === g.car; })) ? g.car : 'hyper', samples: s };
        }
        return out;
      } catch (e) { return {}; }
    }

    _saveGhosts() {
      try { localStorage.setItem('nitro-rotasi-ghost-v1', JSON.stringify(this.ghosts || {})); } catch (e) { /* depolama doluysa sessizce geç */ }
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
      if (!this.recordsByMap[id] || typeof this.recordsByMap[id] !== 'object') this.recordsByMap[id] = {};
      this._ensureRecords(this.recordsByMap[id]);
      this.records = this.recordsByMap[id];
    }

    _releaseScene() {
      this.sceneOptimization.restore();
      for (const car of this.cars) if (car.visual && car.visual.reflect && car.visual.reflect.dispose) car.visual.reflect.dispose();
      const geometries = new Set(), materials = new Set(), textures = new Set();
      this.scene.traverse(function (obj) {
        if (obj.userData.fx) return;
        // GLB şablonları (geometri/malzeme) sahneler arasında paylaşılır; burada atılmaz.
        if (obj.geometry && !obj.geometry.userData.shared) geometries.add(obj.geometry);
        if (obj.material) for (const m of (Array.isArray(obj.material) ? obj.material : [obj.material])) if (!m.userData.shared) materials.add(m);
      });
      for (const m of materials) {
        for (const v of Object.values(m)) if (v && v.isTexture && v.userData.worldOwned) textures.add(v);
        // ShaderMaterial doku üniteleri (parçacık, yol POM) materials.uniforms içinde tutulur.
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture && u.value.userData.worldOwned) textures.add(u.value);
        m.dispose();
      }
      for (const g of geometries) g.dispose();
      for (const t of textures) t.dispose();
    }

    _changeWorld() {
      this._restoreTrackWorld();
      this._updateMapInfo();
      this.resetGrid();
      this._snapMenuCamera();
      this._applyMenuMode();
      this._save();
    }

    /* ================= Oyun modu: yarış / açık dünya ================= */
    // Menüde seçilen moda göre satırları, bilgi metnini, kayıtları ve başlat düğmesini günceller.
    _applyMenuMode() {
      const mode = this.settings.playMode;
      const open = mode === 'open', time = mode === 'time';
      document.body.classList.toggle('menu-open', open);
      document.body.classList.toggle('menu-time', time);
      this.hud.setMenuSelection(this.settings.difficulty, this.settings.laps, this.settings.mode, mode);
      const lbl = document.getElementById('btn-start-label');
      if (lbl) lbl.textContent = open ? 'AÇIK DÜNYAYA GİR' : time ? 'ZAMAN TURUNA BAŞLA' : 'YARIŞA BAŞLA';
      if (open) {
        const info = document.getElementById('map-info');
        if (info) info.textContent = 'Açık dünya · 1800 m × 1800 m · şehir, dağ yolu, göl, ralli, havaalanı · yıldız topla, hız tuzağı rekoru kır, sprint at';
        this.hud.renderOpenRecords(this.settings.open, NR.OpenWorld.META);
      } else if (time) {
        this._updateMapInfo();
        const info = document.getElementById('map-info');
        if (info) info.textContent += ' · Zamana karşı: hayaletle yarış, rekor kır';
        this.hud.renderTimeRecords(this.records.time, this.ghosts[this.settings.map], this.records.driftBest);
      } else {
        this._updateMapInfo();
        this.hud.renderRecords(this.records, this.settings.difficulty);
      }
      this._needsRender = true;
    }

    startSelected() {
      if (this.settings.playMode === 'open') this.startOpenWorld();
      else this.startRace();
    }

    startOpenWorld() {
      this.audio.unlock(); this.audio.click();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      this._releaseTouch();
      if (this._open && this.openWorld && this._openWorldCar === this.settings.car) {
        this._enterOpenWorld();
        return;
      }
      const self = this;
      this.worldBusy = true;
      this.hud.setLoading(true, 'Açık dünya hazırlanıyor…');
      requestAnimationFrame(function () { setTimeout(function () {
        try {
          self._buildOpenWorld();
          self._enterOpenWorld();
        } catch (e) {
          console.error(e);
          self.hud.showMessage('AÇIK DÜNYA YÜKLENEMEDİ', String((e && e.message) || e), 4000);
        } finally {
          self.worldBusy = false;
          self.hud.setLoading(false);
        }
      }, 30); });
    }

    _buildOpenWorld() {
      this._clearGhost();
      this._timeAttack = false;
      if (this.hud) { this.hud.setTimeAttack(false); this.hud.resetDriftHud(); }
      this._resetDrift();
      this._releaseScene();
      NR.resetWorldDetailCache();
      this.scene = new THREE.Scene();
      this._open = true;
      this.track = null;
      this.openWorld = new NR.OpenWorld(this.scene, this.renderer, this);
      this.sceneOptimization = { restore: function () {}, update: function () {} };
      this.distanceCuller = NR.makeDistanceCuller(this.scene, true);
      this._applyShadowSize();
      this._applyGfxSettings();
      this.effects = new NR.Effects(this.scene);
      this.cars = [];
      this._buildCars();
      this._openWorldCar = this.settings.car;
      this.hud.mapStatic = { open: this.openWorld.minimap };
      this.hud.setOpenMode(true);
      this.reflectionFrame = 0;
      this._aiReflectCursor = 0;
      this._aiEnvReady = false;
      this._shadowFrame = -1;
      this._applySky();
      this.environment = new NR.Environment(this);
      this._needsRender = true;
    }

    _enterOpenWorld() {
      const w = this.openWorld, p = this.player;
      this._timeAttack = false;
      this._runDriftRecord = false;
      this._finishInfo = null;
      this._resultData = null;
      this._resetDrift();
      this.hud.setTimeAttack(false);
      w.resetPlayer(p, this);
      NR.VehiclePhysics.reset(p);
      this.state = 'RACING';
      this.raceTime = 0;
      this.finishDelay = 0; this.finishCamTime = 0; this.resultsShown = false; this.finishPosition = 0;
      this.wrongWay = 0; this.shake = 0;
      this.cameraModeIndex = 0;
      this.cdHideTimer = 0; this.countdown = 0; this.lastCountShown = null;
      this.hud.setScreen('none');
      this.hud.hideMessage();
      this.hud.setWrongWay(false);
      this.hud.setCountdown(null);
      this.hud.setNitro(true);
      this.hud.buildMinimapBg();
      this.audio.lastGear = 1;
      this.camYaw = p.yaw;
      this._applyVisual(p, 0.016, true);
      this._snapCamera();
      this._shadowFrame = -1;
      this._aiReflectCursor = 0;
      this._needsRender = true;
      this._updateOpenHud();
      this.hud.drawMinimap(w.trafficDots(), p);
      this.lastTime = performance.now();
    }

    // Açık dünyadan çıkıp yarış dünyasını (pist + rakipler + menü sahnesi) yeniden kurar.
    _restoreTrackWorld() {
      this._clearGhost();
      this._timeAttack = false;
      this._resetDrift();
      this._runDriftRecord = false;
      this._finishInfo = null;
      this._resultData = null;
      if (this.hud) { this.hud.setTimeAttack(false); this.hud.resetDriftHud(); }
      this._releaseScene();
      NR.resetWorldDetailCache();
      this.openWorld = null;
      this._open = false;
      this._openWorldCar = null;
      this.scene = new THREE.Scene();
      this.track = new NR.Track(this.scene, this.renderer, NR.mapConfig(this.settings.map));
      this.sceneOptimization = NR.optimizeTrack(this.track);
      this.distanceCuller = NR.makeDistanceCuller(this.scene, false);
      this._applyShadowSize();
      this._applyGfxSettings();
      this.effects = new NR.Effects(this.scene);
      this.cars = []; this._buildCars();
      this._selectRecords();
      this.hud.mapStatic = { track: this.track };
      this.hud.setOpenMode(false);
      this.hud.buildMinimapBg();
      this.reflectionFrame = 0;
      this._shadowFrame = -1;
      this._aiReflectCursor = 0;
      this._aiEnvReady = false;
      this._applySky();
      this.environment = new NR.Environment(this);
      this._needsRender = true;
    }

    _changeCar() {
      const car = this.player, old = car.visual;
      this.scene.remove(old.group);
      this._disposeVisual(old);
      const def = NR.fleet.find(c => c.id === this.settings.car) || NR.fleet[0];
      car.def = Object.assign({}, def, { name: 'SEN' });
      car.colorHex = def.color; car.colorCss = U.hexToCss(def.color);
      car.visual = NR.createCar(car.def, true);
      NR.optimizeCar(car.visual, car.def, true);
      this.scene.add(car.visual.group);
      car._tailState = 0;
      NR.VehiclePhysics.reset(car);
      this._applyVisual(car, 0, true);
      if (this.environment) this.environment.registerCars();
      this._applyCarDetail(!!(this.settings.gfx && this.settings.gfx.liteCar));
      this.reflectionFrame = 0;
      this._shadowFrame = -1;
      this._aiReflectCursor = 0;
      this._needsRender = true;
      this._save();
    }

    /* ================= Harici varlıklar (HDRI + GLB) ================= */
    _disposeVisual(v) {
      if (!v) return;
      if (v.reflect && v.reflect.dispose) v.reflect.dispose();
      if (v.ownedMats) for (const m of v.ownedMats) if (m && m.dispose) m.dispose();
      if (v.ownedTexs) for (const t of v.ownedTexs) if (t && t.dispose) t.dispose();
      if (v.ownedGeos) for (const g of v.ownedGeos) if (g && g.dispose) g.dispose();
      if (v.shared) return;
      const geometry = new Set(), material = new Set();
      v.group.traverse(function (o) {
        if (o.userData && o.userData.fx) return;   // paylaşılan ışık/gölge yardımcıları (carlights.js)
        if (o.geometry) geometry.add(o.geometry);
        if (o.material) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) material.add(m);
      });
      for (const g of geometry) g.dispose();
      for (const m of material) m.dispose();
    }

    /* ================= Hayalet araç (zamana karşı) ================= */
    _buildGhost(g) {
      this._clearGhost();
      const fleet = NR.fleet || [];
      const def = fleet.find(c => c.id === g.car) || fleet.find(c => c.id === this.settings.car) || fleet[0];
      if (!def) return;
      const visual = NR.createCar(Object.assign({}, def, { name: 'HAYALET' }), false);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x63e6ff, transparent: true, opacity: 0.36, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide
      });
      visual.group.traverse(function (o) {
        if (o.userData && o.userData.fx) { o.visible = false; return; }
        if (o.isMesh) {
          o.material = mat; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 6;
        } else if (o.isSprite || o.isPoints || o.isLine) {
          o.visible = false;
        }
      });
      if (visual.flames) for (const fg of visual.flames) fg.visible = false;
      if (visual.carFx) visual.carFx.visible = false;
      visual.group.visible = false;
      this.scene.add(visual.group);
      this.ghostVisual = visual;
      this._ghostMat = mat;
    }

    _clearGhost() {
      const v = this.ghostVisual;
      if (v) {
        if (v.group && v.group.parent) v.group.parent.remove(v.group);
        try { if (v.reflect && v.reflect.dispose) v.reflect.dispose(); } catch (e) { /* yok say */ }
        if (v.ownedMats) for (const m of v.ownedMats) if (m && m.dispose) m.dispose();
        if (v.ownedTexs) for (const t of v.ownedTexs) if (t && t.dispose) t.dispose();
        if (v.ownedGeos) for (const g of v.ownedGeos) if (g && g.dispose) g.dispose();
        // GLB şablon geometrileri paylaşılır; prosedürel geometriler araç başına üretilir.
        if (!v.shared) {
          const geos = new Set();
          v.group.traverse(function (o) {
            if (o.userData && o.userData.fx) return;
            if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) geos.add(o.geometry);
          });
          for (const g of geos) g.dispose();
        }
      }
      if (this._ghostMat) { this._ghostMat.dispose(); this._ghostMat = null; }
      this.ghostVisual = null;
    }

    toggleGhost() {
      if (!this._timeAttack || this._open) return;
      this._ghostEnabled = !this._ghostEnabled;
      this._needsRender = true;
      if (!this._ghostData) { this.hud.showCamPill('Bu pistte henüz hayalet yok'); return; }
      this.hud.showCamPill(this._ghostEnabled ? 'Hayalet açık' : 'Hayalet kapalı');
      this._updateTimeAttackHud();
    }

    _pushGhostSample(t, dLap, final) {
      const p = this.player, rec = this._lapRec;
      if (!p || !rec) return;
      const n = rec.length;
      const lastT = n >= 6 ? rec[n - 6] : -1;
      const x = Math.round(p.x * 100) / 100, z = Math.round(p.z * 100) / 100;
      const yaw = Math.round(p.yaw * 1000) / 1000;
      if (t <= lastT + 0.0005) {
        if (final && n >= 6) {
          rec[n - 6] = Math.round(t * 1000) / 1000; rec[n - 5] = x; rec[n - 4] = Math.round(this.track.heightAt(p.s) * 100) / 100;
          rec[n - 3] = z; rec[n - 2] = yaw; rec[n - 1] = Math.round(U.clamp(dLap, 0, this.track.L) * 100) / 100;
        }
        return;
      }
      if (!final && n >= 6 * 4200) return;
      rec.push(
        Math.round(t * 1000) / 1000, x, Math.round(this.track.heightAt(p.s) * 100) / 100, z, yaw,
        Math.round(U.clamp(dLap, 0, this.track.L) * 100) / 100
      );
    }

    _sampleGhost(dt) {
      if (!this._timeAttack || this.state !== 'RACING' || !this.track) return;
      this._lapSampleAcc += dt;
      while (this._lapSampleAcc >= 0.05) {
        this._lapSampleAcc -= 0.05;
        const p = this.player;
        this._pushGhostSample(this.raceTime - p.lapStart, p.q - p.completedLaps * this.track.L, false);
      }
    }

    _onTimeAttackLap(lapT) {
      this._ghostNewThisLap = false;
      if (!this.track) return false;
      const rec = this._lapRec;
      this._pushGhostSample(lapT, this.track.L, true);
      this._lapRec = [];
      this._lapSampleAcc = 0;
      if (this.player && this.player.completedLaps < this.totalLaps) {
        const dNew = U.clamp(this.player.q - this.player.completedLaps * this.track.L, 0, this.track.L);
        this._pushGhostSample(0, dNew, false);
      }
      if (!rec || rec.length < 12) return false;
      const prev = this.ghosts[this.settings.map];
      if (!prev || lapT < prev.lap) {
        this.ghosts[this.settings.map] = { lap: +lapT.toFixed(3), car: this.settings.car, samples: rec };
        this._saveGhosts();
        this._newGhostThisRun = true;
        this._ghostNewThisLap = true;
        return true;
      }
      return false;
    }

    _ghostDelta(lapT, lapD) {
      const g = this._ghostData;
      if (!g || !this._ghostEnabled) return null;
      const s = g.samples, n = s.length;
      if (n < 12) return null;
      const count = n / 6;
      if (s[5] >= lapD) return lapT - s[0];
      if (s[n - 1] <= lapD) return lapT - s[n - 6];
      let lo = 0, hi = count - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (s[mid * 6 + 5] < lapD) lo = mid; else hi = mid;
      }
      const iA = lo * 6, iB = hi * 6, dA = s[iA + 5], dB = s[iB + 5];
      const a = dB > dA + 1e-5 ? U.clamp((lapD - dA) / (dB - dA), 0, 1) : 1;
      const tg = U.lerp(s[iA], s[iB], a);
      return lapT - tg;
    }

    _updateTimeAttackHud() {
      if (!this._timeAttack || !this.hud) return;
      const p = this.player, g = this._ghostData;
      let delta = null;
      if (g && this._ghostEnabled && this.state === 'RACING' && this.track) {
        const lapT = Math.max(0, this.raceTime - p.lapStart);
        const lapD = U.clamp(p.q - p.completedLaps * this.track.L, 0, this.track.L);
        delta = this._ghostDelta(lapT, lapD);
      }
      this.hud.updateTimeAttack({
        hasGhost: !!(g && g.samples && g.samples.length >= 12),
        ghostOn: this._ghostEnabled,
        ghostLap: g ? g.lap : null,
        delta: delta
      });
    }

    _updateGhost(dt) {
      const vis = this.ghostVisual, g = this._ghostData;
      if (!this._timeAttack || this._open || !vis || !g) { if (vis) vis.group.visible = false; return; }
      const show = this._ghostEnabled && this.state === 'RACING';
      if (!show) { vis.group.visible = false; return; }
      const s = g.samples, n = s.length;
      if (n < 12) { vis.group.visible = false; return; }
      const p = this.player;
      if (this._ghostLapToken !== p.completedLaps) {
        this._ghostLapToken = p.completedLaps;
        this._ghostCursor = 0;
        this._ghostLastLapT = -1;
      }
      const lapT = Math.max(0, this.raceTime - p.lapStart);
      if (lapT < (this._ghostLastLapT || 0)) this._ghostCursor = 0;
      this._ghostLastLapT = lapT;
      let c = this._ghostCursor;
      while (c + 6 < n && s[c + 6] <= lapT) c += 6;
      this._ghostCursor = c;
      const xA = s[c + 1], yA = s[c + 2], zA = s[c + 3], yawA = s[c + 4];
      let x = xA, y = yA, z = zA, yaw = yawA;
      if (c + 6 < n) {
        const tA = s[c], tB = s[c + 6], dT = tB - tA;
        const a = dT > 1e-5 ? U.clamp((lapT - tA) / dT, 0, 1) : 1;
        x = U.lerp(xA, s[c + 7], a); y = U.lerp(yA, s[c + 8], a); z = U.lerp(zA, s[c + 9], a);
        yaw = yawA + U.wrapAngle(s[c + 10] - yawA) * a;
      }
      vis.group.visible = true;
      vis.group.position.set(x, y + 0.03 + Math.sin(this.visualTime * 3.2) * 0.025, z);
      vis.group.rotation.order = 'YXZ';
      vis.group.rotation.set(0, yaw, 0);
      if (this._ghostMat) this._ghostMat.opacity = 0.36 + Math.sin(this.visualTime * 5) * 0.06;
    }

    _rumble(strong, weak, ms) {
      if (this.gamepad && this.gamepad.rumble) this.gamepad.rumble(strong, weak, ms);
    }

    /* ================= Drift puanı ================= */
    _getDriftBest() {
      if (this._open) return (this.settings.open && this.settings.open.driftBest) || 0;
      return (this.records && this.records.driftBest) || 0;
    }

    _setDriftBest(v) {
      v = Math.max(0, Math.round(v || 0));
      if (this._open) {
        if (!this.settings.open) this._ensureOpenProgress();
        this.settings.open.driftBest = v;
      } else if (this.records) {
        this.records.driftBest = v;
      }
    }

    _resetDrift() {
      const d = this._drift;
      if (d) { d.active = false; d.pending = 0; d.mult = 1; d.time = 0; d.grace = 0; }
      if (this.hud) this.hud.resetDriftHud();
    }

    _updateDrift(dt) {
      const d = this._drift, p = this.player, hud = this.hud;
      if (!d || !p || !hud) return;
      if (this.state !== 'RACING' || p.finished) {
        if (d.active) { d.active = false; d.pending = 0; d.mult = 1; d.time = 0; d.grace = 0; hud.hideDrift(); }
        return;
      }
      const speed = p.speed || 0, slip = p.slip || 0;
      const drifting = speed > 8.5 && slip > 2.3 && p.vf > 3;
      if (drifting) {
        if (!d.active) { d.active = true; d.pending = 0; d.time = 0; d.mult = 1; }
        d.grace = 0.28;
        d.time += dt;
        d.mult = Math.min(5, 1 + Math.floor(d.time / 1.4));
        const rate = speed * (slip - 1.4) * 2.3;
        d.pending += rate * d.mult * dt;
        hud.updateDrift({ score: d.pending, mult: d.mult, time: d.time });
      } else if (d.active) {
        d.grace -= dt;
        if (d.grace <= 0) this._bankDrift();
        else hud.updateDrift({ score: d.pending, mult: d.mult, time: d.time });
      }
    }

    _bankDrift() {
      const d = this._drift;
      if (!d || !d.active) return;
      const pts = Math.round(d.pending);
      d.active = false; d.pending = 0; d.time = 0; d.mult = 1; d.grace = 0;
      if (pts < 25) { this.hud.hideDrift(); return; }
      const isBest = pts > this._getDriftBest();
      if (isBest) {
        this._setDriftBest(pts);
        this._runDriftRecord = true;
        this._save();
      }
      this.hud.showDriftBank(pts, isBest);
      if (NR.Garage && pts >= 150) {
        const cr = Math.min(250, Math.round(pts / 25));
        if (cr > 0) NR.Garage.addCredits(cr);
      }
      if (this.audio) { if (isBest) this.audio.bestLap(); else this.audio.lapChime(); }
    }

    _breakDrift() {
      const d = this._drift;
      if (!d || !d.active) return;
      d.active = false; d.pending = 0; d.time = 0; d.mult = 1; d.grace = 0;
      this.hud.showDriftCancel();
    }

    _applyTimeAttackMode() {
      const on = !!this._timeAttack && !this._open;
      for (const car of this.cars) {
        if (car.isPlayer || !car.visual) continue;
        car.visual.group.visible = !on;
      }
      this.hud.setTimeAttack(on);
    }

    _applySky() {
      const A = NR.Assets;
      if (!A || !A.ready || !this.scene) return;
      if (A.applySky(this.scene, this._open ? this.openWorld : this.track, this.renderer)) {
        this._shadowFrame = -1;
        this._needsRender = true;
      }
      if (this.environment && this.environment.scene === this.scene) this.environment.update(0);
    }

    // Prosedürel araç görsellerini (ve istenirse mevcut GLB'leri) güncel moda uygun GLB görselleriyle değiştirir.
    _refreshCarVisuals(force) {
      if (!this.cars) return;
      for (const car of this.cars) {
        const old = car.visual;
        if (old && old.glb && !force) continue;
        if (old) { this.scene.remove(old.group); this._disposeVisual(old); }
        const visual = NR.createCar(car.def, car.isPlayer);
        NR.optimizeCar(visual, car.def, car.isPlayer);
        this.scene.add(visual.group);
        car.visual = visual;
        car._tailState = 0;
        this._applyVisual(car, 0, true);
      }
      this.reflectionFrame = 0;
      this._aiReflectCursor = 0;
      this._aiEnvReady = false;
      this._shadowFrame = -1;
      if (this.environment) this.environment.registerCars();
      this._applyCarDetail(!!(this.settings.gfx && this.settings.gfx.liteCar));
      this._needsRender = true;
    }

    // main.js varlıklar hazır olduğunda çağırır: gökyüzü ve araçlar canlıda yükseltilir.
    onAssetsReady() {
      const A = NR.Assets;
      if (!A || !A.ready) return;
      A.lowPower = this._profile === 'mobile';
      this._applySky();
      this._refreshCarVisuals(false);
      if (this.ghostVisual && this._ghostData) this._buildGhost(this._ghostData);
      this._applyAniso();
      this._needsRender = true;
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
          x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, vy: 0, vf: 0, vl: 0, speed: 0, slip: 0,
          airborne: false, airTime: 0, _visPitch: 0, _visRoll: 0,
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
        NR.VehiclePhysics.reset(car);
        return car;
      };
      const selected = NR.fleet.find(function (c) { return c.id === self.settings.car; }) || NR.fleet[0];
      this.cars.push(mk(Object.assign({}, selected, { name: 'SEN' }), 0, true, 5));
      if (!this._open) {
        for (let i = 0; i < CFG.drivers.length; i++) {
          this.cars.push(mk(CFG.drivers[i], i + 1, false, i));
        }
      }
      this.player = this.cars[0];
      if (NR.Garage) NR.Garage.applyToCar(this.player);
      this._applyCarDetail(!!(this.settings.gfx && this.settings.gfx.liteCar));
    }

    resetGrid() {
      const tr = this.track, L = tr.L;
      this.totalLaps = this.settings.laps;
      this.raceDistance = this.totalLaps * L;
      this.raceTime = 0;
      const timeAtk = !!this._timeAttack && !this._open;
      for (const car of this.cars) {
        const slot = (timeAtk && car.isPlayer) ? { behind: 0, lat: 0 } : CFG.grid[car.gridIndex];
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
        car.y = tr.heightAt(car.s); car.vy = 0; car.airborne = false; car.airTime = 0;
        car._visPitch = null; car._visRoll = null;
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
        NR.VehiclePhysics.reset(car);
        this._applyVisual(car, 0.016, true);
      }
      this.wrongWay = 0;
      this.shake = 0;
      this._lapRec = []; this._lapSampleAcc = 0;
      this._ghostCursor = 0; this._ghostLapToken = -1; this._ghostLastLapT = -1;
      this._ghostNewThisLap = false;
      this._resetDrift();
      if (this.hud) this.hud.setWrongWay(false);
    }

    /* ================= Olay bağlama ================= */
    _bindEvents() {
      const self = this;
      const $ = function (id) { return document.getElementById(id); };
      const on = function (id, ev, fn) { const el = $(id); if (el) el.addEventListener(ev, fn); };

      const mapSelect = $('map-select'), carSelect = $('car-select');
      for (const el of document.querySelectorAll('[data-environment]')) {
        const key = el.dataset.environment;
        el.value = self.settings[key];
        el.addEventListener('change', function () {
          const value = el.value;
          for (const other of document.querySelectorAll('[data-environment]')) if (other.dataset.environment === key) other.value = value;
          if (key === 'weather') self.environment.setWeather(value);
          else self.environment.setTime(value);
        });
      }
      on('btn-service', 'click', function () {
        if (self.state !== 'RACING' || !self._open) return;
        if (self.player.speed > 0.5) { self.hud.showCamPill('Servis için tamamen dur'); return; }
        self.serviceRemaining = 5;
        self.hud.showCamPill('Yol yardımı: 5 saniye dur');
      });
      mapSelect.value = self.settings.map; carSelect.value = self.settings.car;
      on('map-select', 'change', function () {
        if (self.state !== 'MENU' || self.worldBusy || self.settings.playMode === 'open') return;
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
      on('btn-start', 'click', function () { if (!self.worldBusy) { self.audio.unlock(); self.startSelected(); } });
      on('btn-pause', 'click', function () { self.togglePause(); });
      on('btn-mute', 'click', function () { self.audio.unlock(); self.toggleMute(); });
      on('btn-resume', 'click', function () { self.resume(); });
      on('btn-restart-pause', 'click', function () { self._open ? self.startOpenWorld() : self.startRace(); });
      on('btn-menu-pause', 'click', function () { self.toMenu(); });
      on('btn-restart', 'click', function () { self.startRace(); });
      on('btn-menu', 'click', function () { self.toMenu(); });

      document.querySelectorAll('[data-play]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (self.state !== 'MENU' || self.worldBusy) return;
          const rawPlay = b.getAttribute('data-play');
          const pm = rawPlay === 'open' ? 'open' : rawPlay === 'time' ? 'time' : 'race';
          if (self.settings.playMode === pm) return;
          self.settings.playMode = pm;
          self.audio.unlock(); self.audio.click();
          self._save();
          self._applyMenuMode();
        });
      });
      document.querySelectorAll('[data-diff]').forEach(function (b) {
        b.addEventListener('click', function () {
          const d = b.getAttribute('data-diff');
          if (!CFG.difficulties[d]) return;
          self.settings.difficulty = d; self.audio.unlock(); self.audio.click();
          self._save();
          self._applyMenuMode();
        });
      });
      document.querySelectorAll('[data-laps]').forEach(function (b) {
        b.addEventListener('click', function () {
          const n = Number(b.getAttribute('data-laps'));
          if (CFG.track.lapsOptions.indexOf(n) < 0) return;
          self.settings.laps = n; self.audio.unlock(); self.audio.click();
          self._save();
          self._applyMenuMode();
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
        else if (c === 'KeyG') { if (self.state === 'RACING' || self.state === 'COUNTDOWN') self.toggleGhost(); }
        else if (c === 'KeyR') { if (self.state === 'RACING') self.resetPlayerToTrack(); }
        else if (c === 'KeyB') { if (self.hud && self.hud.toggleMinimapMode) self.hud.toggleMinimapMode(); }
        else if (c === 'KeyN') {
          if (self._open && self.openWorld) {
            self.openWorld.gpsEnabled = !self.openWorld.gpsEnabled;
            self.hud.showCamPill(self.openWorld.gpsEnabled ? 'GPS okları açık' : 'GPS okları kapalı');
          }
        }
        else if (c === 'Enter') {
          if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
          if (self.state === 'MENU') { self.audio.unlock(); self.startSelected(); }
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
      if (NR.initSettingsPanel) NR.initSettingsPanel(self);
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
      NR.shadowSize = mobile ? 512 : 4096;
      if (this.renderer) NR.maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), mobile ? 4 : 16);
      if (NR.optimization) {
        NR.optimization.highDistance = mobile ? 18 : 38;
        NR.optimization.billboardDistance = mobile ? 70 : 105;
      }
    }

    _applyShadowSize() {
      const sun = (this.track && this.track.sun) || (this.openWorld && this.openWorld.sun);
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

    // Küpleri serbest bırakır. Yeni yüzler sonraki karelere dağıtılır.
    _rebuildReflections() {
      const cars = this.cars;
      if (!cars || !cars.length) return;
      for (const car of cars) {
        const r = car.visual.reflect;
        if (r && r.dispose) r.dispose();
      }
      this.reflectionFrame = 0;
      this._aiReflectCursor = 0;
      this._aiEnvReady = false;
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
      this._perfWarmup = mode === 'mobile' ? 30 : 10;
      this._applyQuality(mode === 'pc' && this._savedQuality ? this._savedQuality : 0);
      if (NR.Assets && NR.Assets.ready) {
        this._applySky();
        this._refreshCarVisuals(true);
        this._applyAniso();
      }
      if (this.environment) this.environment.update(0);
      this._save();
      if (this.hud) this.hud.setMenuSelection(this.settings.difficulty, this.settings.laps, this.settings.mode, this.settings.playMode);
    }

    _applyQuality(level) {
      level = U.clamp(level | 0, 0, QUALITY.length - 1);
      // Masaüstünde grafikler düşürülmez: her zaman tam kalite (1920×1080, HDR/AgX, tam detay).
      if (this._profile !== 'mobile') level = 0;
      if (level === this._qualityLevel && this._qualityCfg) return;
      const mobile = this._profile === 'mobile';
      if (NR.Assets) NR.Assets.lowPower = mobile;
      const q = QUALITY[level], t = mobile ? 0 : 1;
      this._qualityLevel = level;
      this._qualityCfg = {
        dpr: q.dpr[t], shadow: q.shadow[t], reflect: q.reflect[t], ai: q.ai[t], smoke: q.smoke[t],
        blur: q.blur[t], mbSkip: q.mbSkip[t], rays: q.rays[t], mb: q.mb[t], bloom: q.bloom[t], grade: q.grade[t]
      };
      const shadowCap = this.renderer.capabilities.maxTextureSize;
      const shadowSize = Math.min(shadowCap, mobile ? 512 : PC_SHADOW_SIZE[Math.min(level, PC_SHADOW_SIZE.length - 1)]);
      if (NR.shadowSize !== shadowSize) {
        NR.shadowSize = shadowSize;
        this._applyShadowSize();
      }
      if (NR.setSmokeSteps) NR.setSmokeSteps(q.smoke[t]);
      if (NR.motionBlur && NR.motionBlur.settings) {
        NR.motionBlur.settings.taps = Math.min(8, q.blur[t]);
        NR.motionBlur.settings.interval = q.mbSkip[t];
        NR.motionBlur.settings.enabled = !!q.mb[t];
      }
      if (NR.bloom && NR.bloom.settings) NR.bloom.settings.enabled = !!q.bloom[t];
      if (NR.postFx && NR.postFx.settings) NR.postFx.settings.enabled = !!q.grade[t];
      if (NR.setGodRaySamples) NR.setGodRaySamples(q.rays[t]);
      if (NR.screenFxSettings) {
        if (mobile) Object.assign(NR.screenFxSettings, { ao: 0, ssr: 0, dof: 0, taa: 0, ssgi: 0, bloom: 0, rays: 0, mb: 0 });
        else Object.assign(NR.screenFxSettings, FX_TIERS[Math.min(level, FX_TIERS.length - 1)], { dof: 0 });
      }
      // Bilgisayar modu: sahne HDR doğrusal hedefe çizilir (ton eşleme son geçişte AgX ile); telefon: doğrudan ACES
      this.renderer.toneMapping = (!mobile && !!this._qualityCfg.grade) ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
      this._perfFrames = 0;
      this._perfSum = 0;
      this._perfGood = 0;
      this._perfCooldown = mobile ? 1.5 : 0.5;
      this._shadowFrame = -1;
      this._needsRender = true;
      this._applyPixelRatio();
      this._applyGfxSettings();
    }

    _applyPixelRatio() {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      const cap = this._qualityCfg ? this._qualityCfg.dpr : 2;
      const nativeRatio = window.devicePixelRatio || 1;
      if (this._profile === 'mobile') {
        this.pixelRatio = Math.min(nativeRatio, cap);
      } else {
        const gfx = this.settings.gfx;
        const scale = (gfx && typeof gfx.res === 'number' && isFinite(gfx.res)) ? U.clamp(gfx.res, 0.25, 1.0) : 1;
        const maxSide = this.renderer.capabilities.maxTextureSize || 4096;
        // Masaüstü hedefi 1920×1080: iç tampon bu sınırı aşmaz; kullanıcı çözünürlük ölçeği uygulanır.
        const fit = Math.min(PC_RENDER_TARGET[0] / w, PC_RENDER_TARGET[1] / h, maxSide / w, maxSide / h);
        this.pixelRatio = Math.max(0.25, fit * scale);
      }
      this.renderer.setPixelRatio(this.pixelRatio);
      this.renderer.setSize(w, h, false);
      if (this.camera) {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
    }

    // Ayarlar panelindeki grafik seçimlerini temel kalite yapılandırmasının üzerine uygular.
    _applyGfxSettings() {
      if (!this._qualityCfg) return;
      const g = this.settings.gfx || (this.settings.gfx = this._defaultGfx());
      const base = this._qualityCfg;
      const mobile = this._profile === 'mobile';
      const cfg = Object.assign({}, base);
      if (!g.hdr) cfg.grade = 0;
      cfg.shadow = g.shadows ? Math.max(1, g.shadowFreq | 0) : 1000000;
      if (!g.reflect) { cfg.reflect = 0; cfg.ai = 0; }
      else { cfg.reflect = base.reflect > 0 ? base.reflect : 5; }
      this._renderCfg = cfg;

      this._fovScale = U.clamp(g.fov || 62, 50, 90) / 62;
      this._viewScale = U.clamp(g.viewDist || 1, 0.5, 1);

      const sun = (this.track && this.track.sun) || (this.openWorld && this.openWorld.sun);
      if (sun && sun.shadow) sun.castShadow = !!g.shadows;
      const cap = (this.renderer && this.renderer.capabilities && this.renderer.capabilities.maxTextureSize) || 4096;
      const shadowSize = Math.min(cap, Math.max(512, g.shadowRes | 0));
      if (NR.shadowSize !== shadowSize) NR.shadowSize = shadowSize;
      if (sun && sun.shadow) this._applyShadowSize();

      const maxAniso = this.renderer && this.renderer.capabilities ? this.renderer.capabilities.getMaxAnisotropy() : 16;
      NR.maxAniso = Math.min(mobile ? 4 : maxAniso, Math.max(1, g.aniso | 0));
      const akey = this._profile + ':' + NR.maxAniso;
      if (this._gfxAnisoKey !== akey) {
        this._gfxAnisoKey = akey;
        if (this.scene) this._applyAniso();
      }

      const post = !!g.post, hdr = !!g.hdr;
      const fx = mobile ? { ao: 0, ssr: 0, taa: 0, ssgi: 0, bloom: 0, rays: 0, mb: 0 } : FX_TIERS[0];
      if (NR.screenFxSettings) {
        Object.assign(NR.screenFxSettings, {
          ao: (post && g.ao) ? fx.ao : 0,
          ssr: (post && g.ssr) ? fx.ssr : 0,
          taa: (post && g.taa) ? fx.taa : 0,
          ssgi: post ? fx.ssgi : 0,
          bloom: (post && g.bloom) ? fx.bloom : 0,
          rays: (post && g.rays) ? fx.rays : 0,
          mb: (post && g.mb) ? fx.mb : 0,
          dof: 0
        });
      }
      if (NR.motionBlur && NR.motionBlur.settings) NR.motionBlur.settings.enabled = post && !!g.mb && !mobile;
      if (NR.bloom && NR.bloom.settings) NR.bloom.settings.enabled = post && !!g.bloom && !mobile;
      if (NR.postFx && NR.postFx.settings) NR.postFx.settings.enabled = hdr && post;
      if (NR.setGodRaySamples) NR.setGodRaySamples((post && g.rays) ? fx.rays : 0);

      if (this.environment && this.environment.update && this.environment.scene === this.scene) this.environment.update(0);
      this._applyCarDetail(!!g.liteCar);
      const rkey = this._profile + ':' + g.res;
      if (this._gfxResKey !== rkey) {
        this._gfxResKey = rkey;
        this._applyPixelRatio();
      }
      if (!g.showFps && this._fpsEl) this._fpsEl.classList.remove('show');
      this._needsRender = true;
    }

    // Hafif araç detayı: iç mekan/döşeme gibi gizli parçaları eşleştirip gizler.
    _applyCarDetail(low) {
      low = !!low;
      const RE = /^(Interior|Floormat|Panel Sides|Hardware|Dashboard|Mechanical|Disc|Brake$)/;
      const cars = this.cars || [];
      for (let i = 0; i < cars.length; i++) {
        const v = cars[i].visual;
        if (!v || !v.group) continue;
        v.group.traverse(function (o) {
          if (!o.isMesh || !o.material) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          let match = false;
          for (let k = 0; k < mats.length; k++) if (mats[k] && RE.test(mats[k].name || '')) { match = true; break; }
          if (!match) return;
          if (low) { if (o.visible) { o.visible = false; o.userData._nrStrip = true; } }
          else if (o.userData._nrStrip) { o.visible = true; o.userData._nrStrip = false; }
        });
      }
    }

    // Çim ve süs detaylarını ayara göre gösterir/gizler (uzaklık elemesini bozmadan).
    _applyGfxVisibility() {
      const g = this.settings.gfx;
      const on = !g || g.grass !== false;
      if (this._gfxDetailScene !== this.scene) {
        this._gfxDetailScene = this.scene;
        this._gfxDetailList = [];
        const list = this._gfxDetailList;
        this.scene.traverse(function (o) {
          if (o.isMesh && (o.userData.grassChunk || o.userData.worldDetail)) list.push(o);
        });
      }
      const list = this._gfxDetailList;
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (!on) { if (m.visible) { m.visible = false; m.userData._nrGfxHidden = true; } }
        else if (m.userData._nrGfxHidden) { m.visible = true; m.userData._nrGfxHidden = false; }
      }
    }

    // Ayarlar panelinden her değişiklikte çağrılır: anında uygular ve kaydeder.
    onSettingsChanged() {
      this.settings.gfx = this._sanitizeGfx(this.settings.gfx);
      if (this.audio) {
        this.audio.setMuted(!!this.settings.muted);
        this.audio.setVolume(this.settings.gfx.volume);
      }
      if (this.hud) {
        this.hud.setMuted(!!this.settings.muted);
        this.hud.setMenuSelection(this.settings.difficulty, this.settings.laps, this.settings.mode, this.settings.playMode);
      }
      this._applyGfxSettings();
      this._save();
    }

    // Kare süresini pencere pencere ölçer; yalnızca güncelleme sıklığı/çözünürlük kademesi değişir.
    _samplePerf(raw) {
      if (this._profile !== 'mobile') return;
      if (this._perfWarmup > 0) { this._perfWarmup--; return; }
      if (document.hidden || this.worldBusy) return;
      if (!(raw > 0) || !Number.isFinite(raw)) return;
      raw = Math.min(raw, 0.5);
      if (this._perfCooldown > 0) { this._perfCooldown -= raw; return; }
      this._perfFrames++;
      this._perfSum += raw;
      const touch = this._profile === 'mobile';
      if (this._perfFrames < (touch ? 20 : 12)) return;
      const avg = this._perfSum / this._perfFrames;
      this._perfFrames = 0;
      this._perfSum = 0;
      // Bilgisayar hedefi 60 FPS: 16.7 ms altı iyi, 20.5 ms üstü düşür; VSync 60 Hz'de yükseltme yapılmaz.
      const slow = touch ? 0.030 : 0.0205;
      const fast = touch ? 0.020 : 0.0155;
      let next = this._qualityLevel;
      if (avg > slow && this._qualityLevel < QUALITY.length - 1) {
        const jump = avg > 0.045 ? 3 : avg > 0.028 ? 2 : 1;
        next = Math.min(QUALITY.length - 1, this._qualityLevel + jump);
        this._perfGood = 0;
      } else if (avg < fast && this._qualityLevel > 0) {
        this._perfGood++;
        if (this._perfGood >= 6) { next = this._qualityLevel - 1; this._perfGood = 0; }
      } else {
        this._perfGood = Math.min(0, this._perfGood + 1);
      }
      if (next !== this._qualityLevel) {
        const down = next > this._qualityLevel;
        this._applyQuality(next);
        // Düşürdükten hemen sonra tekrar yükselmesin: birkaç ölçüm penceresi bekle.
        if (down) { this._perfGood = -4; if (this._profile === 'pc') this._saveQualityPref(); }
      }
    }

    _loadQualityPref() {
      try {
        const q = JSON.parse(localStorage.getItem('nr31_quality') || 'null');
        if (q && q.gpu === this._gpuName && q.level >= 0 && q.level < QUALITY.length) return q.level | 0;
      } catch (e) { /* yok say */ }
      return 0;
    }

    _saveQualityPref() {
      try { localStorage.setItem('nr31_quality', JSON.stringify({ gpu: this._gpuName || '', level: this._qualityLevel })); } catch (e) { /* yok say */ }
    }

    _onResize() {
      this._applyPixelRatio();
      if (this.hud) this.hud.resize();
      this._needsRender = true;
    }

    /* ================= Başlat / menü ================= */
    start() {
      this._applyMenuMode();
      this.hud.setMuted(this.settings.muted);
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
      if (this.gamepad) this.gamepad.poll(dt);
      const frozen = this.state === 'PAUSED' || (this.state === 'FINISHED' && this.resultsShown);
      if (frozen && !this._needsRender) return;
      this.update(dt);
      if (this.state === 'MENU' && !this._needsRender && now < (this._nextMenuRender || 0)) return;
      this._needsRender = false;
      this.render();
      if (raw > 0 && raw < 1) {
        this._fpsFrames++; this._fpsTime += raw;
        if (this._fpsTime >= 0.5) {
          const fpsNow = Math.round(this._fpsFrames / this._fpsTime);
          const g = this.settings.gfx;
          // Otomatik FPS Hedefi: 30 veya 60 FPS seçiliyse lamba bütçesini ve ölçeği yumuşakça ayarla
          if (g && g.autoFps > 0 && !frozen && this.state !== 'MENU') {
            const target = g.autoFps;
            if (fpsNow < target - 5) {
              NR.autoLampCap = Math.max(0, (NR.autoLampCap !== undefined ? NR.autoLampCap : (g.lampBudget || 8)) - 1);
              if (g.res > 0.55) { g.res = Math.max(0.55, +(g.res - 0.05).toFixed(2)); this._applyPixelRatio(); }
            } else if (fpsNow > target + 4) {
              NR.autoLampCap = Math.min(g.lampBudget || 8, (NR.autoLampCap !== undefined ? NR.autoLampCap : 0) + 1);
            }
          } else {
            NR.autoLampCap = undefined;
          }
          if (!this._fpsEl) this._fpsEl = document.getElementById('fps-counter');
          const el = this._fpsEl;
          if (el) {
            if (g && g.showFps) {
              const pr = this.pixelRatio || 1;
              el.textContent = fpsNow + ' FPS · ' +
                Math.round(window.innerWidth * pr) + '×' + Math.round(window.innerHeight * pr) + ' (' + Math.round(pr * 100) + '%)';
              el.classList.add('show');
            } else el.classList.remove('show');
          }
          this._fpsFrames = 0; this._fpsTime = 0;
        }
      }
      if (this.state === 'MENU') this._nextMenuRender = now + (this._profile === 'mobile' ? 50 : 33);
      if (!frozen && this.state !== 'MENU') this._samplePerf(raw);
    }

    render() {
      this.sceneOptimization.restore();
      this.distanceCuller.restore();
      this.distanceCuller.update(this.camera, this.scene.fog ? this.scene.fog.far : (NR.viewProfiles[this._profile] || NR.viewProfiles.pc).distance);
      this._applyGfxVisibility();
      for (const car of this.cars) {
        if (this._timeAttack && !car.isPlayer) continue;
        if (car.visual.updateLod) car.visual.updateLod(this.camera);
      }
      if (this.openWorld) this.openWorld.updateLod(this.camera);
      const cfg = this._renderCfg || this._qualityCfg || QUALITY[0];
      const v = this.player && this.player.visual;
      this.reflectionFrame = (this.reflectionFrame || 0) + 1;
      if (v && v.reflect && this.reflectionFrame % cfg.reflect === 0) v.reflect(this.renderer, this.scene);
      if (cfg.ai > 0) {
        if (this.reflectionFrame % cfg.ai === 0) {
          const cars = this.cars, n = cars.length, p = this.player;
          for (let k = 0; k < n; k++) {
            const idx = (this._aiReflectCursor + k) % n, c = cars[idx];
            if (c.isPlayer || !c.visual.reflect) continue;
            if (this._timeAttack) continue;
            const dx = c.x - p.x, dz = c.z - p.z;
            if (dx * dx + dz * dz >= 7225) continue;
            c.visual.reflect(this.renderer, this.scene);
            this._aiReflectCursor = (idx + 1) % n;
            break;
          }
        }
      }
      this.sceneOptimization.update(this.camera);
      this.renderer.shadowMap.autoUpdate = false;
      const sf = this._shadowFrame;
      this.renderer.shadowMap.needsUpdate = sf < 0 || sf % cfg.shadow === 0;
      this._shadowFrame = sf < 0 ? 1 : sf + 1;
      NR.screenFx(this, cfg);
    }

    startRace() {
      this.audio.unlock(); this.audio.click();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      this._releaseTouch();
      this._clearGhost();
      this._timeAttack = this.settings.playMode === 'time' && !this._open;
      this._ghostData = null;
      this._ghostEnabled = true;
      this._newGhostThisRun = false;
      this._ghostNewThisLap = false;
      this._runDriftRecord = false;
      this._runRecords = null;
      this._finishInfo = null;
      this._resultData = null;
      this.serviceRemaining = 0;
      this.totalLaps = this.settings.laps;
      this.resetGrid();
      this._applyTimeAttackMode();
      if (this._timeAttack) {
        const g = this.ghosts[this.settings.map];
        if (g && g.samples && g.samples.length >= 12) {
          this._ghostData = g;
          this._buildGhost(g);
        }
      }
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
      const raceCars = this._timeAttack ? [this.player] : this.cars;
      this.hud.buildLeaderboard(raceCars);
      this.hud.updateLeaderboard(raceCars.slice(), this.player, 0, this.totalLaps);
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
      this._updateTimeAttackHud();
      this._drawMinimapOnly();
    }

    toMenu() {
      const wasOpen = this._open;
      this._clearGhost();
      this._timeAttack = false;
      this._ghostData = null;
      this._finishInfo = null;
      this._resultData = null;
      this._newGhostThisRun = false;
      this._runDriftRecord = false;
      this.serviceRemaining = 0;
      this.hud.setTimeAttack(false);
      this.hud.resetDriftHud();
      this._resetDrift();
      this.state = 'MENU';
      this.menuTime = 0;
      this._needsRender = true;
      this._shadowFrame = -1;
      this.finishDelay = 0; this.resultsShown = false;
      this.hud.setCountdown(null);
      this.hud.hideMessage();
      this.hud.setWrongWay(false);
      this.hud.setNitro(false);
      this.audio.lastGear = 1;
      this.audio.update({ speed: 0, throttle: 0, slip: 0, boosting: false, active: false });
      if (wasOpen) this._restoreTrackWorld();
      else this.track.setStartLights('off');
      this.resetGrid();
      this._applyTimeAttackMode();
      this._applyMenuMode();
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
      this.hud.hideDrift();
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
      inp.handbrake = !!drift;
      inp.nitro = !!nitro;
      const gp = (this.gamepad && this.gamepad.connected) ? this.gamepad.state : null;
      if (gp) {
        if (gp.throttle > inp.throttle) inp.throttle = gp.throttle;
        if (gp.brake > inp.brake) inp.brake = gp.brake;
        if (gp.steer) inp.steer = U.clamp(inp.steer + gp.steer, -1, 1);
        if (gp.handbrake) inp.handbrake = true;
        if (gp.nitro) inp.nitro = true;
      }
      return inp;
    }

    /* ================= Araç fiziği ================= */
    _groundOf(car) { return car.y || 0; }

    _carGround(car) {
      if (this._open) {
        const w = this.openWorld;
        let h = w.heightAt(car.x, car.z);
        if (car.surf === 3) h = Math.max(h, w.waterY - 0.5);
        return h;
      }
      return this.track.heightAt(car.s);
    }

    // Dikey hareket: yerçekimi, tepe/rampa çıkışında havalanma, iniş ve süspansiyon tepkisi.
    _updateVertical(car, dt) {
      if (dt <= 0) return;
      const G = 12.0;
      const gH = this._carGround(car);
      if (car.airborne) {
        car.airTime = (car.airTime || 0) + dt;
        car.vy = (car.vy || 0) - G * dt;
        car.y += car.vy * dt;
        if (car.y <= gH) {
          const vImpact = car.vy < 0 ? -car.vy : car.vy * 0.5;
          car.y = gH; car.vy = 0; car.airborne = false;
          const airTime = car.airTime || 0;
          car.airTime = 0;
          this._onCarLand(car, vImpact, airTime, dt);
        }
        return;
      }
      const prevY = car.y || 0, vyPrev = car.vy || 0;
      const ballistic = prevY + vyPrev * dt - 0.5 * G * dt * dt;
      if (gH < ballistic - 0.006) {
        car.airborne = true;
        car.airTime = dt;
        car.vy = vyPrev - G * dt;
        car.y = ballistic;
      } else {
        car.y = gH;
        car.vy = U.clamp((gH - prevY) / dt, -40, 40);
        car.airTime = 0;
      }
    }

    _onCarLand(car, vImpact, airTime, dt) {
      const s = car.suspension || (car.suspension = { heave: 0, velocity: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0 });
      if (vImpact > 0.7) {
        s.velocity -= Math.min(2.6, vImpact * 0.16);
        const scrub = Math.min(0.24, vImpact * 0.013);
        car.vx *= 1 - scrub; car.vz *= 1 - scrub;
      }
      const surf = this._open ? car.surf : 0;
      if (vImpact > 1.8 && surf !== 3) {
        const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
        const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
        const n = Math.min(10, Math.max(2, Math.round(vImpact * 0.85)));
        const strength = Math.min(1.2, vImpact * 0.075);
        for (let i = 0; i < n; i++) {
          const side = (i & 1 ? 0.86 : -0.86), front = (i & 2) ? 1.4 : -1.4;
          this.effects.tireSmoke(car.x + fx * front + rx * side, car.z + fz * front + rz * side, car.vx, car.vz, strength, false, car.y);
        }
      }
      if (car.isPlayer) {
        if (vImpact > 1.1) {
          this.shake = Math.max(this.shake || 0, Math.min(0.62, vImpact * 0.05));
          this._rumble(Math.min(0.75, vImpact * 0.06), Math.min(0.42, vImpact * 0.035), 130);
          this.audio.bump();
        }
        if (vImpact > 7.5 && airTime > 0.25) {
          this.audio.crash(vImpact);
          car.damage = Math.min(1, car.damage + Math.min(0.28, (vImpact - 4.6) * 0.016));
          if (vImpact > 7 && this._breakDrift) this._breakDrift();
        }
      }
    }

    _stepCar(car, inp, dt) {
      NR.VehiclePhysics.step(this, car, inp, dt);
    }

    _constrainCar(car, dt) {
      if (this._open) return this._constrainOpen(car, dt);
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

    // Açık dünya: yol kenarı yoktur; bina, ağaç, direk ve harita sınırı çarpışmaları uygulanır.
    _constrainOpen(car, dt) {
      const w = this.openWorld;
      car.wallContact = null;
      const impact = w.collide(car);
      car.surf = w.surfaceAt(car.x, car.z);
      return impact;
    }

    _updateNitro(car, inp, dt) {
      const want = !car.airborne && car.fuel > 0 && car.damage < 0.95 && inp.nitro && inp.throttle > 0 && car.nitro > 0.02 && car.vf > 1.5;
      if (want && !car._wasBoosting && car.isPlayer) {
        this.audio.boostStart();
        this._rumble(0.16, 0.34, 130);
      }
      car.boost = want;
      if (want) {
        car.nitro = Math.max(0, car.nitro - P.nitroDrain * dt);
        car.nitroAcc += dt;
        while (car.nitroAcc > 0.028) {
          car.nitroAcc -= 0.028;
          const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
          const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
          const side = Math.random() > 0.5 ? 0.43 : -0.43;
          this.effects.nitroTrail(car.x + fx * 2.4 + rx * side, this._groundOf(car) + 0.45, car.z + fz * 2.4 + rz * side, car.vx, car.vz);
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
      const aLat = ai.aLat * (this.environment ? this.environment.grip : 1) * (tr.cfg.theme === 'terrain' ? 0.64 : tr.cfg.theme === 'city' ? 0.78 : 1);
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
        if (this._timeAttack && !other.isPlayer) continue;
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
      car.y = tr.heightAt(car.s); car.vy = 0; car.airborne = false; car.airTime = 0;
      car._visPitch = null; car._visRoll = null;
      if (car.ai) { car.ai.recoveries++; car.ai.lastSteer = 0; }
    }

    resetPlayerToTrack() {
      if (this.state !== 'RACING') return;
      this._breakDrift();
      if (this._open) {
        const p = this.player;
        this.openWorld.respawn(p);
        p.boost = false;
        this.camYaw = p.yaw;
        this._snapCamera();
        this.hud.showCamPill('Yola döndün');
        this.audio.click();
        return;
      }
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
          if (Math.abs((A.y || 0) - (B.y || 0)) > 1.5) continue;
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
            const ia = 1 / A.mass, ib = 1 / B.mass;
            const jimp = -(1 + 0.2) * vn / (ia + ib);
            A.vx -= nx * jimp * ia; A.vz -= nz * jimp * ia;
            B.vx += nx * jimp * ib; B.vz += nz * jimp * ib;
            const impact = -vn;
            const cx = (A.x + B.x) * 0.5, cz = (A.z + B.z) * 0.5;
            NR.VehiclePhysics.impact(this, A, impact, cx, cz, -nx, -nz);
            NR.VehiclePhysics.impact(this, B, impact, cx, cz, nx, nz);
            const playerInvolved = A.isPlayer || B.isPlayer;
            const pl = A.isPlayer ? A : (B.isPlayer ? B : null);
            if (impact > 1.3) {
              this.effects.sparks((A.x + B.x) * 0.5, this._groundOf(A) + 0.7, (A.z + B.z) * 0.5, nx, nz, Math.min(14, 4 + Math.round(impact)), impact, [1.0, 0.68, 0.3]);
              if (playerInvolved && impact > 2.4) this._breakDrift();
              if (playerInvolved && pl && pl.hitSoundCooldown <= 0) {
                this.audio.bump();
                pl.hitSoundCooldown = 0.3;
                this.shake = Math.max(this.shake, Math.min(0.42, impact * 0.03));
                this._rumble(Math.min(0.6, impact * 0.05), Math.min(0.3, impact * 0.025), 140);
              }
            }
          }
        }
      }
    }

    /* ================= Görsel güncelleme ================= */
    _applyVisual(car, dt, snap) {
      const v = car.visual, g = v.group;
      let roadY = car.y || 0, slopeX = 0, slopeZ = 0;
      if (this._open) {
        const w = this.openWorld;
        const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
        const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
        const hF = w.heightAt(car.x + fx * 1.5, car.z + fz * 1.5);
        const hB = w.heightAt(car.x - fx * 1.5, car.z - fz * 1.5);
        const hR = w.heightAt(car.x + rx * 0.9, car.z + rz * 0.9);
        const hL = w.heightAt(car.x - rx * 0.9, car.z - rz * 0.9);
        slopeX = Math.atan((hF - hB) / 3);
        slopeZ = Math.atan((hR - hL) / 1.8);
      } else {
        slopeX = Math.atan(this.track.gradeAt(car.s) * Math.cos(U.wrapAngle(car.yaw - this.track.yaw[car.idx])));
      }
      // Havadayken gövde yörüngeye göre yükselir/alçalır; yerde zemin eğimini izler.
      if (snap) {
        car._visPitch = slopeX; car._visRoll = slopeZ;
      } else if (car.airborne) {
        const tp = U.clamp(Math.atan2(car.vy || 0, Math.max(8, Math.abs(car.vf || car.speed || 0))), -0.62, 0.62);
        const tr = U.clamp(-(car.yawVelocity || 0) * 0.12, -0.28, 0.28);
        car._visPitch = U.damp(car._visPitch == null ? tp : car._visPitch, tp, 4.5, dt);
        car._visRoll = U.damp(car._visRoll == null ? tr : car._visRoll, tr, 3.2, dt);
      } else {
        car._visPitch = U.damp(car._visPitch == null ? slopeX : car._visPitch, slopeX, 16, dt);
        car._visRoll = U.damp(car._visRoll == null ? slopeZ : car._visRoll, slopeZ, 16, dt);
      }
      g.position.set(car.x, roadY, car.z);
      g.rotation.order = 'YXZ';
      g.rotation.x = car._visPitch;
      g.rotation.z = car._visRoll;
      g.rotation.y = car.yaw;
      // Tekerlekler
      car.wheelSpin -= (car.vf * dt) / (v.wheelRadius || P.wheelRadius);
      const steerVis = car.isPlayer && Number.isFinite(car.steerAngle) ? -car.steerAngle : -car.steer * P.steerVisual;
      for (const w of v.wheels) {
        w.spinner.rotation.x = car.wheelSpin;
        if (w.front) w.pivot.rotation.y = steerVis * 0.85;
      }
      NR.VehiclePhysics.suspend(car, roadY, this.visualTime, dt, snap, car.airborne ? 0 : (this._open && car.surf !== 0 ? 0.045 : 0.008));
      // Stop lambaları
      const brakeOn = car.braking || (car.handbrake && car.speed > 3);
      const tailHex = brakeOn ? 0xff4658 : (car.boost ? 0xff7433 : 0xc4202e);
      if (car._tailState !== tailHex) { car._tailState = tailHex; v.tailMat.color.setHex(tailHex); }
      if (v.updateLights) v.updateLights(brakeOn, !!car.boost, car);
      // Nitro alevleri (shader destekli gelişmiş plazma alevleri veya klasik koniler)
      const boosting = !!car.boost && car.throttle > 0;
      for (const fg of v.flames) {
        fg.visible = boosting;
        if (boosting) {
          if (v.nitroEnhanced) {
            const flick = 0.88 + Math.random() * 0.42;
            const w = 0.92 + Math.random() * 0.22;
            fg.children[0].scale.set(w, flick, w);
            if (fg.children[1]) fg.children[1].scale.set(w * 0.92, flick * 0.95, w * 0.92);
            if (fg.children[2]) { const gs = 0.62 + Math.random() * 0.26; fg.children[2].scale.set(gs, gs, 1); }
          } else {
            const flick = 0.8 + Math.random() * 0.65;
            const w = 0.9 + Math.random() * 0.28;
            fg.children[0].scale.set(w, flick, w);
            fg.children[1].scale.set(w * 0.5, flick * 0.72, w * 0.5);
          }
        }
      }
    }

    _emitEffects(dt) {
      for (const car of this.cars) {
        if (this._timeAttack && !car.isPlayer) continue;
        this._emitCarEffects(car, dt);
      }
    }

    _emitCarEffects(car, dt) {
      const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
      const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
      const gY = this._groundOf(car);
      // Lastik dumanı
      const sliding = !car.airborne && car.speed > 7 && (car.slip > 2.3 || (car.handbrake && car.speed > 6));
      if (sliding) {
        const strength = U.clamp((car.slip - 1.8) / 7 + (car.handbrake ? 0.4 : 0), 0, 1.4);
        car.smokeAcc += dt * (7 + strength * 22);
        while (car.smokeAcc >= 1) {
          car.smokeAcc -= 1;
          const side = Math.random() > 0.5 ? 0.86 : -0.86;
          const x = car.x - fx * 1.42 + rx * side;
          const z = car.z - fz * 1.42 + rz * side;
          this.effects.tireSmoke(x, z, car.vx, car.vz, strength, !car.isPlayer, gY);
        }
      } else {
        car.smokeAcc = 0;
      }
      // Vites yükseltme backfire patlaması
      if (car.isPlayer && car._prevGear !== undefined && car.gear > car._prevGear && car.throttle > 0.35 && car.speed > 10) {
        if (NR.nitroFx && NR.nitroFx.triggerBackfire) NR.nitroFx.triggerBackfire(car.visual);
      }
      car._prevGear = car.gear;

      // Yağmurda ıslak asfalttan su sisi sıçraması (spray)
      const wet = this.environment ? (this.environment.wetness || 0) : 0;
      if (!car.airborne && wet > 0.25 && car.speed > 10 && (!this._open || car.surf === 0)) {
        car._sprayAcc = (car._sprayAcc || 0) + dt * (5 + wet * 16) * Math.min(1.4, car.speed / 35);
        while (car._sprayAcc >= 1) {
          car._sprayAcc -= 1;
          const side = Math.random() > 0.5 ? 0.85 : -0.85;
          this.effects.tireSmoke(car.x - fx * 1.65 + rx * side, car.z - fz * 1.65 + rz * side, car.vx * 0.6, car.vz * 0.6, 0.35 * wet, false, gY + 0.08);
        }
      }

      // Görsel hasar: kaputtan duman, kıvılcım ve %78+ hasarda tek far sönmesi
      if (car.isPlayer) {
        const dmg = car.damage || 0;
        if (dmg >= 0.45) {
          car._dmgAcc = (car._dmgAcc || 0) + dt * (dmg >= 0.78 ? 16 : 6);
          while (car._dmgAcc >= 1) {
            car._dmgAcc -= 1;
            const hx = car.x + fx * 1.45 + (Math.random() - 0.5) * 0.4;
            const hz = car.z + fz * 1.45 + (Math.random() - 0.5) * 0.4;
            this.effects.tireSmoke(hx, hz, car.vx * 0.25, car.vz * 0.25, dmg >= 0.78 ? 0.85 : 0.42, dmg >= 0.78, gY + 0.78);
            if (dmg >= 0.78 && Math.random() < 0.25) {
              this.effects.sparks(hx, gY + 0.8, hz, -fx, -fz, 1, 3, [1.0, 0.58, 0.2]);
            }
          }
        }
        if (dmg >= 0.78 && car.visual && car.visual.headLightR) {
          car.visual.headLightR.intensity = (Math.random() < 0.22 ? 60 : 0);
        }
      }

      // Duvar sürtünmesi kıvılcımları
      if (car.wallContact && car.speed > 6) {
        if (Math.random() < Math.min(1, dt * 38)) {
          const wc = car.wallContact;
          this.effects.sparks(wc.x, gY + 0.6, wc.z, wc.nx, wc.nz, 2, 4, [1.0, 0.62, 0.22]);
        }
      }
    }

    _onWallHit(car, impact) {
      if (impact > 1.6 && car.wallContact) {
        const wc = car.wallContact;
        NR.VehiclePhysics.impact(this, car, impact, wc.x, wc.z, wc.nx, wc.nz);
        this.effects.sparks(wc.x, this._groundOf(car) + 0.6, wc.z, wc.nx, wc.nz, Math.min(16, 4 + Math.round(impact)), impact, [1.0, 0.62, 0.22]);
        if (car.isPlayer && car.hitSoundCooldown <= 0 && impact > 2.4) {
          this.audio.crash(impact);
          car.hitSoundCooldown = 0.28;
          this.shake = Math.max(this.shake, Math.min(0.55, impact * 0.035));
          this._rumble(Math.min(0.75, impact * 0.05), Math.min(0.4, impact * 0.025), 150);
          if (impact > 3.2) this._breakDrift();
        }
      }
    }

    /* ================= Araç güncelleme döngüsü ================= */
    _updateCars(dt, racing) {
      const inpP = racing ? this._getPlayerInput() : this._inpIdle;

      if (racing) this._updateNitro(this.player, inpP, dt);
      else { this.player.boost = false; this.player._wasBoosting = false; }

      const list = this._timeAttack ? [this.player] : this.cars;
      for (const car of list) {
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
        this._updateVertical(car, dt);
        if (impact > 0) this._onWallHit(car, impact);
        car.braking = (inp.brake > 0.1 && car.vf > 0.3) || (inp.handbrake && Math.abs(car.vf) > 0.8);
        car.throttle = inp.throttle || 0;
        // Yapay zekâ takılırsa yola döndür
        if (car.ai && racing && (!this._timeAttack || car.isPlayer)) {
          if (!car.airborne && car.speed < 1.2 && this.raceTime > 2.5) car.ai.stuck += dt;
          else car.ai.stuck = Math.max(0, car.ai.stuck - dt * 2);
          if (car.ai.stuck > 1.5) {
            car.ai.stuck = 0;
            this._resetCarToTrack(car);
            if (this._timeAttack) this._breakDrift();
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
      if (!this._timeAttack) this._handleCarCollisions();
      this._emitEffects(dt);
      const p = this.player;
      this.audio.update({
        speed: p.vf, throttle: p.throttle, slip: p.slip,
        boosting: !!p.boost, active: true, rpm: p.rpm, gear: p.gear, surface: p.surf || 0, fuel: p.fuel
      });
    }

    /* ================= Tur / sıralama / bitiş ================= */
    _updateProgress(racing) {
      if (!racing) return;
      const L = this.track.L, D = this.raceDistance, total = this.totalLaps;
      const list = this._timeAttack ? [this.player] : this.cars;
      for (const car of list) {
        while (car.completedLaps < total && car.q >= (car.completedLaps + 1) * L) {
          const lapTime = this.raceTime - car.lapStart;
          car.lapTimes.push(lapTime);
          const isBest = car.bestLap == null || lapTime < car.bestLap;
          if (isBest) car.bestLap = lapTime;
          car.lastLap = lapTime;
          car.lapStart = this.raceTime;
          car.completedLaps++;
          if (car.isPlayer) {
            const ghostNew = this._timeAttack ? this._onTimeAttackLap(lapTime) : false;
            if (car.completedLaps < total) {
              if (ghostNew) {
                this.hud.showMessage(car.completedLaps === total - 1 ? 'SON TUR! YENİ HAYALET' : 'YENİ HAYALET!', U.formatTime(lapTime) + ' — hayaletin yenilendi', 2000);
                this.audio.bestLap();
                if (car.completedLaps === total - 1) this.audio.finalLap();
              } else if (car.completedLaps === total - 1) {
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
      if (this._timeAttack && this.player) { arr.push(this.player); return arr; }
      for (let i = 0; i < this.cars.length; i++) arr.push(this.cars[i]);
      arr.sort(_cmpStandings);
      return arr;
    }

    _finishRace() {
      if (this.state !== 'RACING') return;
      const p = this.player;
      this._bankDrift();
      const timeAtk = this._timeAttack;
      const standings = this.getStandings();
      const pos = timeAtk ? 1 : standings.indexOf(p) + 1;
      this.finishPosition = pos;
      this.state = 'FINISHED';
      this.finishDelay = 1.35;
      this.finishCamTime = 0;
      this.resultsShown = false;
      this.player.boost = false;
      this.player._wasBoosting = false;
      this.hud.setCountdown(null);
      this.hud.setWrongWay(false);
      const newRecords = { lap: false, race: false, ghost: timeAtk ? !!this._newGhostThisRun : false, drift: !!this._runDriftRecord };
      if (timeAtk) {
        const rec = this.records.time || (this.records.time = { bestLap: null, bestRace: null, runs: 0 });
        const prevLap = rec.bestLap, prevRace = rec.bestRace;
        rec.runs += 1;
        if (p.bestLap != null && (rec.bestLap == null || p.bestLap < rec.bestLap)) { rec.bestLap = p.bestLap; newRecords.lap = true; }
        if (rec.bestRace == null || p.finishTime < rec.bestRace) { rec.bestRace = p.finishTime; newRecords.race = true; }
        const newRecord = newRecords.lap || newRecords.race;
        this._finishInfo = { timeAtk: true, newRecords: newRecords, newRecord: newRecord, prevLap: prevLap, prevRace: prevRace };
        this.hud.showMessage(newRecord ? 'YENİ REKOR!' : 'KOŞU TAMAM', U.formatTime(p.finishTime) + (newRecord ? ' — pist rekoru sende!' : ' • En iyi: ' + U.formatTime(rec.bestRace)), 2000);
        this.audio.fanfare(newRecord);
        this.effects.confettiBurst(p.x, this.track.heightAt(p.s) + 0.3, p.z);
        this.shake = Math.max(this.shake, newRecord ? 0.2 : 0.12);
      } else {
        this.hud.showMessage(pos === 1 ? 'ŞAMPİYON!' : 'FİNİŞ!', pos + '. sırada bitirdin • ' + U.formatTime(p.finishTime), 1800);
        this.audio.fanfare(pos === 1);
        this.effects.confettiBurst(p.x, this.track.heightAt(p.s) + 0.3, p.z);
        this.shake = Math.max(this.shake, 0.15);
        const key = this.settings.difficulty;
        const rec = this.records[key] || (this.records[key] = { bestLap: null, bestRace: null, wins: 0, races: 0 });
        const prevLap = rec.bestLap, prevRace = rec.bestRace;
        rec.races += 1;
        if (pos === 1) rec.wins += 1;
        if (NR.Garage) {
          const prize = pos === 1 ? 500 : pos === 2 ? 350 : pos === 3 ? 250 : 120;
          NR.Garage.addCredits(prize, pos === 1 ? 'Yarış Galibiyeti' : pos + '. Sıra Ödülü');
        }
        if (p.bestLap != null && (rec.bestLap == null || p.bestLap < rec.bestLap)) { rec.bestLap = p.bestLap; newRecords.lap = true; }
        if (rec.bestRace == null || p.finishTime < rec.bestRace) { rec.bestRace = p.finishTime; newRecords.race = true; }
        this._finishInfo = { timeAtk: false, newRecords: newRecords, newRecord: newRecords.lap || newRecords.race, prevLap: prevLap, prevRace: prevRace };
      }
      this._save();
    }

    _showResults() {
      const timeAtk = !!this._timeAttack;
      const info = this._finishInfo || { newRecords: {} };
      const nr = info.newRecords || {};
      const p = this.player;
      const standings = this.getStandings();
      const D = this.raceDistance;
      const winnerTime = standings[0] && standings[0].finishTime != null ? standings[0].finishTime : this.raceTime;
      let fastest = null;
      const fastestCars = timeAtk ? [p] : this.cars;
      for (const c of fastestCars) {
        if (c.bestLap != null && (!fastest || c.bestLap < fastest.time)) fastest = { name: c.name, time: c.bestLap };
      }
      const rows = timeAtk ? [] : standings.map((c, i) => {
        let timeText;
        if (c.finished && c.finishTime != null) timeText = U.formatTime(c.finishTime);
        else {
          const remaining = Math.max(0, D - c.q);
          const projected = this.raceTime + remaining / Math.max(16, c.speed || 26);
          timeText = '+' + Math.max(0.1, projected - winnerTime).toFixed(1) + ' sn';
        }
        return { pos: i + 1, name: c.name, colorCss: c.colorCss, isPlayer: c.isPlayer, timeText: timeText };
      });
      const pos = timeAtk ? 1 : standings.indexOf(p) + 1;
      const lapTimes = p.lapTimes.slice();
      let bestLapIndex = -1, bestVal = Infinity;
      for (let i = 0; i < lapTimes.length; i++) {
        if (lapTimes[i] < bestVal) { bestVal = lapTimes[i]; bestLapIndex = i; }
      }
      const badges = [];
      if (nr.race) badges.push(timeAtk ? 'YENİ KOŞU REKORU' : 'YENİ YARIŞ REKORU');
      if (nr.lap) badges.push('YENİ TUR REKORU');
      if (nr.ghost) badges.push('YENİ HAYALET');
      if (nr.drift) badges.push('YENİ DRİFT REKORU');
      const data = {
        timeAttack: timeAtk,
        newRecord: !!(nr.race || nr.lap || nr.ghost || nr.drift),
        newRecords: { lap: !!nr.lap, race: !!nr.race },
        badges: badges,
        lapTimes: lapTimes,
        bestLapIndex: bestLapIndex,
        position: pos,
        total: timeAtk ? 1 : this.cars.length,
        rows: rows,
        playerTime: p.finishTime,
        playerBest: p.bestLap,
        fastest: fastest
      };
      if (timeAtk) {
        const rec = this.records.time || { bestRace: p.finishTime, bestLap: p.bestLap };
        data.trackBest = rec.bestRace != null ? rec.bestRace : p.finishTime;
        const parts = [];
        if (data.newRecord) parts.push('Yeni rekor: ' + U.formatTime(data.trackBest));
        else parts.push('Pist rekoru: ' + U.formatTime(data.trackBest));
        if (nr.ghost) parts.push('hayalet güncellendi');
        else if (nr.lap) parts.push('en hızlı turun: ' + U.formatTime(p.bestLap));
        else parts.push('hayaletle tekrar dene');
        data.sub = parts.join(' • ');
      }
      this._resultData = data;
      this.hud.showResults(data);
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
        this._newGhostThisLap = false;
        this._lapRec = []; this._lapSampleAcc = 0;
        this._ghostCursor = 0; this._ghostLapToken = 0; this._ghostLastLapT = -1;
        if (this._timeAttack && !this._open) {
          const p = this.player;
          this._pushGhostSample(0, p.q, false);
        }
        this.hud.setCountdown('GO!', true);
        this.track.setStartLights('green');
        this.audio.beepGo();
        // Hızlı Kalkış (Launch Control): geri sayımda gaz veren oyuncu ekstra çıkış ivmesi kazanır!
        const pInp = this._getPlayerInput();
        const pl = this.player;
        if (pl && pInp.throttle > 0.5 && !pInp.brake) {
          const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw);
          pl.vx += fx * 9.5; pl.vz += fz * 9.5;
          pl.nitro = Math.min(1, pl.nitro + 0.14);
          if (this.audio && this.audio.launchBoost) this.audio.launchBoost();
          if (this.effects) {
            this.effects.tireSmoke(pl.x - fx * 1.4, pl.z - fz * 1.4, 0, 0, 0.9, false, this._groundOf(pl));
            this.effects.sparks(pl.x - fx * 2.0, this._groundOf(pl) + 0.4, pl.z - fz * 2.0, -fx, -fz, 8, 5, [1.0, 0.72, 0.25]);
          }
          if (NR.Garage) NR.Garage.addCredits(50, 'Mükemmel Kalkış');
          else this.hud.showMessage('MÜKEMMEL KALKIŞ!', '+50 CR', 1500);
        }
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
        const air = Math.max(0, (p.y || 0) - this._carGround(p));
        if (this._open) {
          const w = this.openWorld;
          this.camPos.set(p.x + fx * 0.95, (p.y || 0) + 1.05, p.z + fz * 0.95);
          this.camLook.set(p.x + fx * 24, w.heightAt(p.x + fx * 24, p.z + fz * 24) + 0.95 + air * 0.6, p.z + fz * 24);
        } else {
          this.camPos.set(p.x + fx * 0.95, (p.y || 0) + 1.05, p.z + fz * 0.95);
          this.camLook.set(p.x + fx * 24, this.track.heightAt(p.s + 24) + 0.95 + air * 0.6, p.z + fz * 24);
        }
        this.camFov = mode.fov * (this._fovScale || 1);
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
      const w = this._open ? this.openWorld : null;
      const air = Math.max(0, (p.y || 0) - this._carGround(p));
      if (mode.bumper) {
        const lx = p.x + fx * 24, lz = p.z + fz * 24;
        this._desiredPos.set(p.x + fx * 0.95, (p.y || 0) + 1.03, p.z + fz * 0.95);
        this._desiredLook.set(lx, (w ? w.heightAt(lx, lz) : this.track.heightAt(p.s + 24)) + 0.95 + air * 0.6, lz);
        this._desiredFov = mode.fov * (this._fovScale || 1) + speedK * 10 + (p.boost ? 5 : 0);
      } else {
        const dist = mode.dist + speedK * 0.65 - (p.boost ? 0.3 : 0);
        const h = mode.height + speedK * 0.15;
        const side = p.isPlayer ? U.clamp(-(p.lateralAcceleration || 0) * 0.023, -0.38, 0.38) : -p.steer * 0.42 * (0.4 + speedK);
        const bx = p.x - fx * dist + rx * side, bz = p.z - fz * dist + rz * side;
        const lx = p.x + fx * mode.lookAhead, lz = p.z + fz * mode.lookAhead;
        if (w) {
          this._desiredPos.set(bx, w.heightAt(bx, bz) + h + air * 0.9, bz);
          this._desiredLook.set(lx, 0.5 * ((p.y || 0) + w.heightAt(lx, lz)) + mode.lookHeight, lz);
        } else {
          this._desiredPos.set(bx, this.track.heightAt(p.s - dist) + h + air * 0.9, bz);
          this._desiredLook.set(lx, 0.5 * ((p.y || 0) + this.track.heightAt(p.s + mode.lookAhead)) + mode.lookHeight, lz);
        }
        this._desiredFov = mode.fov * (this._fovScale || 1) + speedK * 8 + (p.boost ? 4 : 0);
      }
    }

    _updateChaseCamera(dt) {
      const p = this.player;
      const velocityYaw = Math.atan2(-p.vx * Math.sign(p.vf || 1), -p.vz * Math.sign(p.vf || 1));
      const slipFollow = U.clamp((Math.abs(p.vf) - 3) / 10, 0, 1) * 0.28;
      const heading = p.yaw + U.wrapAngle(velocityYaw - p.yaw) * slipFollow;
      this.camYaw += U.wrapAngle(heading - this.camYaw) * (1 - Math.exp(-16 * dt));
      this._computeChaseDesired();
      const bumper = CFG.cameraModes[this.cameraModeIndex].bumper;
      this.camPos.lerp(this._desiredPos, 1 - Math.exp(-(bumper ? 24 : 10) * dt));
      this.camLook.lerp(this._desiredLook, 1 - Math.exp(-15 * dt));
      this.camFov += (this._desiredFov - this.camFov) * (1 - Math.exp(-4.5 * dt));
      this.camera.position.copy(this.camPos);
      if (p.boost) {
        this.camera.position.y += Math.sin(this.visualTime * 55) * 0.016;
        this.camera.position.x += Math.cos(this.visualTime * 47) * 0.012;
      }
      if (this.shake > 0.001) {
        const s = (this.settings.gfx && this.settings.gfx.shake === false) ? 0 : this.shake;
        if (s > 0) {
          this.camera.position.x += (Math.random() - 0.5) * s;
          this.camera.position.y += (Math.random() - 0.5) * s * 0.6;
          this.camera.position.z += (Math.random() - 0.5) * s;
        }
        this.shake *= Math.exp(-6.5 * dt);
      }
      this.camera.lookAt(this.camLook);
      const rollTarget = U.clamp((p.lateralAcceleration || 0) * 0.0022, -0.022, 0.022);
      this.driveCamRoll = U.damp(this.driveCamRoll || 0, bumper ? 0 : rollTarget, 6, dt);
      this.camera.rotateZ(this.driveCamRoll);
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
        const s = (this.settings.gfx && this.settings.gfx.shake === false) ? 0 : this.shake;
        if (s > 0) {
          this.camera.position.x += (Math.random() - 0.5) * s;
          this.camera.position.y += (Math.random() - 0.5) * s * 0.6;
          this.camera.position.z += (Math.random() - 0.5) * s;
        }
        this.shake *= Math.exp(-5 * dt);
      }
      this.camera.lookAt(this.camLook);
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    /* ================= HUD ================= */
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
        speedKmh: kmh, gear: p.vf < -0.3 ? 'R' : p.gear, rpm: p.rpm, fuel: p.fuel, damage: p.damage, tireWear: p.tireWear, boosting: !!p.boost, nitro: p.nitro
      });
      if (!this._timeAttack) this.hud.updateLeaderboard(standings, p, this.raceTime, total);
      this._updateTimeAttackHud();
      // Telefon modunda küçük harita her ikinci karede çizilir (CPU tasarrufu).
      if (this._profile !== 'mobile' || ((this._hudTick = (this._hudTick || 0) + 1) & 1) === 0) this.hud.drawMinimap(this._timeAttack ? [p] : this.cars, p);
    }

    _drawMinimapOnly() {
      this.hud.drawMinimap(this._timeAttack ? [this.player] : this.cars, this.player);
    }

    /* ================= Açık dünya güncellemesi ================= */
    _updateOpen(dt) {
      const w = this.openWorld, p = this.player;
      this._tickTimers(dt);
      if (this.state === 'RACING') this.raceTime += dt;
      const inp = this._getPlayerInput();
      if (p.hitSoundCooldown > 0) p.hitSoundCooldown -= dt;
      p.surf = w.surfaceAt(p.x, p.z);
      this._updateNitro(p, inp, dt);
      this._stepCar(p, inp, dt);
      const impact = this._constrainOpen(p, dt);
      this._updateVertical(p, dt);
      if (impact > 0) this._onWallHit(p, impact);
      this._emitCarEffects(p, dt);
      w.updateTraffic(dt, this);
      this._applyVisual(p, dt, false);
      this._updateChaseCamera(dt);
      w.updateSun(p.x, p.z);
      w.update(dt, this.camera, this);
      this.effects.update(dt, this.camera, this.renderer);
      w.updateGameplay(dt, this);
      this._updateDrift(dt);
      const echo = (this._open && w.currentRegion === 'city') ? 0.65 : (this.track && this.track.cfg.theme === 'city' ? 0.55 : 0);
      this.audio.update({ speed: p.vf, throttle: p.throttle, slip: p.slip, boosting: !!p.boost, active: true, rpm: p.rpm, gear: p.gear, surface: p.surf || 0, fuel: p.fuel, echo: echo });
      this._updateOpenHud();
    }

    _updateOpenHud() {
      const p = this.player, w = this.openWorld;
      const kmh = Math.abs(p.vf) * 3.6;
      this.hud.updateTelemetry({ speedKmh: kmh, gear: p.vf < -0.3 ? 'R' : p.gear, rpm: p.rpm, fuel: p.fuel, damage: p.damage, tireWear: p.tireWear, boosting: !!p.boost, nitro: p.nitro });
      this.hud.updateOpenInfo(w.getInfo());
      if (this._profile !== 'mobile' || ((this._hudTick = (this._hudTick || 0) + 1) & 1) === 0) this.hud.drawMinimap(w.trafficDots(), p);
    }

    /* ================= Ana güncelleme ================= */
    update(dt) {
      this.visualTime += dt;
      if (this.environment) this.environment.update(this.state === 'PAUSED' ? 0 : dt);
      if (this.serviceRemaining > 0) {
        if (this.player.speed > 0.5 || this.state !== 'RACING') this.serviceRemaining = 0;
        else {
          this.serviceRemaining -= dt;
          if (this.serviceRemaining <= 0) {
            NR.VehiclePhysics.reset(this.player);
            this.hud.showCamPill('Servis tamamlandı: yakıt ve araç yenilendi');
          }
        }
      }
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
        if (this._open && this.openWorld) this.openWorld.update(0, this.camera, this);
        else this.track.update(0, this.camera);
        this.effects.update(0, this.camera, this.renderer);
        return;
      }
      if (state === 'COUNTDOWN') {
        const inp = this._getPlayerInput();
        this.audio.update({ speed: 0, throttle: inp.throttle, slip: 0, boosting: false, active: true });
        this._tickCountdown(dt);
        this._tickTimers(dt);
        const visCars = this._timeAttack ? [this.player] : this.cars;
        for (const car of visCars) this._applyVisual(car, dt, false);
        this._updateChaseCamera(dt);
        this.track.updateSun(this.player.x, this.player.z);
        this.track.update(dt, this.camera);
        this.effects.update(dt, this.camera, this.renderer);
        this._updateHud();
        return;
      }

      if (state === 'RACING' || state === 'FINISHED') {
        if (this._open) { this._updateOpen(dt); return; }
        this._tickTimers(dt);
        const racing = this.state === 'RACING';
        if (racing) this.raceTime += dt;
        this._updateCars(dt, racing);
        if (racing) {
          this._updateDrift(dt);
          this._updateProgress(true);
          if (this._timeAttack) this._sampleGhost(dt);
        }
        const visCars = this._timeAttack ? [this.player] : this.cars;
        for (const car of visCars) this._applyVisual(car, dt, false);
        if (this._timeAttack) this._updateGhost(dt);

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





