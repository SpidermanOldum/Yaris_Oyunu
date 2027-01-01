/* NİTRO ROTASI — WebAudio ile sentezlenen motor, lastik ve arayüz sesleri */
(function () {
  'use strict';
  const U = NR.U;

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.ready = false;
      this.muted = false;
      this.volume = 0.5;
      this.lastGear = 1;
    }

    _makeNoise(ctx, seconds) {
      const len = Math.floor(ctx.sampleRate * seconds);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    }

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        const ctx = new AC();
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(ctx.destination);

        const noiseBuf = this._makeNoise(ctx, 2);
        this.noiseBuf = noiseBuf;

        // Motor: iki testere + bir kare alt oktav, alçak geçiren filtre
        this.engFilter = ctx.createBiquadFilter();
        this.engFilter.type = 'lowpass';
        this.engFilter.frequency.value = 520;
        this.engFilter.Q.value = 1.1;
        this.engGain = ctx.createGain();
        this.engGain.gain.value = 0;
        this.engFilter.connect(this.engGain);
        this.engGain.connect(this.master);

        const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 58;
        const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 29;
        const o3 = ctx.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = 60; o3.detune.value = 12;
        const g1 = ctx.createGain(); g1.gain.value = 0.5;
        const g2 = ctx.createGain(); g2.gain.value = 0.22;
        const g3 = ctx.createGain(); g3.gain.value = 0.3;
        o1.connect(g1); g1.connect(this.engFilter);
        o2.connect(g2); g2.connect(this.engFilter);
        o3.connect(g3); g3.connect(this.engFilter);
        o1.start(); o2.start(); o3.start();
        this.engOscs = [o1, o2, o3];

        // Rüzgâr
        const windSrc = ctx.createBufferSource(); windSrc.buffer = noiseBuf; windSrc.loop = true;
        this.windFilter = ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 650; this.windFilter.Q.value = 0.6;
        this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
        windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
        windSrc.start();

        // Lastik cıyaklaması
        const sqSrc = ctx.createBufferSource(); sqSrc.buffer = noiseBuf; sqSrc.loop = true;
        const sqFilter = ctx.createBiquadFilter();
        sqFilter.type = 'bandpass'; sqFilter.frequency.value = 2100; sqFilter.Q.value = 5.5;
        this.sqGain = ctx.createGain(); this.sqGain.gain.value = 0;
        sqSrc.connect(sqFilter); sqFilter.connect(this.sqGain); this.sqGain.connect(this.master);
        sqSrc.start();

        // Nitro tıslaması
        const nsSrc = ctx.createBufferSource(); nsSrc.buffer = noiseBuf; nsSrc.loop = true;
        const nsFilter = ctx.createBiquadFilter();
        nsFilter.type = 'highpass'; nsFilter.frequency.value = 2600;
        this.nitroGain = ctx.createGain(); this.nitroGain.gain.value = 0;
        nsSrc.connect(nsFilter); nsFilter.connect(this.nitroGain); this.nitroGain.connect(this.master);
        nsSrc.start();

        const rainSrc = ctx.createBufferSource(); rainSrc.buffer = noiseBuf; rainSrc.loop = true;
        const rainFilter = ctx.createBiquadFilter(); rainFilter.type = 'lowpass'; rainFilter.frequency.value = 3200;
        this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
        rainSrc.connect(rainFilter); rainFilter.connect(this.rainGain); this.rainGain.connect(this.master); rainSrc.start();
        const roadSrc = ctx.createBufferSource(); roadSrc.buffer = noiseBuf; roadSrc.loop = true;
        this.roadFilter = ctx.createBiquadFilter(); this.roadFilter.type = 'bandpass'; this.roadFilter.frequency.value = 220;
        this.roadGain = ctx.createGain(); this.roadGain.gain.value = 0;
        roadSrc.connect(this.roadFilter); this.roadFilter.connect(this.roadGain); this.roadGain.connect(this.master); roadSrc.start();

        // Kısa şehir/bina yankısı (delay feedback)
        this.echoDelay = ctx.createDelay(0.35);
        this.echoDelay.delayTime.value = 0.13;
        this.echoFb = ctx.createGain(); this.echoFb.gain.value = 0.24;
        this.echoWet = ctx.createGain(); this.echoWet.gain.value = 0;
        this.echoFilter = ctx.createBiquadFilter(); this.echoFilter.type = 'lowpass'; this.echoFilter.frequency.value = 1800;
        this.engGain.connect(this.echoDelay);
        this.echoDelay.connect(this.echoFilter);
        this.echoFilter.connect(this.echoFb);
        this.echoFb.connect(this.echoDelay);
        this.echoFilter.connect(this.echoWet);
        this.echoWet.connect(this.master);

        // Polis sireni (uzaklığa göre yumuşak çifte frekans)
        this.sirenOsc = ctx.createOscillator(); this.sirenOsc.type = 'sawtooth'; this.sirenOsc.frequency.value = 660;
        this.sirenFilter = ctx.createBiquadFilter(); this.sirenFilter.type = 'bandpass'; this.sirenFilter.frequency.value = 920; this.sirenFilter.Q.value = 1.6;
        this.sirenGain = ctx.createGain(); this.sirenGain.gain.value = 0;
        this.sirenOsc.connect(this.sirenFilter); this.sirenFilter.connect(this.sirenGain); this.sirenGain.connect(this.master);
        this.sirenOsc.start();
        this.ready = true;
      } catch (e) {
        console.warn('Ses başlatılamadı:', e);
        this.ready = false;
      }
    }

    unlock() {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.ready && this.master) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
      }
    }

    setVolume(v) {
      this.volume = v;
      if (this.ready && this.master && !this.muted) {
        this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
      }
    }

    // p: {speed, throttle, slip, boosting, active}
    update(p) {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      const speed = p.speed || 0;
      const throttle = U.clamp(p.throttle || 0, 0, 1);
      const kmh = Math.abs(speed) * 3.6;
      const gear = p.gear || 1;
      const rpm = U.clamp(((p.rpm || 900) - 900) / 6700, 0, 1);
      const active = !!p.active;
      if (!active) { this.silenceTraffic(); this.updateWeather(0, 0, false); }
      // Dururken gaz vermek de devri yükseltsin (kalkış öncesi heyecan)
      const rev = active ? (Math.abs(speed) < 1 ? throttle * 0.72 : Math.max(0.16, rpm)) : 0;
      const freq = 46 + rev * 128;

      this.engOscs[0].frequency.setTargetAtTime(freq, t, 0.045);
      this.engOscs[1].frequency.setTargetAtTime(freq * 0.5, t, 0.045);
      this.engOscs[2].frequency.setTargetAtTime(freq * 1.008 + 1.2, t, 0.045);
      this.engFilter.frequency.setTargetAtTime(360 + rev * 1500 + throttle * 650, t, 0.06);
      const vol = active && p.fuel !== 0 ? (0.032 + throttle * 0.05 + rev * 0.02) : 0;
      this.roadGain.gain.setTargetAtTime(active ? Math.min(0.14, speed * 0.0015) * (p.surface ? 1.5 : 0.7) : 0, t, 0.1);
      this.roadFilter.frequency.setTargetAtTime(p.surface === 3 ? 900 : p.surface ? 480 : 180, t, 0.1);
      this.engGain.gain.setTargetAtTime(vol, t, 0.09);

      const sf = U.clamp(speed / 80, 0, 1);
      this.windGain.gain.setTargetAtTime(active ? sf * sf * 0.21 + (this.weatherWind || 0) * 0.06 : 0, t, 0.14);
      this.windFilter.frequency.setTargetAtTime(480 + sf * 920, t, 0.14);

      const slip = p.slip || 0;
      const squeal = active ? U.clamp((slip - 1.6) / 6.5, 0, 1) * (0.045 + sf * 0.075) : 0;
      this.sqGain.gain.setTargetAtTime(squeal, t, 0.07);
      this.nitroGain.gain.setTargetAtTime(active && p.boosting ? 0.115 : 0, t, 0.07);

      if (this.echoWet) this.echoWet.gain.setTargetAtTime(active ? (p.echo || 0) * 0.22 : 0, t, 0.25);

      if (active && gear > this.lastGear && kmh > 10) {
        this.shiftPop(throttle);
      }
      // Toprak/çimen yüzeyinde ara sıra hafif taş/çakıl çıtırtısı
      if (active && (p.surface === 1 || p.surface === 2 || p.surface === 4) && kmh > 25 && Math.random() < 0.06) {
        this._noise(0.045, 0.028, 'highpass', 1800, 1.2);
      }
      this.lastGear = gear;
    }

    shiftPop(throttle) {
      if (!this.ready) return;
      this._tone(165, 0.075, 'triangle', 0.055, 0, 92);
      if (throttle > 0.35) {
        // Turbo blow-off + hafif egzoz patlaması
        this._noise(0.16, 0.055, 'bandpass', 2400, 2.2, 1100);
        this._noise(0.08, 0.085, 'lowpass', 420, 0.8, 120);
      }
    }

    updateSiren(active, distance) {
      if (!this.ready || !this.sirenGain) return;
      const t = this.ctx.currentTime;
      if (!active) { this.sirenGain.gain.setTargetAtTime(0, t, 0.12); return; }
      const wave = 0.5 + 0.5 * Math.sin(t * 7.2);
      const freq = 640 + wave * 340;
      const att = U.clamp(1 - (distance || 0) / 170, 0.08, 1);
      this.sirenOsc.frequency.setTargetAtTime(freq, t, 0.03);
      this.sirenGain.gain.setTargetAtTime(0.052 * att, t, 0.08);
    }

    launchBoost() {
      this._tone(240, 0.22, 'sawtooth', 0.10, 0, 620);
      this._noise(0.32, 0.11, 'bandpass', 1200, 1.2, 2800);
    }

    cashChime() {
      this._tone(987.77, 0.09, 'sine', 0.11, 0);
      this._tone(1318.51, 0.16, 'sine', 0.11, 0.07);
    }

    updateWeather(rain, wind, active) {
      if (!this.ready) return;
      this.weatherWind = active ? wind : 0;
      this.rainGain.gain.setTargetAtTime(active ? rain * 0.14 : 0, this.ctx.currentTime, 0.3);
    }

    thunder() {
      this._noise(2.4, 0.24, 'lowpass', 160, 0.5, 45);
    }

    trafficVoice(id, x, z, speed, camera, dt) {
      if (!this.ready) return;
      if (!this.trafficVoices) this.trafficVoices = new Map();
      let v = this.trafficVoices.get(id);
      const distance = Math.hypot(x - camera.position.x, z - camera.position.z);
      if (!v && distance > 65) return;
      if (!v) {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain(), p = this.ctx.createPanner();
        o.type = 'sawtooth'; g.gain.value = 0;
        p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 4; p.maxDistance = 100; p.rolloffFactor = 1.4;
        o.connect(g); g.connect(p); p.connect(this.master); o.start();
        v = { o: o, g: g, p: p }; this.trafficVoices.set(id, v);
      }
      const t = this.ctx.currentTime;
      v.o.frequency.setTargetAtTime(35 + speed * 2.2, t, 0.1);
      v.g.gain.setTargetAtTime(distance < 65 && dt > 0 ? 0.018 : 0, t, 0.1);
      v.p.positionX.setValueAtTime(x, t); v.p.positionY.setValueAtTime(0.5, t); v.p.positionZ.setValueAtTime(z, t);
      const listener = this.ctx.listener, forward = new THREE.Vector3(); camera.getWorldDirection(forward);
      listener.positionX.setValueAtTime(camera.position.x, t); listener.positionY.setValueAtTime(camera.position.y, t); listener.positionZ.setValueAtTime(camera.position.z, t);
      listener.forwardX.setValueAtTime(forward.x, t); listener.forwardY.setValueAtTime(forward.y, t); listener.forwardZ.setValueAtTime(forward.z, t);
      listener.upX.setValueAtTime(0, t); listener.upY.setValueAtTime(1, t); listener.upZ.setValueAtTime(0, t);
    }

    silenceTraffic() {
      if (this.trafficVoices) for (const v of this.trafficVoices.values()) v.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }

    _tone(freq, dur, type, vol, when, slideTo) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime + (when || 0);
      const o = ctx.createOscillator();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(Math.max(20, freq), t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.15), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.05);
    }

    _noise(dur, vol, type, freq, q, slideTo) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = type || 'lowpass';
      f.frequency.setValueAtTime(freq || 800, t);
      if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t + dur);
      f.Q.value = q || 1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.0002, vol || 0.15), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t, Math.random() * 1.2); src.stop(t + dur + 0.05);
    }

    beepCount() {
      this._tone(440, 0.16, 'triangle', 0.2, 0);
      this._tone(880, 0.16, 'sine', 0.07, 0);
    }

    beepGo() {
      this._tone(880, 0.5, 'triangle', 0.24, 0);
      this._tone(1320, 0.5, 'sine', 0.1, 0);
      this._noise(0.35, 0.06, 'bandpass', 1400, 1.5);
    }

    click() { this._tone(620, 0.05, 'sine', 0.08, 0); }

    lapChime() {
      this._tone(880, 0.11, 'sine', 0.17, 0);
      this._tone(1174.66, 0.2, 'sine', 0.16, 0.095);
    }

    bestLap() {
      this._tone(1046.5, 0.1, 'triangle', 0.16, 0);
      this._tone(1318.5, 0.1, 'triangle', 0.16, 0.09);
      this._tone(1568, 0.26, 'triangle', 0.18, 0.18);
    }

    finalLap() {
      this._tone(659.25, 0.12, 'square', 0.07, 0);
      this._tone(659.25, 0.12, 'square', 0.07, 0.17);
      this._tone(880, 0.3, 'square', 0.08, 0.34);
    }

    crash(intensity) {
      const i = U.clamp(intensity || 5, 1, 30);
      this._noise(0.28, U.clamp(0.07 + i * 0.012, 0.08, 0.3), 'lowpass', 520, 0.8, 140);
      this._tone(88, 0.3, 'sine', U.clamp(0.1 + i * 0.01, 0.12, 0.32), 0, 36);
    }

    bump() {
      this._noise(0.16, 0.13, 'lowpass', 420, 1.0, 160);
      this._tone(95, 0.16, 'sine', 0.12, 0, 55);
    }

    boostStart() {
      this._noise(0.55, 0.14, 'bandpass', 500, 1.2, 3600);
    }

    fanfare(win) {
      const base = win ? [523.25, 659.25, 783.99, 1046.5] : [440, 523.25, 659.25, 880];
      for (let i = 0; i < base.length; i++) {
        this._tone(base[i], 0.3, 'triangle', 0.17, i * 0.13);
        this._tone(base[i] * 2, 0.22, 'sine', 0.06, i * 0.13);
      }
      this._tone(base[0] / 2, 0.8, 'sine', 0.12, 0.5);
      this._tone(base[3], 0.9, 'triangle', 0.14, 0.52);
    }
  }

  NR.AudioEngine = AudioEngine;
})();
