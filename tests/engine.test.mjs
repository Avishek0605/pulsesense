/**
 * Signal-processing verification against synthetic PPG signals.
 *
 * The engine under test is the exact file shipped to the browser
 * (vendor/ppg-js/index.global.js), loaded here in a plain function scope.
 *
 * Run with: npm test
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../vendor/ppg-js/index.global.js', import.meta.url), 'utf8');
// eslint-disable-next-line no-new-func
const PPG = new Function(`${source}\nreturn PPG;`)();

const SAMPLE_RATE = 30;

/** Deterministic PRNG so a failing run can be reproduced. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Synthetic fingertip signal: red channel with a systolic/dicrotic pulse shape,
 * slow respiratory baseline drift and additive noise. Channel levels mimic a
 * finger over a torch (red dominant, green/blue largely absorbed).
 */
function syntheticSession({
  bpm = 72,
  seconds = 30,
  amplitude = 2,
  noise = 0.02,
  clipped = 0,
  seed = 1,
} = {}) {
  const random = mulberry32(seed);
  const engine = new PPG.PpgEngine();
  const windows = [];
  const period = bpm > 0 ? 60 / bpm : Infinity;

  for (let i = 0; i < seconds * SAMPLE_RATE; i += 1) {
    const t = i / SAMPLE_RATE;
    let pulse = 0;
    if (bpm > 0) {
      const phase = (t % period) / period;
      pulse =
        Math.exp(-(((phase - 0.15) / 0.08) ** 2)) +
        0.35 * Math.exp(-(((phase - 0.42) / 0.1) ** 2));
    }
    const drift = 3 * Math.sin(2 * Math.PI * 0.15 * t);
    const red = 200 - amplitude * pulse + drift + (random() - 0.5) * noise * 2;
    const green = 20 - amplitude * 0.2 * pulse + (random() - 0.5) * noise;
    const result = engine.push({ t, r: red, g: green, b: 8, clipped, motion: 0 });
    if (result.window) windows.push(result.window);
  }
  return windows;
}

test('estimates BPM within 3 bpm for clean synthetic pulse signals', () => {
  for (const bpm of [54, 60, 72, 88, 110, 130]) {
    const windows = syntheticSession({ bpm, seed: bpm });
    const good = windows.filter((w) => w.quality.good && w.heartRate > 0);
    assert.ok(good.length >= 2, `expected accepted windows at ${bpm} bpm`);
    for (const window of good.slice(-2)) {
      assert.ok(
        Math.abs(window.heartRate - bpm) <= 3,
        `${bpm} bpm expected, got ${window.heartRate.toFixed(1)}`,
      );
    }
  }
});

test('reports no heart rate for a signal without a pulse', () => {
  const windows = syntheticSession({ bpm: 0, amplitude: 0, noise: 6, seed: 7 });
  const recent = windows.slice(-4);
  assert.ok(recent.length >= 2, 'expected analysis windows');
  for (const window of recent) {
    assert.equal(window.quality.good, false, 'noise must not pass the quality gate');
    assert.equal(window.heartRate, 0, 'noise must not produce a heart rate');
  }
});

test('rejects a saturated (overexposed) signal', () => {
  const windows = syntheticSession({ bpm: 72, clipped: 0.5, seed: 3 });
  const last = windows[windows.length - 1];
  assert.equal(last.quality.good, false);
  assert.equal(last.quality.code, 'saturated');
});

test('detects one peak per beat on a clean 1 Hz signal', () => {
  const signal = new Float64Array(SAMPLE_RATE * 10);
  for (let i = 0; i < signal.length; i += 1) {
    signal[i] = Math.sin(2 * Math.PI * 1 * (i / SAMPLE_RATE));
  }
  const peaks = PPG.detectPeaks(signal, SAMPLE_RATE);
  assert.ok(peaks.length >= 9 && peaks.length <= 11, `expected ~10 peaks, got ${peaks.length}`);
});
