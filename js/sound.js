// All sound is made on the spot from noise: rumble, wind, roar, the blast and breaking glass.
const RATE = 48000;
export class Sound {
  constructor(on) { this.on = on; this.level = { rumble: 0, wind: 0, roar: 0 }; }
  /** Four seconds of looping noise, made while the app loads so that no click has to wait for it. */
  prepare() {
    if (this.noise) return this.noise; const n = RATE * 4, w = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0, v = 0; i < n; i++) { w[i] = Math.random() * 2 - 1; v = (v + 0.02 * w[i]) / 1.02; b[i] = v * 3.5; }
    for (let i = 0, m = RATE / 10 | 0; i < m; i++) { const k = i / m; for (const d of [w, b]) d[n - m + i] = d[n - m + i] * (1 - k) + d[i] * k; }   // seamless loop
    return this.noise = [w, b];
  }
  /** Browsers only allow sound after a click, so this is called from one. */
  wake() {
    if (!this.on) return;
    if (this.ctx) { this.ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const c = this.ctx = new A(), [white, brown] = this.prepare().map(d => { const q = c.createBuffer(1, d.length, RATE); q.copyToChannel(d, 0); return q; }); this.white = white;
    this.out = c.createGain(); this.out.gain.value = 0.8; const limit = c.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 12; this.tap = limit; this.out.connect(limit).connect(c.destination);
    const loop = (buf, type, f, q, rate = 1) => { const s = c.createBufferSource(), e = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; e.type = type; e.frequency.value = f; e.Q.value = q; g.gain.value = 0; s.connect(e).connect(g).connect(this.out); s.start(); return { g: g.gain, f: e.frequency }; };
    this.voice = { rumble: loop(brown, 'lowpass', 70, 0.8, 0.6), wind: loop(white, 'bandpass', 420, 0.7), roar: loop(brown, 'lowpass', 520, 0.5) };
  }
  toggle(on) { this.on = on; on ? this.wake() : this.ctx?.suspend(); }
  /** Continuous levels, 0..1, followed smoothly. */
  set(levels) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, gust = 0.75 + 0.25 * Math.sin(t * 2.1) * Math.sin(t * 0.83);
    for (const k in this.voice) { const v = Math.min(1.3, levels[k] || 0); this.voice[k].g.setTargetAtTime(v * { rumble: 1.5, wind: 0.5 * gust, roar: 0.9 }[k], t, 0.08); }
    this.voice.wind.f.setTargetAtTime(260 + 700 * Math.min(1.2, levels.wind || 0) * gust, t, 0.1);
  }
  /** The blast. strength 0..1 sets loudness, size 0..1 how deep and long it is. */
  boom(strength, size = 0.5) {
    if (!this.ctx || !this.on || strength < 0.01) return; const c = this.ctx, t = c.currentTime + 0.01, long = 1.2 + 5 * size;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.white; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(2600 * strength + 300, t); f.frequency.exponentialRampToValueAtTime(55, t + long * 0.7);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.2 * strength, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + long); s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + long);
    const o = c.createOscillator(), h = c.createGain(); o.frequency.setValueAtTime(95 - 45 * size, t); o.frequency.exponentialRampToValueAtTime(24, t + long * 0.5); h.gain.setValueAtTime(1.3 * strength, t); h.gain.exponentialRampToValueAtTime(0.0008, t + long * 0.8); o.connect(h).connect(this.out); o.start(t); o.stop(t + long);
  }
  glass(amount) {
    if (!this.ctx || !this.on) return; const c = this.ctx, n = Math.round(14 * amount);
    for (let i = 0; i < n; i++) { const t = c.currentTime + 0.05 + Math.random() ** 2 * 1.6, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.white; f.type = 'bandpass'; f.frequency.value = 2800 + Math.random() * 5200; f.Q.value = 18; g.gain.setValueAtTime(0.5 * amount * Math.random(), t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.09 + Math.random() * 0.25); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 3, 0.4); }
  }
  /** An audio track for recordings, or null. A paused one would keep Safari's recorder waiting for ever. */
  track() { if (!this.on || this.ctx?.state !== 'running') return null; this.stream ??= this.ctx.createMediaStreamDestination(); this.tap.connect(this.stream); return this.stream.stream.getAudioTracks()[0]; }
}
