/**
 * Real-time waveform renderer.
 *
 * Draws only samples that were actually emitted by the analysis engine
 * (baseline-removed optical intensity of the fingertip region). There is no
 * synthetic or decorative animation: with no signal the canvas stays flat.
 */

const WINDOW_SEC = 8;
const MAX_SAMPLES = 1200;

export class Waveform {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.samples = [];
    this.raf = null;
    this.lastDrawnAt = 0;
    this.dirty = true;
    this.resize();
    this.onResize = () => { this.resize(); this.dirty = true; };
    window.addEventListener('resize', this.onResize);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round((rect.width || this.canvas.clientWidth || 320) * dpr));
    const height = Math.max(1, Math.round((rect.height || 120) * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.dpr = dpr;
  }

  push(value, timeMs = performance.now()) {
    if (!Number.isFinite(value)) return;
    this.samples.push({ t: timeMs, v: value });
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    this.dirty = true;
  }

  start() {
    if (this.raf !== null) return;
    const loop = () => {
      this.raf = window.requestAnimationFrame(loop);
      if (this.dirty) {
        this.dirty = false;
        this.draw();
      }
    };
    this.raf = window.requestAnimationFrame(loop);
  }

  stop() {
    if (this.raf !== null) {
      window.cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  clear() {
    this.samples = [];
    this.dirty = true;
    this.draw();
  }

  destroy() {
    this.stop();
    window.removeEventListener('resize', this.onResize);
  }

  visible(now = performance.now()) {
    const cutoff = now - WINDOW_SEC * 1000;
    let start = 0;
    while (start < this.samples.length && this.samples[start].t < cutoff) start += 1;
    return this.samples.slice(start);
  }

  draw() {
    const { ctx, canvas } = this;
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const dpr = this.dpr || 1;

    ctx.clearRect(0, 0, w, h);

    // Grid: three quiet rules, the middle one slightly stronger.
    ctx.lineWidth = dpr;
    for (let i = 1; i < 4; i += 1) {
      const y = Math.round((h * i) / 4) + 0.5;
      ctx.strokeStyle = i === 2 ? '#e3e6e8' : '#eef0f1';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const samples = this.visible();
    if (samples.length < 2) return;

    // Auto-scale to the visible window, with a floor so that low-level noise
    // is not blown up into a fake-looking waveform.
    let peak = 0;
    for (const s of samples) peak = Math.max(peak, Math.abs(s.v));
    const scale = Math.max(peak, 0.5);
    const mid = h / 2;
    const amp = (h / 2) * 0.78;
    const now = samples[samples.length - 1].t;
    const spanMs = WINDOW_SEC * 1000;
    const left = Math.min(samples[0].t, now - spanMs);

    ctx.beginPath();
    ctx.lineWidth = 1.8 * dpr;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f766e';
    samples.forEach((s, i) => {
      const x = ((s.t - left) / spanMs) * w;
      const y = mid - (s.v / scale) * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}
