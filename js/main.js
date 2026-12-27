/* NİTRO ROTASI — başlatma */
(function () {
  'use strict';

  function showError(err) {
    const ld = document.getElementById('loading');
    const status = document.getElementById('loading-status');
    const spinner = document.querySelector('#loading .spinner');
    if (ld) ld.classList.remove('hidden');
    if (spinner) spinner.style.display = 'none';
    if (status) {
      status.classList.add('error');
      status.textContent = 'Oyun başlatılamadı: ' + (err && err.message ? err.message : String(err)) +
        ' — WebGL destekleyen güncel bir tarayıcı (Chrome, Edge, Firefox) kullandığından emin ol.';
    }
  }

  function boot() {
    const canvas = document.getElementById('game');
    const status = document.getElementById('loading-status');
    try {
      if (!window.THREE) throw new Error('Three.js kütüphanesi yüklenemedi (vendor/three.min.js).');
      if (!window.NR || !NR.Game) throw new Error('Oyun dosyaları yüklenemedi.');
      if (status) status.textContent = 'Pist ve araçlar hazırlanıyor…';
      setTimeout(function () {
        try {
          const game = new NR.Game(canvas);
          window.GAME = game;
          game.start();
          console.info('NİTRO ROTASI v1.1-mobil • dokunmatik kontroller: ' + (game._isTouch ? 'AÇIK' : 'kapalı (klavye/fare)') + ' • uyarlanabilir kalite: açık');
        } catch (e) {
          console.error(e);
          showError(e);
        }
      }, 50);
    } catch (e) {
      console.error(e);
      showError(e);
    }
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(boot, 60);
  } else {
    window.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
  }
})();
