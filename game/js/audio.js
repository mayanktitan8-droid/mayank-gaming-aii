export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.initialized = false;
    this.master = null;
    this.osc1 = null;
    this.osc2 = null;
    this.subOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.screechGain = null;
    this.nitroGain = null;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.45 : 0;
      this.master.connect(this.ctx.destination);

      // Engine synth (2 detuned sawtooth/triangle oscillators + sub-bass rumble)
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 320;
      this.engineFilter.Q.value = 2.5;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.osc1 = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc2 = this.ctx.createOscillator();
      this.osc2.type = 'triangle';
      this.subOsc = this.ctx.createOscillator();
      this.subOsc.type = 'sine';

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.55;

      this.osc1.connect(this.engineFilter);
      this.osc2.connect(this.engineFilter);
      this.subOsc.connect(subGain);
      subGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);

      this.osc1.start();
      this.osc2.start();
      this.subOsc.start();

      // Noise buffer for tire screech & nitro whoosh
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

      // Tire screech
      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      const screechFilter = this.ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1450;
      screechFilter.Q.value = 7;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(screechFilter);
      screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.master);
      screechSrc.start();

      // Nitro whoosh
      const nitroSrc = this.ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilter = this.ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 520;
      nitroFilter.Q.value = 1.4;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.master);
      nitroSrc.start();

      this.initialized = true;
    } catch {
      // Audio unavailable
    }
  }

  setEnabled(val) {
    this.enabled = val;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(val ? 0.45 : 0, this.ctx.currentTime, 0.05);
    }
  }

  update(rpm, throttle, isDrifting, isNitro, engineType = 'V8', paused = false) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;

    if (paused) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.screechGain.gain.setTargetAtTime(0, t, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    let mult = 1.0;
    if (engineType === 'EV') {
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
      mult = 1.8;
    } else if (engineType === 'V12' || engineType === 'V10') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'sawtooth';
      mult = 1.25;
    } else if (engineType === 'V8') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'square';
      mult = 0.85;
    } else {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      mult = 1.05;
    }

    const baseFreq = Math.max(32, (rpm / 60) * mult);
    this.osc1.frequency.setTargetAtTime(baseFreq, t, 0.04);
    this.osc2.frequency.setTargetAtTime(baseFreq * 1.505, t, 0.04);
    this.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.04);

    const filterFreq = 240 + (rpm / 8000) * 1600 + (throttle > 0 ? 350 : 0) + (isNitro ? 500 : 0);
    this.engineFilter.frequency.setTargetAtTime(filterFreq, t, 0.05);

    const engVol = 0.14 + throttle * 0.14 + (rpm / 8500) * 0.10;
    this.engineGain.gain.setTargetAtTime(engVol, t, 0.05);

    this.screechGain.gain.setTargetAtTime(isDrifting ? 0.18 : 0, t, 0.06);
    this.nitroGain.gain.setTargetAtTime(isNitro ? 0.22 : 0, t, 0.06);
  }

  playCrash() {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.22);
    gain.gain.setValueAtTime(0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  playBeep(freq = 660, dur = 0.12) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}
