/* NİTRO ROTASI — Kariyer Kredi (CR) Sistemi ve Canlı 3B Garaj Özelleştirme */
(function () {
  'use strict';
  const SAVE_KEY = 'nr33_career_v1';

  const PAINTS = [
    { id: 'stock',  name: 'Fabrika',         hex: null,     cost: 0 },
    { id: 'red',    name: 'Ateş Kırmızı',    hex: 0xe8323c, cost: 0 },
    { id: 'orange', name: 'Sinyal Turuncu',  hex: 0xf06428, cost: 0 },
    { id: 'cobalt', name: 'Kobalt Mavi',     hex: 0x1e6de8, cost: 250 },
    { id: 'black',  name: 'Mat Karbon',      hex: 0x181e26, cost: 350 },
    { id: 'white',  name: 'İnci Beyaz',      hex: 0xedf1f5, cost: 300 },
    { id: 'jade',   name: 'Zümrüt Yeşil',    hex: 0x14b88a, cost: 400 },
    { id: 'gold',   name: 'Yarış Altını',    hex: 0xf2ba2e, cost: 600 },
    { id: 'violet', name: 'Gece Moru',       hex: 0x7c3ae6, cost: 500 }
  ];

  const NITROS = [
    { id: 'cyan',   name: 'Plazma Mavi',   css: '#2ec8ff', cost: 0 },
    { id: 'orange', name: 'Alev Turuncu',  css: '#ff7b28', cost: 0 },
    { id: 'violet', name: 'Mor Plazma',    css: '#b85cff', cost: 300 },
    { id: 'green',  name: 'Asit Yeşili',   css: '#38f28c', cost: 350 },
    { id: 'white',  name: 'Saf Beyaz',     css: '#e6f2ff', cost: 450 }
  ];

  const LIGHTS = [
    { id: 'warm',  name: 'Sıcak Halojen', hex: 0xfff4e0, beam: 0xfff1d4, cost: 0 },
    { id: 'xenon', name: 'Beyaz Xenon',   hex: 0xf2f8ff, beam: 0xe6f2ff, cost: 200 },
    { id: 'ice',   name: 'Buz Mavisi',    hex: 0x9ee4ff, beam: 0x8cdbff, cost: 350 },
    { id: 'gold',  name: 'GT Sarısı',     hex: 0xffd56a, beam: 0xffcc52, cost: 300 }
  ];

  function defaultState() {
    return {
      credits: 1500,
      owned: {
        paint: ['stock', 'red', 'orange'],
        nitro: ['cyan', 'orange'],
        light: ['warm']
      },
      equipped: { paint: 'stock', nitro: 'cyan', light: 'warm' }
    };
  }

  let state = defaultState();
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (raw && typeof raw.credits === 'number') {
        state.credits = Math.max(0, Math.round(raw.credits));
        if (raw.owned) {
          for (const k of ['paint', 'nitro', 'light']) {
            if (Array.isArray(raw.owned[k])) state.owned[k] = raw.owned[k];
          }
        }
        if (raw.equipped) Object.assign(state.equipped, raw.equipped);
      }
    } catch (e) { /* yok say */ }
  }
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* yok say */ }
  }
  load();

  let gameRef = null;

  function addCredits(amount, reason) {
    amount = Math.round(amount || 0);
    if (amount === 0) return;
    state.credits = Math.max(0, state.credits + amount);
    save();
    updateBalanceUI();
    if (gameRef && gameRef.hud && reason && amount > 0) {
      gameRef.hud.showCamPill(reason + ' · +' + amount + ' CR');
    }
    if (gameRef && gameRef.audio && amount > 0 && gameRef.audio.cashChime) gameRef.audio.cashChime();
  }

  function applyToCar(car) {
    if (!car || !car.visual) return;
    const v = car.visual;
    // Gövde boyası
    const paintDef = PAINTS.find(p => p.id === state.equipped.paint) || PAINTS[0];
    if (v.paintMat && v.paintMat.color) {
      if (v._basePaintHex === undefined) v._basePaintHex = v.paintMat.color.getHex();
      v.paintMat.color.setHex(paintDef.hex !== null ? paintDef.hex : v._basePaintHex);
      if (paintDef.id === 'black') { v.paintMat.roughness = 0.42; v.paintMat.metalness = 0.65; }
      v.paintMat.needsUpdate = true;
    }
    // Nitro alev rengi
    if (NR.nitroFx && NR.nitroFx.setColor) NR.nitroFx.setColor(v, state.equipped.nitro);
    // Far rengi
    const lt = LIGHTS.find(l => l.id === state.equipped.light) || LIGHTS[0];
    if (v.headLight) v.headLight.color.setHex(lt.hex);
    if (v.headLightR) v.headLightR.color.setHex(lt.hex);
    if (v.headGlow && v.headGlow.material) v.headGlow.material.color.setHex(lt.hex);
    if (v.lightPool && v.lightPool.material) v.lightPool.material.color.setHex(lt.hex);
    if (v.headBeams) {
      for (const bm of v.headBeams) {
        if (bm.material && bm.material.uniforms && bm.material.uniforms.uColor) bm.material.uniforms.uColor.value.setHex(lt.beam);
      }
    }
  }

  function updateBalanceUI() {
    document.querySelectorAll('[data-credits]').forEach(el => {
      el.textContent = state.credits.toLocaleString('tr-TR') + ' CR';
    });
  }

  function buildGroup(containerId, items, cat, swatchFn) {
    const box = document.getElementById(containerId);
    if (!box) return;
    box.innerHTML = '';
    for (const it of items) {
      const owned = state.owned[cat].includes(it.id);
      const eq = state.equipped[cat] === it.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'g-swatch' + (eq ? ' active' : '') + (owned ? '' : ' locked');
      btn.innerHTML = '<span class="g-dot" style="background:' + swatchFn(it) + '"></span>'
        + '<span class="g-name">' + it.name + '</span>'
        + '<span class="g-cost">' + (eq ? 'Seçili' : owned ? 'Tak' : it.cost + ' CR') + '</span>';
      btn.addEventListener('click', function () {
        if (!owned) {
          if (state.credits < it.cost) {
            if (gameRef && gameRef.hud) gameRef.hud.showCamPill('Yetersiz kredi: ' + it.cost + ' CR gerekli');
            return;
          }
          state.credits -= it.cost;
          state.owned[cat].push(it.id);
          if (gameRef && gameRef.audio && gameRef.audio.cashChime) gameRef.audio.cashChime();
        }
        state.equipped[cat] = it.id;
        save();
        if (gameRef && gameRef.player) applyToCar(gameRef.player);
        if (gameRef) gameRef._needsRender = true;
        renderGarageUI();
      });
      box.appendChild(btn);
    }
  }

  function renderGarageUI() {
    updateBalanceUI();
    buildGroup('garage-paints', PAINTS, 'paint', p => p.hex === null ? 'linear-gradient(135deg,#e8323c,#3b6fd8)' : '#' + p.hex.toString(16).padStart(6, '0'));
    buildGroup('garage-nitros', NITROS, 'nitro', n => n.css);
    buildGroup('garage-lights', LIGHTS, 'light', l => '#' + l.hex.toString(16).padStart(6, '0'));
  }

  function openGarage() {
    const el = document.getElementById('screen-garage');
    if (!el) return;
    renderGarageUI();
    el.classList.add('active');
    document.body.classList.add('garage-open');
    if (gameRef) gameRef._needsRender = true;
  }

  function closeGarage() {
    const el = document.getElementById('screen-garage');
    if (!el) return;
    el.classList.remove('active');
    document.body.classList.remove('garage-open');
  }

  function init(game) {
    gameRef = game;
    updateBalanceUI();
    renderGarageUI();
    const bOpen = document.getElementById('btn-garage-menu');
    const bPause = document.getElementById('btn-garage-pause');
    const bClose = document.getElementById('btn-garage-close');
    const panel = document.getElementById('screen-garage');
    if (bOpen) bOpen.addEventListener('click', openGarage);
    if (bPause) bPause.addEventListener('click', openGarage);
    if (bClose) bClose.addEventListener('click', closeGarage);
    if (panel) panel.addEventListener('pointerdown', e => { if (e.target === panel) closeGarage(); });
    document.addEventListener('keydown', e => {
      if (panel && panel.classList.contains('active') && e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation(); closeGarage();
      }
    });
    if (game.player) applyToCar(game.player);
  }

  NR.Garage = {
    init: init,
    applyToCar: applyToCar,
    addCredits: addCredits,
    getCredits: () => state.credits,
    getState: () => state,
    open: openGarage,
    close: closeGarage
  };
})();
