/**
 * Unit tests for the session decision layer (assets/js/session.js).
 * Run with: npm test
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SessionGate,
  bpmFromIntervals,
  median,
  qualityLabel,
  qualityLevel,
} from '../assets/js/session.js';

const beats = (ibiMs, count = 10) =>
  Array.from({ length: count }, () => ({ ibiMs, valid: true, good: true }));

const windowMetrics = (heartRate, { good = true, score = 60 } = {}) => ({
  heartRate,
  qualityScore: score,
  quality: { good, reason: good ? null : 'weak_pulse' },
});

function gateWithWindows(rates, options = {}) {
  const gate = new SessionGate(options);
  rates.forEach(([rate, at], index) => {
    gate.addWindow(windowMetrics(rate, { score: 60 }), at ?? (index + 1) * 5);
  });
  return gate;
}

test('median handles odd and even counts', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.ok(Number.isNaN(median([])));
});

test('bpmFromIntervals converts intervals and drops implausible values', () => {
  assert.ok(Math.abs(bpmFromIntervals(Array(10).fill(833.3)) - 72) < 0.1);
  assert.ok(Math.abs(bpmFromIntervals([2500, 200, 833, 833, 833]) - 72.03) < 0.1);
  assert.equal(bpmFromIntervals([833, 833]), null, 'three intervals are required');
});

test('quality levels map to the four-segment meter', () => {
  assert.equal(qualityLevel(NaN), 0);
  assert.equal(qualityLevel(5), 1);
  assert.equal(qualityLevel(30), 2);
  assert.equal(qualityLevel(60), 3);
  assert.equal(qualityLevel(90), 4);
  assert.equal(qualityLabel(NaN), 'Not measured');
  assert.equal(qualityLabel(90), 'Excellent');
});

test('accepts a stable signal with enough intervals', () => {
  const gate = gateWithWindows([[72, 10], [72, 15], [73, 20]]);
  const result = gate.evaluate({ elapsedSec: 20, tachogram: beats(833.3) });
  assert.equal(result.status, 'pass');
  assert.equal(result.bpm, 72);
  assert.equal(result.intervalCount, 10);
  assert.ok(result.score >= 20);
});

test('withholds a result until enough windows are accepted', () => {
  const gate = gateWithWindows([[72, 15], [72, 20]]);
  const result = gate.evaluate({ elapsedSec: 20, tachogram: beats(833.3) });
  assert.equal(result.status, 'pending');
  assert.equal(result.reason, 'collecting');
});

test('withholds a result when the accepted windows disagree', () => {
  const gate = gateWithWindows([[60, 10], [95, 15], [90, 20]]);
  const result = gate.evaluate({ elapsedSec: 20, tachogram: beats(833.3) });
  assert.equal(result.status, 'pending');
  assert.equal(result.reason, 'unstable');
});

test('withholds a result when window rate and interval rate disagree', () => {
  const gate = gateWithWindows([[72, 10], [72, 15], [72, 20]]);
  const result = gate.evaluate({ elapsedSec: 20, tachogram: beats(1000) });
  assert.equal(result.status, 'pending');
  assert.equal(result.reason, 'disagree');
});

test('withholds a result without enough accepted intervals', () => {
  const gate = gateWithWindows([[72, 10], [72, 15], [72, 20]]);
  const result = gate.evaluate({ elapsedSec: 20, tachogram: beats(833.3, 3) });
  assert.equal(result.status, 'pending');
  assert.equal(result.reason, 'collecting');
});

test('withholds a result when the quality score is too low', () => {
  const gate = new SessionGate();
  [[72, 10], [72, 15], [72, 20]].forEach(([rate, at]) => {
    gate.addWindow(windowMetrics(rate, { score: 5 }), at);
  });
  const result = gate.evaluate({ elapsedSec: 20, tachogram: beats(833.3) });
  assert.equal(result.status, 'pending');
  assert.equal(result.reason, 'weak');
});

test('stale windows cannot support a result', () => {
  const gate = gateWithWindows([[72, 1], [72, 2], [72, 3]]);
  const result = gate.evaluate({ elapsedSec: 40, tachogram: beats(833.3) });
  assert.equal(result.status, 'pending');
  assert.equal(result.reason, 'collecting');
});

test('windows rejected by the engine never count as accepted', () => {
  const gate = new SessionGate();
  [[72, 10], [72, 15], [72, 20]].forEach(([rate, at]) => {
    gate.addWindow(windowMetrics(rate, { good: false }), at);
  });
  const result = gate.evaluate({ elapsedSec: 20, tachogram: beats(833.3) });
  assert.equal(result.status, 'pending');
  assert.equal(result.reason, 'collecting');
});
