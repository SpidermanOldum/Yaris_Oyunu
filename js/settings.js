/* NİTRO ROTASI — ayarlar paneli: grafik, çözünürlük, ses ve oyun seçenekleri */
(function () {
  'use strict';
  let game = null, panel = null, returnScreen = 'menu';

  const PRESETS = {
    full: {
      res: 1.0, hdr: true, post: true, ao: true, ssr: true, taa: false, bloom: true, rays: true, mb: false,
      shadows: true, shadowRes: 2048, shadowFreq: 2, viewDist: 1.0, grass: true, liteCar: false,
      reflect: true, aniso: 16, autoFps: 0, lampBudget: 8
    },
    balanced: {
      res: 0.75, hdr: true, post: true, ao: true, ssr: false, taa: false, bloom: true, rays: false, mb: false,
      shadows: true, shadowRes: 1024, shadowFreq: 4, viewDist: 0.85, grass: true, liteCar: false,
      reflect: false, aniso: 8, autoFps: 60, lampBudget: 4
    },
    perf: {
      res: 0.55, hdr: false, post: false, ao: false, ssr: false, taa: false, bloom: false, rays: false, mb: false,
      shadows: true, shadowRes: 512, shadowFreq: 12, viewDist: 0.6, grass: false, liteCar: true,
      reflect: false, aniso: 4, autoFps: 30, lampBudget: 2
    }
  };
  const PRESET_KEYS = Object.keys(PRESETS.full);

  function $(id) { return document.getElementById(id); }
  function gfx() { return game.settings.gfx; }

  function matchPreset() {
    const g = gfx();
    for (const name of Object.keys(PRESETS)) {
      const p = PRESETS[name];
      let ok = true;
      for (let i = 0; i < PRESET_KEYS.length; i++) {
        const k = PRESET_KEYS[i];
        if (k === 'res' || k === 'viewDist') {
          if (Math.abs((Number(g[k]) || 0) - p[k]) > 0.011) { ok = false; break; }
        } else if (g[k] !== p[k]) { ok = false; break; }
      }
      if (ok) return name;
    }
    return 'custom';
  }

  function updateOuts() {
    const g = gfx();
    panel.querySelectorAll('[data-out]').forEach(function (o) {
      const k = o.getAttribute('data-out');
      if (k === 'viewDist') o.textContent = '%' + Math.round((Number(g.viewDist) || 1) * 100);
      else if (k === 'fov') o.textContent = Math.round(Number(g.fov) || 62) + '°';
      else if (k === 'volume') o.textContent = '%' + Math.round((g.volume != null ? Number(g.volume) : 0.5) * 100);
    });
    const info = $('set-res-info');
    if (info) {
      const pr = game.pixelRatio || 1;
      const w = Math.round(window.innerWidth * pr), h = Math.round(window.innerHeight * pr);
      info.textContent = w + '×' + h + ' iç çözünürlük' +
        (game._profile === 'mobile' ? ' · telefon modu otomatik' : ' · ölçek %' + Math.round((Number(g.res) || 1) * 100));
    }
    const cur = matchPreset();
    const hint = $('set-preset-hint');
    if (hint) hint.textContent = cur === 'full' ? 'Tam kalite ön ayarı' : cur === 'balanced' ? 'Dengeli ön ayar' : cur === 'perf' ? 'Performans ön ayarı' : 'Özel ayarlar';
    panel.querySelectorAll('[data-preset]').forEach(function (b) {
      const on = b.getAttribute('data-preset') === cur;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    panel.querySelectorAll('[data-game="difficulty"]').forEach(function (s) { s.value = game.settings.difficulty; });
    panel.querySelectorAll('[data-game="laps"]').forEach(function (s) { s.value = String(game.settings.laps); });
    panel.querySelectorAll('[data-game="muted"]').forEach(function (c) { c.checked = !!game.settings.muted; });
  }

  function syncControls() {
    const g = gfx();
    panel.querySelectorAll('[data-gfx]').forEach(function (el) {
      const k = el.getAttribute('data-gfx');
      if (el.type === 'checkbox') el.checked = !!g[k];
      else if (document.activeElement !== el || el.tagName === 'SELECT') el.value = String(g[k]);
    });
    updateOuts();
  }

  function isOpen() { return panel.classList.contains('active'); }

  function open(from) {
    returnScreen = from || 'menu';
    syncControls();
    panel.classList.add('active');
    document.body.classList.add('settings-open');
    if (game._releaseTouch) game._releaseTouch();
    if (game.keys) game.keys.clear();
    const first = panel.querySelector('[data-preset="full"]');
    if (first && first.focus) { try { first.focus({ preventScroll: true }); } catch (e) { /* yok say */ } }
  }

  function close() {
    panel.classList.remove('active');
    document.body.classList.remove('settings-open');
    if (game.audio && game.audio.unlock) game.audio.unlock();
    const btn = $(returnScreen === 'pause' ? 'btn-settings-pause' : 'btn-settings-menu');
    if (btn && btn.focus) { try { btn.focus({ preventScroll: true }); } catch (e) { /* yok say */ } }
  }

  function applyGfxInput(el) {
    const k = el.getAttribute('data-gfx');
    const g = gfx();
    let v;
    if (el.type === 'checkbox') v = !!el.checked;
    else if (el.type === 'range' || el.tagName === 'SELECT') v = Number(el.value);
    else v = el.value;
    if (typeof v === 'number' && !isFinite(v)) return;
    g[k] = v;
    game.onSettingsChanged();
    updateOuts();
  }

  function applyGameInput(el) {
    const k = el.getAttribute('data-game');
    if (k === 'volume') {
      const v = Number(el.value);
      if (isFinite(v)) gfx().volume = Math.max(0, Math.min(1, Math.round(v * 100) / 100));
    } else if (k === 'difficulty') {
      if (NR.CFG && NR.CFG.difficulties[el.value]) game.settings.difficulty = el.value;
    } else if (k === 'laps') {
      const n = Number(el.value);
      if (NR.CFG && NR.CFG.track.lapsOptions.indexOf(n) >= 0) game.settings.laps = n;
    } else if (k === 'muted') {
      game.settings.muted = !!el.checked;
    }
    game.onSettingsChanged();
    updateOuts();
  }

  NR.initSettingsPanel = function (g) {
    game = g;
    panel = $('screen-settings');
    if (!panel) return;

    const btnMenu = $('btn-settings-menu');
    const btnPause = $('btn-settings-pause');
    if (btnMenu) btnMenu.addEventListener('click', function () {
      if (game.audio && game.audio.unlock) game.audio.unlock();
      if (game.audio && game.audio.click) game.audio.click();
      open('menu');
    });
    if (btnPause) btnPause.addEventListener('click', function () {
      if (game.audio && game.audio.unlock) game.audio.unlock();
      if (game.audio && game.audio.click) game.audio.click();
      open('pause');
    });
    const btnClose = $('btn-settings-close');
    if (btnClose) btnClose.addEventListener('click', close);
    const btnFs = $('btn-fs-settings');
    if (btnFs) btnFs.addEventListener('click', function () { if (game.toggleFullscreen) game.toggleFullscreen(); });

    document.addEventListener('keydown', function (e) {
      if (!isOpen()) return;
      if (e.key === 'Escape' || e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      // Panel açıkken oyun kısayolları (P, M, boşluk, direksiyon) çalışmasın.
      e.stopPropagation();
    });

    panel.addEventListener('change', function (e) {
      const el = e.target;
      if (!el || !el.getAttribute) return;
      if (el.type === 'range') return; // aralıklar input olayında uygulanır
      if (el.hasAttribute('data-gfx')) applyGfxInput(el);
      else if (el.hasAttribute('data-game')) applyGameInput(el);
    });
    panel.addEventListener('input', function (e) {
      const el = e.target;
      if (!el || !el.getAttribute || el.type !== 'range') return;
      if (el.hasAttribute('data-gfx')) applyGfxInput(el);
      else if (el.getAttribute('data-game') === 'volume') applyGameInput(el);
    });

    panel.querySelectorAll('[data-preset]').forEach(function (b) {
      b.addEventListener('click', function () {
        const p = PRESETS[b.getAttribute('data-preset')];
        if (!p) return;
        if (game.audio && game.audio.unlock) game.audio.unlock();
        if (game.audio && game.audio.click) game.audio.click();
        Object.assign(gfx(), p);
        game.onSettingsChanged();
        syncControls();
      });
    });

    // Panel dışına (karartılmış alana) tıklayınca kapat
    panel.addEventListener('pointerdown', function (e) {
      if (e.target === panel) close();
    });

    syncControls();
  };
})();
