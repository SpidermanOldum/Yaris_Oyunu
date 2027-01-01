/* NİTRO ROTASI — Fotoğraf Modu (F tuşu veya buton): serbest orbit kamera, saat, hava, FOV, HUD gizleme, PNG indir */
(function () {
  'use strict';
  let game = null, active = false, hudHidden = false;
  let yaw = 0.6, pitch = 0.24, dist = 8.5, fov = 50;
  let dragging = false, lastX = 0, lastY = 0;
  let savedFov = 62, savedState = null, savedTime = null, savedWeather = null;
  const target = new THREE.Vector3();
  const panOff = new THREE.Vector3();

  function el(id) { return document.getElementById(id); }

  function applyCamera() {
    if (!active || !game || !game.player) return;
    const p = game.player;
    const baseY = (p.y || 0) + 1.05;
    target.set(p.x + panOff.x, baseY + panOff.y, p.z + panOff.z);
    const cy = Math.cos(pitch), sy = Math.sin(pitch);
    const cx = Math.sin(yaw) * cy * dist;
    const cz = Math.cos(yaw) * cy * dist;
    const h = Math.max(0.55, sy * dist);
    game.camera.position.set(target.x + cx, target.y + h - 0.5, target.z + cz);
    game.camera.lookAt(target);
    if (Math.abs(game.camera.fov - fov) > 0.05) {
      game.camera.fov = fov;
      game.camera.updateProjectionMatrix();
    }
    game._needsRender = true;
  }

  function enter() {
    if (!game || active || !game.player) return;
    if (game.state === 'MENU' || game.state === 'FINISHED') return;
    active = true;
    hudHidden = false;
    savedState = game.state;
    savedFov = game.camera.fov;
    savedTime = game.settings.timeOfDay;
    savedWeather = game.settings.weather;
    if (game.state !== 'PAUSED') {
      game.prevState = game.state;
      game.state = 'PAUSED';
    }
    yaw = game.player.yaw + 0.58;
    pitch = 0.22;
    dist = 8.4;
    fov = 48;
    panOff.set(0, 0, 0);
    if (game.audio) game.audio.update({ speed: 0, throttle: 0, slip: 0, boosting: false, active: false });
    if (game.hud) {
      game.hud.hideDrift();
      game.hud.setScreen('none');
    }
    document.body.classList.add('photo-mode');
    document.body.classList.remove('photo-hide-ui');
    syncControls();
    applyCamera();
  }

  function exit() {
    if (!active) return;
    active = false;
    dragging = false;
    document.body.classList.remove('photo-mode', 'photo-hide-ui');
    game.camera.fov = savedFov;
    game.camera.updateProjectionMatrix();
    if (savedState === 'PAUSED') {
      if (game.hud) game.hud.setScreen('pause');
    } else {
      game.state = savedState || 'RACING';
      game.prevState = null;
      game.lastTime = performance.now();
    }
    game._needsRender = true;
  }

  function syncControls() {
    const t = el('pm-hour'), w = el('pm-weather'), f = el('pm-fov');
    if (t && game.environment) t.value = String(game.environment.hour.toFixed(1));
    if (w) w.value = game.settings.weather || 'auto';
    if (f) f.value = String(Math.round(fov));
    const to = el('pm-hour-out'), fo = el('pm-fov-out');
    if (to && game.environment) {
      const hr = game.environment.hour;
      to.textContent = String(Math.floor(hr)).padStart(2, '0') + ':' + String(Math.floor((hr % 1) * 60)).padStart(2, '0');
    }
    if (fo) fo.textContent = Math.round(fov) + '°';
  }

  function capture() {
    if (!game || !game.renderer) return;
    const prevUi = document.body.classList.contains('photo-hide-ui');
    document.body.classList.add('photo-hide-ui');
    applyCamera();
    game.render();
    try {
      const dataUrl = game.renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.download = 'nitro-rotasi-' + Date.now() + '.png';
      a.href = dataUrl;
      a.click();
      if (game.hud) game.hud.showCamPill('Fotoğraf indirildi');
    } catch (e) {
      if (game.hud) game.hud.showCamPill('Fotoğraf kaydedilemedi');
    }
    if (!prevUi) document.body.classList.remove('photo-hide-ui');
  }

  function init(g) {
    game = g;
    const canvas = game.renderer && game.renderer.domElement;
    if (canvas) {
      canvas.addEventListener('pointerdown', e => {
        if (!active) return;
        dragging = true; lastX = e.clientX; lastY = e.clientY;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      });
      canvas.addEventListener('pointermove', e => {
        if (!active || !dragging) return;
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        yaw -= dx * 0.0065;
        pitch = Math.max(0.03, Math.min(1.22, pitch + dy * 0.0055));
        applyCamera();
      });
      const stopDrag = () => { dragging = false; };
      canvas.addEventListener('pointerup', stopDrag);
      canvas.addEventListener('pointercancel', stopDrag);
      canvas.addEventListener('wheel', e => {
        if (!active) return;
        e.preventDefault();
        dist = Math.max(3.2, Math.min(28, dist + e.deltaY * 0.01));
        applyCamera();
      }, { passive: false });
    }

    const bind = (id, fn) => { const n = el(id); if (n) n.addEventListener('click', fn); };
    bind('btn-photo-hud', () => active ? exit() : enter());
    bind('btn-photo-pause', enter);
    bind('pm-exit', exit);
    bind('pm-shot', capture);
    bind('pm-ui', () => {
      hudHidden = !hudHidden;
      document.body.classList.toggle('photo-hide-ui', hudHidden);
    });
    const pmHour = el('pm-hour');
    if (pmHour) pmHour.addEventListener('input', () => {
      if (!game.environment) return;
      const v = Number(pmHour.value);
      game.settings.timeOfDay = 'cycle';
      game.environment.hour = v;
      game.environment.update(0);
      syncControls();
      applyCamera();
    });
    const pmWeather = el('pm-weather');
    if (pmWeather) pmWeather.addEventListener('change', () => {
      if (!game.environment) return;
      game.environment.setWeather(pmWeather.value);
      applyCamera();
    });
    const pmFov = el('pm-fov');
    if (pmFov) pmFov.addEventListener('input', () => {
      fov = Number(pmFov.value);
      syncControls();
      applyCamera();
    });

    document.addEventListener('keydown', e => {
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.code === 'KeyF' && !e.repeat) {
        if (active) exit();
        else enter();
        e.preventDefault(); e.stopPropagation();
        return;
      }
      if (!active) return;
      if (e.code === 'Escape') { exit(); e.preventDefault(); e.stopPropagation(); return; }
      if (e.code === 'KeyH') { hudHidden = !hudHidden; document.body.classList.toggle('photo-hide-ui', hudHidden); return; }
      const step = 0.55;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      if (e.code === 'KeyW' || e.code === 'ArrowUp') { panOff.x += fx * step; panOff.z += fz * step; applyCamera(); }
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') { panOff.x -= fx * step; panOff.z -= fz * step; applyCamera(); }
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') { panOff.x += rx * step; panOff.z += rz * step; applyCamera(); }
      else if (e.code === 'KeyA' || e.code === 'ArrowLeft') { panOff.x -= rx * step; panOff.z -= rz * step; applyCamera(); }
      else if (e.code === 'KeyQ') { panOff.y = Math.max(-0.5, panOff.y - 0.35); applyCamera(); }
      else if (e.code === 'KeyE') { panOff.y = Math.min(8, panOff.y + 0.35); applyCamera(); }
    }, true);
  }

  NR.PhotoMode = { init: init, enter: enter, exit: exit, isActive: () => active, applyCamera: applyCamera };
})();
