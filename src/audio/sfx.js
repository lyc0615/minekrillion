// Pure Web Audio API 8-bit sound synthesizer (zero external audio files).
const MUTE_KEY = 'minekrillion_muted';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(flag) {
    this.muted = !!flag;
    localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
  }

  toggle() {
    this.setMuted(!this.muted);
    if (!this.muted) this.click();
    return this.muted;
  }

  tone(freq, dur = 0.08, { type = 'square', gain = 0.06, slideTo = null, delay = 0 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
    }
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  click() {
    this.tone(520, 0.04, { type: 'square', gain: 0.04, slideTo: 660 });
  }

  pass(tier = 'plankton') {
    const pitchMap = {
      plankton: [330, 440],
      tooclever: [370, 494],
      schooler: [440, 587],
      rare: [523, 659, 784],
      deepcut: [587, 740, 988],
      krillion: [523, 659, 784, 1047, 1319]
    };
    const notes = pitchMap[tier] || pitchMap.plankton;
    notes.forEach((f, i) => {
      this.tone(f, tier === 'krillion' ? 0.14 : 0.075, {
        type: tier === 'krillion' || tier === 'deepcut' ? 'triangle' : 'square',
        gain: tier === 'krillion' ? 0.08 : 0.055,
        delay: i * 0.055
      });
    });
  }

  wrong() {
    this.tone(185, 0.12, { type: 'sawtooth', gain: 0.05, slideTo: 130 });
    this.tone(140, 0.14, { type: 'sawtooth', gain: 0.045, slideTo: 105, delay: 0.07 });
  }

  puff(stage = 1) {
    const base = stage === 2 ? 260 : 190;
    this.tone(base, 0.1, { type: 'triangle', gain: 0.05, slideTo: base * 1.45 });
  }

  pop() {
    // Low boom + quick bubble burst noise
    this.tone(150, 0.34, { type: 'sawtooth', gain: 0.12, slideTo: 36 });
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bufferSize = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.075));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    noise.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    noise.start();
  }

  heart() {
    [523, 659, 784, 1047].forEach((f, i) => {
      this.tone(f, 0.12, { type: 'triangle', gain: 0.075, delay: i * 0.07 });
    });
  }

  tick(urgent = false) {
    this.tone(urgent ? 920 : 620, 0.03, { type: 'square', gain: urgent ? 0.04 : 0.025 });
  }

  win() {
    [523, 659, 784, 659, 784, 1047].forEach((f, i) => {
      this.tone(f, i === 5 ? 0.38 : 0.12, { type: 'square', gain: 0.06, delay: i * 0.095 });
    });
  }
}

export const sfx = new SoundEngine();
