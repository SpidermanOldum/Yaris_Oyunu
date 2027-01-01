/* NİTRO ROTASI — gamepad (kol) desteği: standart eşleme, analizli gaz/fren, titreşim */
(function () {
  'use strict';
  const U = NR.U;
  const DEAD = 0.14;
  const DEFAULT_STATUS = 'Gamepad: bağlı değil — kol takınca otomatik tanınır (sol çubuk direksiyon, RT gaz, LT fren, A/RB nitro, X/LB el freni, Y yol, B kamera, Start duraklat).';

  function curve(v) {
    const a = Math.abs(v);
    if (!isFinite(a) || a <= DEAD) return 0;
    const n = Math.min(1, (a - DEAD) / (1 - DEAD));
    return Math.sign(v) * Math.pow(n, 1.35);
  }

  class GamepadInput {
    constructor(game) {
      this.game = game;
      this.connected = false;
      this.name = '';
      this.index = -1;
      this.state = { steer: 0, throttle: 0, brake: 0, nitro: false, handbrake: false };
      this.pressed = {};
      this._scan = 0;
      this._rumbleAt = 0;
      this.statusEl = document.getElementById('pad-status');
      this._onPadChange = this._onPadChange.bind(this);
      window.addEventListener('gamepadconnected', this._onPadChange);
      window.addEventListener('gamepaddisconnected', this._onPadChange);
    }

    _onPadChange() {
      // Durum temizliği poll() içinde yapılır; burada yalnızca taramayı zorla.
      this._scan = 0;
    }

    _setStatus() {
      const el = this.statusEl;
      document.body.classList.toggle('has-gamepad', this.connected);
      if (el) {
        const text = this.connected
          ? 'Gamepad bağlı: ' + this.name + ' — Sol çubuk: direksiyon · RT: gaz · LT: fren · A/RB: nitro · X/LB: el freni · B: kamera · Y: yola dön · Start: duraklat'
          : DEFAULT_STATUS;
        if (el.textContent !== text) el.textContent = text;
      }
    }

    _find() {
      let pads = null;
      try { pads = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { pads = null; }
      if (!pads) return null;
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected !== false) return p;
      }
      return null;
    }

    _btn(gp, i) {
      const b = gp.buttons && gp.buttons[i];
      if (!b) return { down: false, value: 0 };
      const val = typeof b.value === 'number' ? b.value : (b.pressed ? 1 : 0);
      return { down: !!b.pressed || val > 0.5, value: U.clamp(val, 0, 1) };
    }

    _edge(name, down) {
      const was = !!this.pressed[name];
      this.pressed[name] = down;
      return down && !was;
    }

    _zero() {
      this.state.steer = 0; this.state.throttle = 0; this.state.brake = 0;
      this.state.nitro = false; this.state.handbrake = false;
    }

    poll(dt) {
      if (!this.connected) {
        this._scan -= dt;
        if (this._scan > 0) return;
        this._scan = 0.2;
      }
      const gp = this._find();
      if (!gp) {
        if (this.connected) {
          this.connected = false; this.index = -1; this.name = '';
          this._zero(); this.pressed = {};
          this._setStatus();
        }
        return;
      }
      if (!this.connected || gp.index !== this.index) {
        this.connected = true;
        this.index = typeof gp.index === 'number' ? gp.index : 0;
        const id = String(gp.id || 'Gamepad');
        this.name = id.length > 40 ? id.slice(0, 40).trim() + '…' : id;
        this.pressed = {};
        this._setStatus();
      }

      const axes = gp.axes || [];
      let steer = curve(axes[0] || 0);
      const dl = this._btn(gp, 14), dr = this._btn(gp, 15);
      if (steer === 0) steer = (dr.down ? 1 : 0) - (dl.down ? 1 : 0);
      const rt = this._btn(gp, 7), lt = this._btn(gp, 6);
      const du = this._btn(gp, 12), dd = this._btn(gp, 13);
      let throttle = rt.value > 0.05 ? rt.value : 0;
      let brake = lt.value > 0.05 ? lt.value : 0;
      if (throttle === 0 && du.down) throttle = 1;
      if (brake === 0 && dd.down) brake = 1;
      const a = this._btn(gp, 0), rb = this._btn(gp, 5);
      const x = this._btn(gp, 2), lb = this._btn(gp, 4);
      const b = this._btn(gp, 1), y = this._btn(gp, 3);
      const start = this._btn(gp, 9), back = this._btn(gp, 8);

      const s = this.state;
      s.steer = U.clamp(steer, -1, 1);
      s.throttle = U.clamp(throttle, 0, 1);
      s.brake = U.clamp(brake, 0, 1);
      s.nitro = a.down || rb.down;
      s.handbrake = x.down || lb.down;

      const g = this.game, st = g.state;
      const startEdge = this._edge('start', start.down);
      const aEdge = this._edge('a', a.down);
      const bEdge = this._edge('b', b.down);
      const yEdge = this._edge('y', y.down);
      const backEdge = this._edge('back', back.down);

      if (st === 'MENU') {
        if ((startEdge || aEdge) && !g.worldBusy) { g.audio.unlock(); g.startSelected(); }
      } else if (st === 'PAUSED') {
        if (startEdge || aEdge) g.resume();
      } else if (st === 'RACING' || st === 'COUNTDOWN') {
        if (startEdge) { g.audio.click(); g.togglePause(); }
        else if (bEdge) g.cycleCamera();
        else if (yEdge && st === 'RACING') g.resetPlayerToTrack();
      } else if (st === 'FINISHED' && g.resultsShown) {
        if (startEdge || aEdge) { g.audio.unlock(); g.startRace(); }
      }
      if (backEdge) { g.audio.unlock(); g.toggleMute(); }
    }

    rumble(strong, weak, ms) {
      if (!this.connected) return;
      let gp = null;
      try {
        const pads = navigator.getGamepads ? navigator.getGamepads() : null;
        gp = pads ? pads[this.index] : null;
      } catch (e) { gp = null; }
      if (!gp || !gp.vibrationActuator) return;
      const act = gp.vibrationActuator;
      if (typeof act.playEffect !== 'function') return;
      const now = performance.now();
      if (now - this._rumbleAt < 60) return;
      this._rumbleAt = now;
      try {
        const res = act.playEffect('dual-rumble', {
          startDelay: 0, duration: Math.max(40, ms || 120),
          strongMagnitude: U.clamp(strong || 0, 0, 1), weakMagnitude: U.clamp(weak || 0, 0, 1)
        });
        if (res && res.catch) res.catch(function () {});
      } catch (e) { /* titreşim desteklenmiyorsa yok say */ }
    }
  }

  NR.GamepadInput = GamepadInput;
})();
