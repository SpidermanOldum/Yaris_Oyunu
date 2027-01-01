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
      // HDRI gökyüzü + GLB araç modelleri arka planda indirilir; oyun bunları beklemeden açılır.
      let game = null, started = false;
      const assets = NR.Assets ? NR.Assets.load(function (p) {
        if (!started && status && !window.GAME) status.textContent = 'Grafikler yükleniyor… %' + Math.round(p * 100);
      }) : Promise.resolve(false);
      function launch() {
        if (started || !game) return;
        started = true;
        try {
          game.start();
          console.info('NİTRO ROTASI V31.3 • dikey fizik + zıplama rampaları (uçurum/tepe fırlatma, havada uçuş ve tutum, iniş süspansiyon/toz/sarsıntı/hasar, kamera takibi) • Kayalık Vadi pist zıplamaları + havaalanı çelik rampaları • 1920×1080 tam grafik + AYARLAR paneli • HDR işlem hattı + AgX + ıslak yol + HDRI + KTX2 + meshopt • dinamik simülasyon (hava + vites + süspansiyon + yakıt + hasar): ' + (NR.Assets && NR.Assets.ready ? 'hazır' : 'prosedürel yedek') +
            ' • dokunmatik kontroller: ' + (game._isTouch ? 'AÇIK' : 'kapalı (klavye/fare)'));
        } catch (e) { console.error(e); showError(e); }
      }
      assets.then(function (ok) {
        if (!game) return;
        if (ok) game.onAssetsReady();
        launch();
      });
      // Yavaş bağlantıda oyun prosedürel görsellerle açılır; modeller gelince canlıda yükseltilir.
      setTimeout(function () {
        if (!started) launch();
      }, 8000);
      setTimeout(function () {
        try {
          game = new NR.Game(canvas);
          window.GAME = game;
          if (NR.Assets && NR.Assets.ready) game.onAssetsReady();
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
