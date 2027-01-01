/* NİTRO ROTASI — HUD: hız göstergesi, mini harita, sıralama, mesajlar, ekranlar */
(function () {
  'use strict';
  const U = NR.U;

  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r);
    c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h);
    c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r);
    c.arcTo(x, y, x + r, y, r);
    c.closePath();
  }

  class HUD {
    constructor() {
      const $ = function (id) { return document.getElementById(id); };
      this.el = {
        hud: $('hud'),
        posNum: $('pos-num'),
        lapNum: $('lap-num'), lapTotal: $('lap-total'),
        raceTime: $('race-time'), curLapTime: $('cur-lap-time'), bestLap: $('best-lap'),
        leaderboard: $('leaderboard'),
        minimap: $('minimap'), speedo: $('speedo'),
        nitro: $('nitro'), nitroFill: $('nitro-fill'),
        countdown: $('countdown'),
        centerMsg: $('center-msg'), msgTitle: $('msg-title'), msgSub: $('msg-sub'),
        wrongWay: $('wrong-way'),
        camPill: $('cam-pill'), camName: $('cam-name'),
        btnMute: $('btn-mute'), btnPause: $('btn-pause'),
        screens: {
          menu: $('screen-menu'), pause: $('screen-pause'), results: $('screen-results')
        },
        menuRecords: $('menu-records'),
        resultsTitle: $('results-title'), resultsSub: $('results-sub'),
        resPos: $('res-pos'), resTime: $('res-time'), resBest: $('res-best'), resFastest: $('res-fastest'),
        resultsList: $('results-list'),
        loading: $('loading'), loadingStatus: $('loading-status'),
        mapLabel: document.querySelector('.map-label'),
        ohStars: $('oh-stars'), ohStarsTotal: $('oh-stars-total'),
        ohEvK: $('oh-ev-k'), ohEvV: $('oh-ev-v'),
        taGhost: $('ta-ghost'), taDelta: $('ta-delta'), taSub: $('ta-sub'),
        driftHud: $('drift-hud'), driftScore: $('drift-score'), driftMult: $('drift-mult'),
        driftBar: $('drift-bar-fill'), driftBank: $('drift-bank'),
        resBadges: $('res-badges'), resLaps: $('res-laps'), resKicker: $('res-kicker'),
        resKTime: $('res-k-time'), resKBest: $('res-k-best'), resKFastest: $('res-k-fastest'),
        resultsPanel: $('screen-results')
      };
      this.speedoCtx = this.el.speedo.getContext('2d');
      this.mapCtx = this.el.minimap.getContext('2d');
      this.mapBg = document.createElement('canvas');
      this.speedoBg = document.createElement('canvas');
      this.speedoFg = document.createElement('canvas');
      this._speedoBuiltKey = '';
      this._lastSpeedo = { kmh: NaN, gear: -1, boosting: null, rpm: -1 };
      this.minimapMode = 'full'; // 'full' | 'zoom'
      this.el.minimap.style.cursor = 'pointer';
      this.el.minimap.title = 'Harita görünümünü değiştir (B)';
      this.el.minimap.addEventListener('click', () => this.toggleMinimapMode());
      this._telemetry = { pct: -1, boost: null, full: null };
      this.cache = {};
      this.lbRows = new Map();
      this.lbOrder = '';
      this.speedoW = 240; this.speedoH = 240; this.speedoDpr = 1;
      this.mapW = 190; this.mapH = 190; this.mapDpr = 1; this.mapT = null;
      this.msgToken = 0;
      this.cdTimer = 0;
      this.camTimer = 0;
      this.mapStatic = null;
      this._taKey = '';
      this._driftKey = '';
      this._driftOn = false;
      this._bankTimer = 0;
    }

    /* ---------- Boyutlandırma ---------- */
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const sc = this.el.speedo, mc = this.el.minimap;
      this.speedoDpr = dpr;
      this.speedoW = Math.max(64, sc.clientWidth || 240);
      this.speedoH = Math.max(64, sc.clientHeight || this.speedoW);
      sc.width = Math.round(this.speedoW * dpr);
      sc.height = Math.round(this.speedoH * dpr);
      this.mapDpr = dpr;
      this.mapW = Math.max(64, mc.clientWidth || 190);
      this.mapH = Math.max(64, mc.clientHeight || this.mapW);
      mc.width = Math.round(this.mapW * dpr);
      mc.height = Math.round(this.mapH * dpr);
      this.buildMinimapBg();
      this._buildSpeedoCache();
    }

    /* ---------- Mini harita arka planı ---------- */
    buildMinimapBg() {
      if (!this.mapStatic) return;
      if (this.mapStatic.open) { this._buildOpenMinimapBg(this.mapStatic.open); return; }
      const tr = this.mapStatic.track;
      const N = tr.N, w = this.mapW, h = this.mapH, dpr = this.mapDpr;
      const cv = this.mapBg;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < N; i++) {
        if (tr.px[i] < minX) minX = tr.px[i];
        if (tr.px[i] > maxX) maxX = tr.px[i];
        if (tr.pz[i] < minZ) minZ = tr.pz[i];
        if (tr.pz[i] > maxZ) maxZ = tr.pz[i];
      }
      const pad = 14;
      const scale = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxZ - minZ));
      const ox = (w - (maxX - minX) * scale) / 2 - minX * scale;
      const oz = (h - (maxZ - minZ) * scale) / 2 - minZ * scale;
      this.mapT = { scale: scale, ox: ox, oz: oz };

      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i <= N; i += 3) {
        const j = i % N;
        const x = tr.px[j] * scale + ox, y = tr.pz[j] * scale + oz;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      c.strokeStyle = 'rgba(5, 9, 20, 0.9)'; c.lineWidth = 9; c.stroke();
      c.strokeStyle = 'rgba(150, 166, 196, 0.95)'; c.lineWidth = 5.2; c.stroke();
      c.strokeStyle = 'rgba(236, 242, 252, 0.95)'; c.lineWidth = 2.2; c.stroke();

      // Başlangıç çizgisi işareti
      const s = tr.startIdx;
      const x = tr.px[s] * scale + ox, y = tr.pz[s] * scale + oz;
      const rx = -tr.tz[s], rz = tr.tx[s];
      c.strokeStyle = '#ff6a1a'; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x + rx * 8, y + rz * 8);
      c.lineTo(x - rx * 8, y - rz * 8);
      c.stroke();
      // yön oku
      const ax = tr.px[(s + 14) % N] * scale + ox, ay = tr.pz[(s + 14) % N] * scale + oz;
      c.fillStyle = 'rgba(255,255,255,0.75)';
      c.beginPath();
      c.arc(ax, ay, 1.8, 0, Math.PI * 2);
      c.fill();
    }

    // Açık dünya mini haritası: tüm 1800 m harita, göl, yol türleri ve sprint kapıları.
    _buildOpenMinimapBg(M) {
      const w = this.mapW, h = this.mapH, dpr = this.mapDpr;
      const cv = this.mapBg;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      const b = M.bounds;
      const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
      const pad = 6;
      const scale = (w - pad * 2) / span;
      const ox = (w - (b.maxX - b.minX) * scale) / 2 - b.minX * scale;
      const oz = (h - (b.maxZ - b.minZ) * scale) / 2 - b.minZ * scale;
      this.mapT = { scale: scale, ox: ox, oz: oz };

      c.fillStyle = 'rgba(14, 22, 36, 0.6)';
      roundRect(c, 0, 0, w, h, 6); c.fill();

      if (M.water) {
        c.beginPath();
        c.arc(M.water.x * scale + ox, M.water.z * scale + oz, M.water.r * scale, 0, Math.PI * 2);
        c.fillStyle = 'rgba(64, 128, 170, 0.85)'; c.fill();
        c.lineWidth = 1.5; c.strokeStyle = 'rgba(150, 205, 230, 0.7)'; c.stroke();
      }

      const trace = function (rd) {
        const pts = rd.pts, n = pts.length / 2;
        c.beginPath();
        for (let i = 0; i < n; i++) {
          const x = pts[i * 2] * scale + ox, y = pts[i * 2 + 1] * scale + oz;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        if (rd.closed) c.closePath();
      };
      // Sıra: toprak → asfalt sokaklar → ana yollar (üstte kalsın)
      const pass = [
        { kind: 1, outer: 'rgba(40, 26, 14, 0.9)', inner: 'rgba(176, 132, 82, 0.95)', ow: 4.4, iw: 2.2 },
        { kind: 0, outer: 'rgba(8, 12, 22, 0.9)', inner: 'rgba(170, 184, 208, 0.95)', ow: 4.8, iw: 2.6 },
        { kind: 2, outer: 'rgba(8, 12, 22, 0.95)', inner: 'rgba(255, 196, 110, 0.98)', ow: 6.2, iw: 3.6 }
      ];
      c.lineJoin = 'round'; c.lineCap = 'round';
      for (const p of pass) {
        for (let k = 0; k < M.roads.length; k++) {
          const rd = M.roads[k];
          if (rd.kind !== p.kind) continue;
          trace(rd);
          c.strokeStyle = p.outer; c.lineWidth = p.ow; c.stroke();
        }
        for (let k = 0; k < M.roads.length; k++) {
          const rd = M.roads[k];
          if (rd.kind !== p.kind) continue;
          trace(rd);
          c.strokeStyle = p.inner; c.lineWidth = p.iw; c.stroke();
        }
      }

      if (M.gates) {
        for (let i = 0; i < M.gates.length; i++) {
          const g = M.gates[i];
          c.beginPath(); c.arc(g.x * scale + ox, g.z * scale + oz, 3.2, 0, Math.PI * 2);
          c.fillStyle = '#35e0d0'; c.fill();
          c.lineWidth = 1.4; c.strokeStyle = 'rgba(4, 20, 24, 0.9)'; c.stroke();
        }
      }
      if (M.station) {
        const sx = M.station.x * scale + ox, sy = M.station.z * scale + oz;
        c.fillStyle = '#3ee89c';
        c.fillRect(sx - 3.5, sy - 3.5, 7, 7);
        c.strokeStyle = '#071410'; c.lineWidth = 1.2; c.strokeRect(sx - 3.5, sy - 3.5, 7, 7);
      }
      if (M.regions) {
        c.font = '600 8.5px "Instrument Sans", "Segoe UI", sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        for (const rg of M.regions) {
          const rx = rg.x * scale + ox, ry = rg.z * scale + oz;
          c.fillStyle = 'rgba(6, 10, 16, 0.72)';
          c.fillText(rg.name, rx + 0.8, ry + 0.8);
          c.fillStyle = 'rgba(232, 238, 246, 0.78)';
          c.fillText(rg.name, rx, ry);
        }
      }
    }

    toggleMinimapMode() {
      this.minimapMode = this.minimapMode === 'full' ? 'zoom' : 'full';
      this.showCamPill(this.minimapMode === 'zoom' ? 'Mini harita: Yakın takip' : 'Mini harita: Tam harita');
    }

    drawMinimap(cars, player) {
      if (!this.mapT) return;
      const c = this.mapCtx, w = this.mapW, h = this.mapH, dpr = this.mapDpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      const zoomed = this.minimapMode === 'zoom' && player;
      if (zoomed) {
        const z = 2.6, T = this.mapT;
        const px = player.x * T.scale + T.ox, pz = player.z * T.scale + T.oz;
        c.save();
        c.translate(w / 2, h / 2);
        c.rotate(player.yaw || 0);
        c.scale(z, z);
        c.translate(-px, -pz);
      }
      c.drawImage(this.mapBg, 0, 0, w, h);
      const T = this.mapT;
      const M = this.mapStatic && this.mapStatic.open;
      if (M) {
        if (M.stars) {
          for (let i = 0; i < M.stars.length; i++) {
            const s = M.stars[i];
            if (s.got) continue;
            const x = s.x * T.scale + T.ox, y = s.z * T.scale + T.oz;
            c.beginPath(); c.arc(x, y, 2.3, 0, Math.PI * 2);
            c.fillStyle = '#ffd84a'; c.fill();
            c.lineWidth = 1; c.strokeStyle = 'rgba(40, 26, 0, 0.85)'; c.stroke();
          }
        }
        const tg = M.target;
        if (tg && tg.active) {
          const x = tg.x * T.scale + T.ox, y = tg.z * T.scale + T.oz;
          this._targetPulse = (this._targetPulse || 0) + 0.6;
          const r = 5 + Math.sin(this._targetPulse) * 1.8;
          c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
          c.lineWidth = 2.2; c.strokeStyle = '#4df0e0'; c.stroke();
        }
      }
      const dotR = M ? 2.6 : 4, plR = M ? 3.8 : 5.2, haloR = M ? 5.6 : 7.2;
      for (const car of cars) {
        if (car === player) continue;
        const x = car.x * T.scale + T.ox, y = car.z * T.scale + T.oz;
        c.beginPath(); c.arc(x, y, car.isPolice ? 4.4 : dotR, 0, Math.PI * 2);
        if (car.isPolice) {
          const red = Math.sin(performance.now() * 0.014) > 0;
          c.fillStyle = red ? '#ff2a34' : '#2a8cff';
        } else c.fillStyle = U.hexToCss(car.colorHex);
        c.fill();
        c.lineWidth = 1.5; c.strokeStyle = 'rgba(4,8,16,0.85)'; c.stroke();
      }
      const px = player.x * T.scale + T.ox, pz = player.z * T.scale + T.oz;
      c.beginPath(); c.arc(px, pz, haloR, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255,255,255,0.18)'; c.fill();
      c.beginPath(); c.arc(px, pz, plR, 0, Math.PI * 2);
      c.fillStyle = U.hexToCss(player.colorHex); c.fill();
      c.lineWidth = 2.2; c.strokeStyle = '#ffffff'; c.stroke();
      if (zoomed) c.restore();
    }

    /* ---------- Hız göstergesi ---------- */
    // Sabit katmanlar (panel + yaylar, çentikler + sayılar) bir kez çizilir, her karede kopyalanır.
    _buildSpeedoCache() {
      const w = this.speedoW, h = this.speedoH, dpr = this.speedoDpr;
      const key = w + 'x' + h + '@' + dpr;
      if (key === this._speedoBuiltKey) return;
      this._speedoBuiltKey = key;
      this._lastSpeedo.kmh = NaN;
      const cx = w / 2, cy = h / 2 - 2, R = Math.min(w, h) * 0.385;
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, sweep = a1 - a0, maxK = 320;

      const bg = this.speedoBg;
      bg.width = Math.round(w * dpr); bg.height = Math.round(h * dpr);
      let c = bg.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);

      // Panel zemini — GT3 mat karbon kadran (parlamasız, keskin teknik çizgiler)
      c.beginPath(); c.arc(cx, cy, R * 1.22, 0, Math.PI * 2);
      c.fillStyle = 'rgba(11, 16, 23, 0.88)';
      c.fill();
      c.lineWidth = 1.4; c.strokeStyle = 'rgba(232, 238, 246, 0.16)'; c.stroke();
      // İnce iç halka
      c.beginPath(); c.arc(cx, cy, R * 0.72, a0, a1);
      c.lineWidth = 1; c.strokeStyle = 'rgba(232, 238, 246, 0.10)'; c.stroke();

      // Ana yay
      c.lineCap = 'butt';
      c.lineWidth = R * 0.088; c.strokeStyle = 'rgba(255,255,255,0.09)';
      c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
      // Kırmızı bölge (248–320 km/sa)
      c.beginPath(); c.arc(cx, cy, R, a0 + sweep * (248 / maxK), a1);
      c.strokeStyle = 'rgba(240, 100, 40, 0.62)'; c.lineWidth = R * 0.088; c.stroke();

      const fg = this.speedoFg;
      fg.width = Math.round(w * dpr); fg.height = Math.round(h * dpr);
      c = fg.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);

      // Kalın-ince teknik çentikler ve Anybody condensed sayılar
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let v = 0; v <= maxK; v += 10) {
        const a = a0 + sweep * (v / maxK);
        const major = v % 80 === 0, mid = v % 40 === 0;
        const r1 = R * 1.04, r2 = major ? R * 0.78 : mid ? R * 0.85 : R * 0.91;
        c.strokeStyle = v >= 250 && major ? '#f06428' : major ? '#f3f6f9' : 'rgba(232,238,246,0.32)';
        c.lineWidth = major ? 2.4 : mid ? 1.5 : 0.9;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c.stroke();
        if (major) {
          c.fillStyle = v >= 240 ? '#f4a454' : 'rgba(200,212,226,0.78)';
          c.font = '700 ' + Math.round(R * 0.12) + 'px "Anybody", "Bahnschrift", sans-serif';
          const lr = (v === 0 || v === maxK) ? R * 0.67 : R * 0.61;
          c.fillText(String(v), cx + Math.cos(a) * lr, cy + Math.sin(a) * lr);
        }
      }
    }

    drawSpeedo(kmh, gear, boosting, rpmVal) {
      const c = this.speedoCtx;
      const w = this.speedoW, h = this.speedoH, dpr = this.speedoDpr;
      if (!w || !h) return;
      if (!this._speedoBuiltKey) this._buildSpeedoCache();
      const rpm = U.clamp(((rpmVal || 900) - 900) / 6700, 0, 1);
      const rpmBucket = Math.round(rpm * 20);
      const last = this._lastSpeedo;
      if (last.kmh === kmh && last.gear === gear && last.boosting === boosting && last.rpm === rpmBucket) return;
      last.kmh = kmh; last.gear = gear; last.boosting = boosting; last.rpm = rpmBucket;
      const cx = w / 2, cy = h / 2 - 2, R = Math.min(w, h) * 0.385;
      const accent = boosting ? '#5cc8ee' : (kmh >= 240 ? '#f4a454' : '#f06428');
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, sweep = a1 - a0, maxK = 320;
      const speed = U.clamp(kmh, 0, maxK);

      // Arka plan + ana yay
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, Math.round(w * dpr), Math.round(h * dpr));
      c.drawImage(this.speedoBg, 0, 0);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Keskin düz hız yayı
      if (speed > 0.6) {
        c.strokeStyle = accent;
        c.lineWidth = R * 0.088;
        c.lineCap = 'butt';
        c.beginPath(); c.arc(cx, cy, R, a0, a0 + sweep * (speed / maxK)); c.stroke();
      }

      // Çentikler ve sayılar
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(this.speedoFg, 0, 0);
      c.restore();

      // Keskin yarış ibresi
      const an = a0 + sweep * (speed / maxK);
      c.save();
      c.translate(cx, cy); c.rotate(an);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.moveTo(R * 0.70, -2.0); c.lineTo(R * 1.07, 0); c.lineTo(R * 0.70, 2.0);
      c.closePath(); c.fill();
      c.restore();

      // Dev condensed km/sa (0 ve 320 etiketleriyle çakışmayacak şekilde merkezde dengeli)
      c.fillStyle = '#f3f6f9';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '700 ' + Math.round(R * 0.49) + 'px "Anybody", "Bahnschrift", sans-serif';
      c.fillText(String(Math.round(kmh)), cx, cy + R * 0.08);
      c.fillStyle = '#98a6b5';
      c.font = '600 ' + Math.round(R * 0.11) + 'px "Instrument Sans", "Segoe UI", sans-serif';
      c.fillText('KM/SA', cx, cy + R * 0.41);

      // 6-LED RPM / Redline Vites Uyarı Işıkları (GT3 kokpit)
      const ledCount = 6, ledW = R * 0.105, ledH = R * 0.062, ledGap = R * 0.024;
      const totalLedW = ledCount * ledW + (ledCount - 1) * ledGap;
      const ledX0 = cx - totalLedW / 2, ledY = cy - R * 0.34;
      const litLeds = Math.round(rpm * ledCount);
      const redline = rpm > 0.88 && Math.floor(performance.now() / 85) % 2 === 0;
      for (let i = 0; i < ledCount; i++) {
        const on = i < litLeds || redline;
        if (!on) c.fillStyle = 'rgba(255,255,255,0.12)';
        else if (i < 2) c.fillStyle = '#58d393';
        else if (i < 4) c.fillStyle = '#f4a454';
        else c.fillStyle = '#f03e38';
        c.fillRect(ledX0 + i * (ledW + ledGap), ledY, ledW, ledH);
      }

      // Ters eğimli vites kutusu (chamfered motorsport badge)
      const gw = R * 0.56, gh = R * 0.24, gx = cx - gw / 2, gy = cy + R * 0.80;
      c.fillStyle = accent;
      c.beginPath();
      c.moveTo(gx + 5, gy); c.lineTo(gx + gw, gy);
      c.lineTo(gx + gw - 5, gy + gh); c.lineTo(gx, gy + gh);
      c.closePath(); c.fill();
      c.fillStyle = '#0b0e12';
      c.font = '700 ' + Math.round(R * 0.13) + 'px "Anybody", "Bahnschrift", sans-serif';
      c.fillText('V' + gear, cx, gy + gh / 2 + 0.5);
    }

    /* ---------- Sıralama tablosu ---------- */
    buildLeaderboard(cars) {
      const box = this.el.leaderboard;
      box.innerHTML = '';
      this.lbRows = new Map();
      this.lbOrder = '';
      for (const car of cars) {
        const row = document.createElement('div');
        row.className = 'lb-row' + (car.isPlayer ? ' me' : '');
        const pos = document.createElement('span'); pos.className = 'lb-pos';
        const dot = document.createElement('span'); dot.className = 'lb-dot';
        dot.style.background = U.hexToCss(car.colorHex);
        const name = document.createElement('span'); name.className = 'lb-name';
        name.textContent = car.name;
        const gap = document.createElement('span'); gap.className = 'lb-gap';
        row.appendChild(pos); row.appendChild(dot); row.appendChild(name); row.appendChild(gap);
        box.appendChild(row);
        this.lbRows.set(car.id, { row: row, pos: pos, gap: gap });
      }
    }

    updateLeaderboard(standings, player, raceTime, totalLaps) {
      let order = '';
      for (let i = 0; i < standings.length; i++) order += (i ? ',' : '') + standings[i].id;
      if (order !== this.lbOrder) {
        const box = this.el.leaderboard;
        for (const car of standings) {
          const r = this.lbRows.get(car.id);
          if (r) box.appendChild(r.row);
        }
        this.lbOrder = order;
      }
      const leader = standings[0];
      for (let i = 0; i < standings.length; i++) {
        const car = standings[i];
        const r = this.lbRows.get(car.id);
        if (!r) continue;
        const posText = String(i + 1);
        if (r.posText !== posText) { r.posText = posText; r.pos.textContent = posText; }
        let gapText = '';
        if (i === 0 && !car.finished) gapText = 'LİDER';
        else if (car.finished && car.finishTime != null) gapText = U.formatTime(car.finishTime);
        else {
          const gapM = Math.max(0, (leader ? leader.q : car.q) - car.q);
          const sp = Math.max(24, car.speed || 28);
          gapText = gapM < 0.5 ? 'LİDER' : '+' + (gapM / sp).toFixed(1);
        }
        if (r.gapText !== gapText) { r.gapText = gapText; r.gap.textContent = gapText; }
      }
    }

    /* ---------- Telemetri / süre alanları ---------- */
    _set(key, el, text) {
      if (this.cache[key] === text) return;
      this.cache[key] = text;
      el.textContent = text;
    }

    updateTiming(d) {
      this._set('pos', this.el.posNum, String(d.pos));
      this._set('lap', this.el.lapNum, String(d.lap));
      this._set('lapTotal', this.el.lapTotal, '/' + d.totalLaps);
      this._set('raceTime', this.el.raceTime, U.formatTime(d.raceTime));
      this._set('curLap', this.el.curLapTime, U.formatTime(d.lapTime));
      this._set('bestLap', this.el.bestLap, U.formatTime(d.bestLap));
    }

    updateTelemetry(d) {
      this.drawSpeedo(d.speedKmh, d.gear, d.boosting, d.rpm);
      const vehicle = document.getElementById('vehicle-status');
      const wear = d.tireWear || 0;
      let text = Math.round(d.rpm || 900) + ' DEV · YAKIT ' + (d.fuel || 0).toFixed(1) + ' L · HASAR ' + Math.round((d.damage || 0) * 100) + '%';
      if (wear >= 0.01) text += ' · LASTİK ' + Math.round(wear * 100) + '%';
      if (vehicle && vehicle.textContent !== text) vehicle.textContent = text;
      if (vehicle) {
        const cls = (d.damage >= 0.7 || wear >= 0.7 || (d.fuel != null && d.fuel < 4)) ? 'crit'
          : (d.damage >= 0.35 || wear >= 0.35 || (d.fuel != null && d.fuel < 12)) ? 'warn' : '';
        if (this._vehCls !== cls) {
          this._vehCls = cls;
          vehicle.classList.toggle('warn', cls === 'warn');
          vehicle.classList.toggle('crit', cls === 'crit');
        }
      }
      const st = this._telemetry;
      const pct = Math.round(U.clamp(d.nitro, 0, 1) * 100);
      if (pct !== st.pct) { st.pct = pct; this.el.nitroFill.style.width = pct + '%'; }
      const boost = !!d.boosting;
      if (boost !== st.boost) { st.boost = boost; this.el.nitro.classList.toggle('boost', boost); }
      const full = d.nitro >= 0.995;
      if (full !== st.full) { st.full = full; this.el.nitro.classList.toggle('full', full); }
    }

    /* ---------- Geri sayım & mesajlar ---------- */
    setCountdown(text, go) {
      const el = this.el.countdown;
      if (text == null) { el.classList.remove('show', 'go'); el.textContent = ''; return; }
      el.textContent = text;
      el.classList.remove('show', 'go');
      // animasyonu yeniden başlat
      void el.offsetWidth;
      el.classList.add('show');
      if (go) el.classList.add('go');
    }

    showMessage(title, sub, dur) {
      const el = this.el.centerMsg;
      this.el.msgTitle.textContent = title;
      this.el.msgSub.textContent = sub || '';
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
      const token = ++this.msgToken;
      if (this.msgTimer) clearTimeout(this.msgTimer);
      this.msgTimer = setTimeout(() => {
        if (token === this.msgToken) el.classList.remove('show');
      }, dur || 2200);
    }

    hideMessage() {
      this.msgToken++;
      if (this.msgTimer) clearTimeout(this.msgTimer);
      this.el.centerMsg.classList.remove('show');
    }

    setWrongWay(on) {
      this.el.wrongWay.classList.toggle('show', !!on);
    }

    showCamPill(name) {
      this.el.camName.textContent = name;
      this.el.camPill.classList.add('show');
      if (this.camTimer) clearTimeout(this.camTimer);
      const self = this;
      this.camTimer = setTimeout(function () { self.el.camPill.classList.remove('show'); }, 1600);
    }

    setNitro(show) { this.el.nitro.classList.toggle('show', !!show); }

    setTimeAttack(on) {
      document.body.classList.toggle('time-attack', !!on);
      this._taKey = '';
    }

    // Zamana karşı paneli: hayalet turu + canlı fark (negatif = öndesin)
    updateTimeAttack(d) {
      if (!this.el.taDelta) return;
      const has = !!d.hasGhost;
      let ghostText, deltaText = '--', side = '', sub;
      if (!has) {
        ghostText = 'YOK';
        sub = 'İlk turunda hayalet kaydedilir';
      } else {
        ghostText = U.formatTime(d.ghostLap) + (d.ghostOn ? '' : ' • KAPALI');
        if (!d.ghostOn) sub = 'Hayaleti açmak için G';
        else if (d.delta == null) { sub = 'Rekor turuna karşı yarışıyorsun'; }
        else {
          deltaText = U.formatDelta(d.delta);
          side = d.delta < -0.005 ? 'ahead' : (d.delta > 0.005 ? 'behind' : '');
          sub = side === 'ahead' ? 'Rekorun önündesin!' : side === 'behind' ? 'Rekorun gerisindesin' : 'Tam rekor temposunda';
        }
      }
      const key = ghostText + '|' + deltaText + '|' + side + '|' + sub;
      if (key === this._taKey) return;
      this._taKey = key;
      this.el.taGhost.textContent = ghostText;
      this.el.taDelta.textContent = deltaText;
      this.el.taDelta.classList.toggle('ahead', side === 'ahead');
      this.el.taDelta.classList.toggle('behind', side === 'behind');
      this.el.taSub.textContent = sub;
    }

    updateDrift(d) {
      if (!this.el.driftHud || !d || d.score <= 0) { this.hideDrift(); return; }
      const score = Math.round(d.score), mult = d.mult || 1;
      if (!this._driftOn) { this._driftOn = true; this.el.driftHud.classList.add('show'); }
      const key = score + '|' + mult;
      if (key === this._driftKey) return;
      this._driftKey = key;
      this.el.driftScore.textContent = U.formatScore(score);
      this.el.driftMult.textContent = 'x' + mult;
      const tier = mult >= 5 ? 1 : U.clamp((d.time || 0) / 1.4 - (mult - 1), 0, 1);
      this.el.driftBar.style.width = Math.round(tier * 100) + '%';
      this.el.driftHud.classList.toggle('hot', mult >= 3);
    }

    hideDrift() {
      if (!this._driftOn) return;
      this._driftOn = false;
      this.el.driftHud.classList.remove('show', 'hot');
      this.el.driftBar.style.width = '0%';
      this._driftKey = '';
    }

    _driftToast(text, cls, dur) {
      const el = this.el.driftBank;
      if (!el) return;
      el.textContent = text;
      el.classList.remove('show', 'best', 'cancel');
      void el.offsetWidth;
      el.classList.add('show');
      if (cls) el.classList.add(cls);
      if (this._bankTimer) clearTimeout(this._bankTimer);
      this._bankTimer = setTimeout(() => { el.classList.remove('show'); this._bankTimer = 0; }, dur || 1600);
    }

    showDriftBank(points, isBest) {
      this.hideDrift();
      this._driftToast('DRİFT +' + U.formatScore(points) + (isBest ? ' • YENİ REKOR!' : ''), isBest ? 'best' : '', 1700);
    }

    showDriftCancel() {
      this.hideDrift();
      this._driftToast('DRİFT İPTAL', 'cancel', 1000);
    }

    resetDriftHud() {
      this.hideDrift();
      if (this._bankTimer) { clearTimeout(this._bankTimer); this._bankTimer = 0; }
      if (this.el.driftBank) this.el.driftBank.classList.remove('show', 'best', 'cancel');
    }

    setScreen(name) {
      for (const k in this.el.screens) {
        this.el.screens[k].classList.toggle('active', k === name);
      }
      document.body.classList.toggle('in-race', name === 'none');
      this.el.hud.classList.toggle('show', name !== 'menu');
    }

    setMuted(m) {
      this.el.btnMute.classList.toggle('muted', !!m);
      this.el.btnMute.setAttribute('aria-label', m ? 'Sesi aç' : 'Sesi kapat');
    }

    setMenuSelection(difficulty, laps, mode, playMode) {
      document.querySelectorAll('[data-diff]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-diff') === difficulty);
      });
      document.querySelectorAll('[data-laps]').forEach(function (b) {
        b.classList.toggle('active', Number(b.getAttribute('data-laps')) === laps);
      });
      if (mode) {
        document.querySelectorAll('[data-mode]').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-mode') === mode);
        });
      }
      if (playMode) {
        document.querySelectorAll('[data-play]').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-play') === playMode);
        });
      }
    }

    // Açık dünya HUD'u: yarış panelleri gizlenir, yıldız/etkinlik paneli ve harita etiketi değişir.
    setOpenMode(on) {
      document.body.classList.toggle('open-world', !!on);
      if (this.el.mapLabel) this.el.mapLabel.textContent = on ? 'AÇIK DÜNYA HARİTASI' : 'PİST HARİTASI';
      this._openInfoKey = '';
    }

    updateOpenInfo(info) {
      const key = info.stars + '|' + info.totalStars + '|' + info.label + '|' + info.value;
      if (key === this._openInfoKey) return;
      this._openInfoKey = key;
      if (this.el.ohStars) this.el.ohStars.textContent = String(info.stars);
      if (this.el.ohStarsTotal) this.el.ohStarsTotal.textContent = '/' + info.totalStars;
      if (this.el.ohEvK) this.el.ohEvK.textContent = info.label;
      if (this.el.ohEvV) this.el.ohEvV.textContent = info.value;
    }

    renderOpenRecords(prog, meta) {
      const box = this.el.menuRecords;
      if (!prog || !meta) { box.innerHTML = ''; return; }
      let stars = 0, traps = 0, sprints = 0;
      for (let i = 0; i < prog.stars.length; i++) if (prog.stars[i]) stars++;
      if (prog.traps) traps = Object.keys(prog.traps).length;
      if (prog.sprints) sprints = Object.keys(prog.sprints).length;
      const drift = Number(prog.driftBest) || 0;
      const parts = [];
      parts.push('<div class="rec"><span class="rec-k">YILDIZ</span><span class="rec-v">' + stars + ' / ' + meta.stars + '</span></div>');
      parts.push('<div class="rec"><span class="rec-k">HIZ TUZAĞI REKORU</span><span class="rec-v">' + traps + ' / ' + meta.traps + '</span></div>');
      parts.push('<div class="rec"><span class="rec-k">SPRINT</span><span class="rec-v">' + sprints + ' / ' + meta.sprints + '</span></div>');
      parts.push('<div class="rec"><span class="rec-k">DRİFT REKORU</span><span class="rec-v">' + (drift > 0 ? U.formatScore(drift) : '--') + '</span></div>');
      if (!stars && !traps && !sprints) {
        parts.push('<span class="rec-empty">Açık dünya seni bekliyor: sarı yıldızları topla, hız tuzağı rekoru kır, sprint kapılarından geç!</span>');
      }
      box.innerHTML = parts.join('');
    }

    renderRecords(records, difficulty) {
      const r = (records && records[difficulty]) || {};
      const drift = records && Number(records.driftBest) || 0;
      const box = this.el.menuRecords;
      if (!r.races && !drift) {
        box.innerHTML = '<span class="rec-empty">Bu zorluk seviyesinde henüz bir kaydın yok. İlk yarışını tamamla!</span>';
        return;
      }
      const parts = [];
      parts.push('<div class="rec"><span class="rec-k">EN İYİ TUR</span><span class="rec-v">' + U.formatTime(r.bestLap) + '</span></div>');
      parts.push('<div class="rec"><span class="rec-k">EN İYİ YARIŞ</span><span class="rec-v">' + U.formatTime(r.bestRace) + '</span></div>');
      parts.push('<div class="rec"><span class="rec-k">KAZANILAN</span><span class="rec-v">' + (r.wins || 0) + ' / ' + (r.races || 0) + '</span></div>');
      if (drift > 0) parts.push('<div class="rec"><span class="rec-k">DRİFT REKORU</span><span class="rec-v">' + U.formatScore(drift) + '</span></div>');
      box.innerHTML = parts.join('');
    }

    renderTimeRecords(rec, ghost, driftBest) {
      const box = this.el.menuRecords;
      const has = rec && rec.runs > 0;
      const drift = Number(driftBest) || 0;
      const parts = [];
      parts.push('<div class="rec"><span class="rec-k">EN İYİ TUR</span><span class="rec-v">' + (has ? U.formatTime(rec.bestLap) : '--:--.---') + '</span></div>');
      parts.push('<div class="rec"><span class="rec-k">EN İYİ KOŞU</span><span class="rec-v">' + (has ? U.formatTime(rec.bestRace) : '--:--.---') + '</span></div>');
      parts.push('<div class="rec"><span class="rec-k">HAYALET</span><span class="rec-v">' + (ghost ? U.formatTime(ghost.lap) : 'YOK') + '</span></div>');
      if (drift > 0) parts.push('<div class="rec"><span class="rec-k">DRİFT REKORU</span><span class="rec-v">' + U.formatScore(drift) + '</span></div>');
      if (!has && !ghost) {
        parts.push('<span class="rec-empty">Zamana karşı: en iyi turunu kır, hayaletinle yarış! İlk koşunda hayalet kaydedilir.</span>');
      }
      box.innerHTML = parts.join('');
    }

    showResults(data) {
      const panel = this.el.resultsPanel;
      if (panel) panel.classList.toggle('time-attack', !!data.timeAttack);
      if (this.el.resKicker) this.el.resKicker.textContent = data.timeAttack ? 'ZAMANA KARŞI' : 'YARIŞ SONU';
      if (data.timeAttack) {
        this.el.resultsTitle.textContent = data.newRecord ? 'YENİ REKOR!' : 'KOŞU TAMAM';
        this.el.resultsTitle.classList.toggle('win', !!data.newRecord);
        this.el.resultsSub.textContent = data.sub || 'Hayalet turunu kırmaya çalış!';
      } else {
        this.el.resultsTitle.textContent = data.position === 1 ? 'ŞAMPİYON!' : data.position + '. SIRADA BİTİRDİN';
        this.el.resultsSub.textContent = data.position === 1
          ? 'Çizgiyi ilk sen geçtin — muhteşem sürüş!'
          : (data.position <= 3 ? 'Podyumdasın! Bir dahaki sefere zirve için gel.' : 'İyi bir yarıştı. Daha hızlısını yapabilirsin!');
        this.el.resultsTitle.classList.toggle('win', data.position === 1);
      }
      this.el.resPos.textContent = data.position + '.';
      this.el.resTime.textContent = U.formatTime(data.playerTime);
      this.el.resBest.textContent = U.formatTime(data.playerBest);
      if (data.timeAttack) {
        if (this.el.resKTime) this.el.resKTime.textContent = 'TOPLAM SÜRE';
        if (this.el.resKBest) this.el.resKBest.textContent = 'EN İYİ TURUN';
        if (this.el.resKFastest) this.el.resKFastest.textContent = 'PİST REKORU';
        this.el.resFastest.textContent = data.trackBest != null ? U.formatTime(data.trackBest) : '--:--.---';
      } else {
        if (this.el.resKTime) this.el.resKTime.textContent = 'TOPLAM SÜRE';
        if (this.el.resKBest) this.el.resKBest.textContent = 'EN İYİ TURUN';
        if (this.el.resKFastest) this.el.resKFastest.textContent = 'EN HIZLI TUR';
        this.el.resFastest.textContent = data.fastest ? (U.formatTime(data.fastest.time) + ' • ' + data.fastest.name) : '--:--.---';
      }
      const nr = data.newRecords || {};
      this.el.resTime.classList.toggle('new', !!nr.race);
      this.el.resBest.classList.toggle('new', !!nr.lap);

      // Yeni rekor rozetleri
      const badges = this.el.resBadges;
      if (badges) {
        badges.innerHTML = '';
        const list = data.badges || [];
        for (const text of list) {
          const b = document.createElement('span');
          b.className = 'res-badge';
          b.textContent = text;
          badges.appendChild(b);
        }
      }
      // Tur dökümü
      const laps = this.el.resLaps;
      if (laps) {
        laps.innerHTML = '';
        const times = data.lapTimes || [];
        for (let i = 0; i < times.length; i++) {
          const el = document.createElement('span');
          el.className = 'res-lap' + (i === data.bestLapIndex ? ' best' : '');
          el.textContent = 'T' + (i + 1) + ' ' + U.formatTime(times[i]);
          laps.appendChild(el);
        }
      }
      // Sıralama listesi (zamana karşıda yoktur)
      const list = this.el.resultsList;
      list.innerHTML = '';
      if (!data.timeAttack && data.rows) {
        data.rows.forEach(function (row) {
          const el = document.createElement('div');
          el.className = 'res-row' + (row.isPlayer ? ' me' : '');
          const pos = document.createElement('span'); pos.className = 'res-pos'; pos.textContent = row.pos + '.';
          const dot = document.createElement('span'); dot.className = 'lb-dot'; dot.style.background = row.colorCss;
          const name = document.createElement('span'); name.className = 'res-name'; name.textContent = row.name + (row.isPlayer ? ' (SEN)' : '');
          const val = document.createElement('span'); val.className = 'res-val'; val.textContent = row.timeText;
          el.appendChild(pos); el.appendChild(dot); el.appendChild(name); el.appendChild(val);
          list.appendChild(el);
        });
      }
      this.setScreen('results');
      const replay = document.getElementById('btn-restart');
      if (replay) replay.focus({ preventScroll: true });
    }

    setLoading(visible, status) {
      if (status) this.el.loadingStatus.textContent = status;
      this.el.loading.classList.toggle('hidden', !visible);
    }
  }

  NR.HUD = HUD;
})();

