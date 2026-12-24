/**
 * Fully procedural audio (Web Audio API).
 *
 * There are no .mp3/.ogg files in the project: engine note, tyre scrub, wind,
 * countdown beeps and the ambient menu bed are all synthesised. That keeps the
 * bundle small, avoids licensing, and lets the engine pitch track RPM exactly.
 *
 * The context is only created after a user gesture (mobile autoplay policy).
 */

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volumes = { engine: 0.7, sfx: 0.7, ui: 0.8, music: 0.45 };
    this._engine = null;
    this._music = null;
    this._skidGain = null;
    this._windGain = null;
    this._mutedAll = false;
  }

  init() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch (e) {
      return;
    }

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    this.bus = {
      engine: this.ctx.createGain(),
      sfx: this.ctx.createGain(),
      ui: this.ctx.createGain(),
      music: this.ctx.createGain(),
    };
    for (const k of Object.keys(this.bus)) {
      this.bus[k].gain.value = this.volumes[k];
      this.bus[k].connect(this.master);
    }

    // one shared noise buffer
    const len = Math.floor(this.ctx.sampleRate * 2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    this.ready = true;
    this._buildEngine();
    this._buildWindAndSkid();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(kind, v) {
    this.volumes[kind] = v;
    if (this.bus && this.bus[kind]) {
      this.bus[kind].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
    }
  }

  _noiseSource() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    return src;
  }

  /* ------------------------------- engine ------------------------------- */

  _buildEngine() {
    const ctx = this.ctx;

    // Rich harmonic waveform so the engine does not sound like a test tone.
    const real = new Float32Array(12);
    const imag = new Float32Array(12);
    const amps = [0, 1, 0.55, 0.34, 0.22, 0.15, 0.1, 0.07, 0.05, 0.035, 0.02, 0.012];
    for (let i = 0; i < 12; i++) imag[i] = amps[i];
    const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });

    const oscA = ctx.createOscillator();
    oscA.setPeriodicWave(wave);
    oscA.frequency.value = 60;

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.value = 30;
    oscB.detune.value = -8;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.9;

    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.0;

    // intake / exhaust noise layer
    const noise = this._noiseSource();
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.value = 700;
    nFilter.Q.value = 0.7;
    const nGain = ctx.createGain();
    nGain.gain.value = 0.0;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(oscGain);
    noise.connect(nFilter);
    nFilter.connect(nGain);

    oscGain.connect(this.bus.engine);
    nGain.connect(this.bus.engine);

    oscA.start();
    oscB.start();
    noise.start();

    this._engine = { oscA, oscB, filter, oscGain, nFilter, nGain, noise };
  }

  startEngine() {
    if (!this.ready) return;
    const e = this._engine;
    const t = this.ctx.currentTime;
    // ignition blip
    e.oscGain.gain.cancelScheduledValues(t);
    e.oscGain.gain.setValueAtTime(0.0001, t);
    e.oscGain.gain.linearRampToValueAtTime(0.16, t + 0.06);
    e.oscGain.gain.linearRampToValueAtTime(0.09, t + 0.45);
  }

  stopEngine() {
    if (!this.ready || !this._engine) return;
    const t = this.ctx.currentTime;
    this._engine.oscGain.gain.setTargetAtTime(0.0001, t, 0.06);
    this._engine.nGain.gain.setTargetAtTime(0.0001, t, 0.06);
  }

  /** @param {{rpm:number, throttle:number, speed:number, gear:number}} s */
  updateEngine({ rpm = 0, throttle = 0, speed = 0 }) {
    if (!this.ready || !this._engine) return;
    const e = this._engine;
    const t = this.ctx.currentTime;

    const rpmNorm = Math.max(0, Math.min(1, rpm));
    const f = 34 + rpmNorm * 168;

    e.oscA.frequency.setTargetAtTime(f, t, 0.04);
    e.oscB.frequency.setTargetAtTime(f * 0.5, t, 0.04);
    e.filter.frequency.setTargetAtTime(420 + rpmNorm * 2400 + throttle * 900, t, 0.05);
    e.nFilter.frequency.setTargetAtTime(500 + rpmNorm * 2200, t, 0.06);

    const loud = 0.045 + rpmNorm * 0.075 + throttle * 0.05;
    e.oscGain.gain.setTargetAtTime(loud, t, 0.08);
    e.nGain.gain.setTargetAtTime(0.006 + throttle * 0.03 + rpmNorm * 0.02, t, 0.09);
  }

  /* ---------------------------- wind and skid ---------------------------- */

  _buildWindAndSkid() {
    const ctx = this.ctx;

    const wind = this._noiseSource();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 500;
    this._windGain = ctx.createGain();
    this._windGain.gain.value = 0.0001;
    wind.connect(windFilter);
    windFilter.connect(this._windGain);
    this._windGain.connect(this.bus.sfx);
    wind.start();

    const skid = this._noiseSource();
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 2100;
    skidFilter.Q.value = 2.4;
    this._skidGain = ctx.createGain();
    this._skidGain.gain.value = 0.0001;
    skid.connect(skidFilter);
    skidFilter.connect(this._skidGain);
    this._skidGain.connect(this.bus.sfx);
    skid.start();
  }

  setWind(speedNorm) {
    if (!this.ready) return;
    this._windGain.gain.setTargetAtTime(Math.min(0.13, speedNorm * 0.13), this.ctx.currentTime, 0.15);
  }

  setSkid(amount) {
    if (!this.ready) return;
    this._skidGain.gain.setTargetAtTime(Math.min(0.1, amount * 0.1), this.ctx.currentTime, 0.06);
  }

  /* -------------------------------- one-shots ------------------------------- */

  _blip({ freq = 520, dur = 0.07, type = 'sine', gain = 0.2, bus = 'ui', sweepTo = null }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.bus[bus]);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  click() {
    this._blip({ freq: 660, dur: 0.05, type: 'triangle', gain: 0.14 });
  }
  back() {
    this._blip({ freq: 330, dur: 0.07, type: 'triangle', gain: 0.12 });
  }
  select() {
    this._blip({ freq: 480, dur: 0.06, type: 'sine', gain: 0.14, sweepTo: 880 });
  }
  countdownBeep(go = false) {
    this._blip({
      freq: go ? 880 : 440,
      dur: go ? 0.4 : 0.16,
      type: 'square',
      gain: go ? 0.24 : 0.16,
      bus: 'sfx',
    });
  }
  finish() {
    if (!this.ready) return;
    this._blip({ freq: 660, dur: 0.14, type: 'triangle', gain: 0.2, bus: 'sfx' });
    setTimeout(() => this._blip({ freq: 990, dur: 0.3, type: 'triangle', gain: 0.2, bus: 'sfx' }), 130);
  }

  /* --------------------------------- music -------------------------------- */

  startMusic() {
    if (!this.ready || this._music) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1, t + 2.0);
    g.connect(this.bus.music);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.connect(g);

    const notes = [110, 164.81, 220, 277.18];
    const oscs = notes.map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 === 0 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 6;
      const og = ctx.createGain();
      og.gain.value = 0.055 / (1 + i * 0.5);
      o.connect(og);
      og.connect(filter);
      o.start();
      return o;
    });

    // slow amplitude movement so it does not sound static
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.03;
    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    lfo.start();

    this._music = { g, oscs, lfo, filter };
  }

  stopMusic() {
    if (!this._music) return;
    const { g, oscs, lfo } = this._music;
    const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0.0001, t, 0.3);
    const ref = this._music;
    this._music = null;
    setTimeout(() => {
      oscs.forEach((o) => {
        try { o.stop(); } catch (_) {}
      });
      try { lfo.stop(); } catch (_) {}
      try { ref.g.disconnect(); } catch (_) {}
    }, 900);
  }
}

export const audio = new AudioEngine();
