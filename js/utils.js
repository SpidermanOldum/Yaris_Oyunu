/* NİTRO ROTASI — küçük yardımcı fonksiyonlar */
(function () {
  'use strict';
  const U = {};

  U.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.damp = function (a, b, lambda, dt) { return a + (b - a) * (1 - Math.exp(-lambda * dt)); };

  // Açıyı (-PI, PI] aralığına indirger
  U.wrapAngle = function (a) {
    a = (a + Math.PI) % (2 * Math.PI);
    if (a < 0) a += 2 * Math.PI;
    return a - Math.PI;
  };

  // v'yi [min, max) aralığına sarar
  U.wrap = function (v, min, max) {
    const r = max - min;
    return ((((v - min) % r) + r) % r) + min;
  };

  // 00:00.000 biçiminde süre
  U.formatTime = function (t) {
    if (t == null || !isFinite(t)) return '--:--.---';
    const ms = Math.max(0, Math.round(t * 1000));
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const r = ms % 1000;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(r).padStart(3, '0');
  };

  // 42.3 gibi kısa ondalık
  U.fixed = function (v, d) { return (Math.round(v * Math.pow(10, d || 1)) / Math.pow(10, d || 1)).toFixed(d || 1); };

  // Hayalet tur farkı: -0.42 / +0.51
  U.formatDelta = function (t) {
    if (t == null || !isFinite(t)) return '--';
    if (Math.abs(t) < 0.005) return '0.00';
    return (t < 0 ? '-' : '+') + Math.abs(t).toFixed(2);
  };

  // Drift puanı: 12.450
  U.formatScore = function (n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  };

  U.hexToCss = function (hex) { return '#' + ('000000' + hex.toString(16)).slice(-6); };

  // Deterministik rastgele sayı üreteci
  U.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  NR.U = U;

  // Dokunmatik cihaz sezgisi: kaba isaretci ya da gercek dokunmatik + hover yoklugu
  NR.isTouchDevice = function () {
    try {
      const mm = window.matchMedia;
      if (!mm || !mm('(pointer: coarse)').matches) {
        if (!(navigator.maxTouchPoints > 0 && mm && mm('(hover: none)').matches)) return false;
      }
    } catch (e) { return false; }
    return true;
  };

  // Yatay kilit istegi (destekleyen mobil tarayicilarda); reddedilirse sessizce yut
  NR.lockLandscape = function () {
    try {
      const o = screen.orientation;
      const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
      if (o && typeof o.lock === 'function' && (document.fullscreenElement || standalone)) {
        const p = o.lock('landscape');
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) { /* yok say */ }
  };
})();
