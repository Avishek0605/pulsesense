/**
 * PulseSense application controller.
 *
 * Owns the measurement state machine, the session quality gate and every DOM
 * update. Camera work lives in camera.js, the decision logic in session.js and
 * the canvas rendering in waveform.js.
 */

import { CameraPPG, CAMERA_ERROR_COPY, toCameraError } from './camera.js';
import { SessionGate, qualityLabel, qualityLevel } from './session.js';
import { Waveform } from './waveform.js';

/** Minimum seconds of capture before a result may be reported. */
const TARGET_SEC = 15;
/** Hard stop: no valid signal after this long is reported as poor quality. */
const MAX_SEC = 45;
const ANALYSE_DELAY_MS = 450;

const COPY = {
  ready: {
    status: 'Ready to measure',
    note: 'Place your fingertip over the rear camera and flash to begin.',
  },
  requesting: {
    status: 'Requesting camera permission',
    note: 'Allow camera access in the prompt. Video is processed only on this device.',
  },
  initialising: {
    status: 'Starting camera',
    note: 'Opening the rear camera and switching on the flash…',
  },
  detecting: {
    status: 'Detecting fingertip',
    note: 'Cover the rear camera lens and the flash with the pad of your fingertip.',
  },
  collecting: {
    status: 'Collecting pulse signal',
    note: 'Hold still and keep your finger in place.',
  },
  analysing: {
    status: 'Analysing signal',
    note: 'Checking signal quality and calculating your pulse rate.',
  },
  valid: {
    status: 'Measurement complete',
    note: 'Rest for a moment, then repeat to compare.',
  },
  poor: {
    status: 'Poor signal quality',
    note: 'Poor signal quality. Adjust your fingertip and try again.',
  },
  stopped: {
    status: 'Measurement stopped',
    note: 'Measurement stopped. The camera has been released.',
  },
  error: {
    status: 'Camera error',
    note: CAMERA_ERROR_COPY.unknown,
  },
};

const REASON_HINTS = {
  collecting: 'Not enough usable beats were captured. Cover the lens and the flash fully, and hold still.',
  unstable: 'The detected beats were inconsistent. Rest your hand on a stable surface and keep the finger still.',
  disagree: 'Two independent pulse estimates disagreed. Reposition the fingertip and try again.',
  weak: 'The pulse signal was too weak. Use gentle, even pressure and warm your hand.',
};

const ACTIVE_STATES = new Set(['requesting', 'initialising', 'detecting', 'collecting', 'analysing']);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatClock(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDate(date) {
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatElapsed(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function createApp() {
  const el = (id) => document.getElementById(id);
  const ui = {
    status: el('status'),
    statusText: el('statusText'),
    elapsedText: el('elapsedText'),
    progressWrap: el('progressWrap'),
    progressFill: el('progressFill'),
    bpmValue: el('bpmValue'),
    readoutNote: el('readoutNote'),
    qualityBars: el('qualityBars'),
    qualityText: el('qualityText'),
    message: el('message'),
    startBtn: el('startBtn'),
    stopBtn: el('stopBtn'),
    video: el('video'),
    cameraGuide: el('cameraGuide'),
    torchState: el('torchState'),
    waveState: el('waveState'),
    resultCard: el('resultCard'),
    resultBpm: el('resultBpm'),
    resultQuality: el('resultQuality'),
    resultDuration: el('resultDuration'),
    resultIntervals: el('resultIntervals'),
    resultClock: el('resultClock'),
    resultTime: el('resultTime'),
    againBtn: el('againBtn'),
  };

  const waveform = new Waveform(el('wave'));
  let camera = null;
  let gate = new SessionGate();
  let state = 'ready';
  let startedAt = 0;
  let ticker = null;
  let sequence = 0;
  let lastGuidance = '';
  let finishing = false;

  /* ---------------- rendering ---------------- */

  function isRunning() {
    return ACTIVE_STATES.has(state);
  }

  function setState(next, overrides = {}) {
    state = next;
    const copy = { ...(COPY[next] || COPY.ready), ...overrides };
    ui.statusText.textContent = copy.status;
    ui.status.dataset.state = next;
    ui.readoutNote.textContent = copy.note;
    ui.startBtn.disabled = isRunning();
    ui.stopBtn.disabled = !isRunning();
    if (overrides.message) setMessage(overrides.message, overrides.tone);
  }

  function setMessage(text, tone = 'neutral') {
    ui.message.textContent = text;
    ui.message.dataset.tone = tone;
  }

  function renderQuality(score, pending = false) {
    ui.qualityBars.dataset.level = String(pending ? 0 : qualityLevel(score));
    ui.qualityText.textContent = pending ? 'Measuring…' : qualityLabel(score);
  }

  function setProgress(seconds) {
    const ratio = Math.min(seconds / TARGET_SEC, 1);
    ui.progressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    ui.progressWrap.setAttribute('aria-valuenow', String(Math.min(Math.round(seconds), TARGET_SEC)));
    ui.elapsedText.textContent = formatElapsed(seconds);
  }

  function resetProgress() {
    ui.elapsedText.textContent = '0:00';
    ui.progressFill.style.width = '0%';
    ui.progressWrap.setAttribute('aria-valuenow', '0');
    delete ui.progressWrap.dataset.waiting;
    finishing = false;
  }

  function resetReadout() {
    ui.bpmValue.textContent = '--';
    resetProgress();
    renderQuality(NaN);
    ui.waveState.textContent = 'Waiting for signal';
    lastGuidance = '';
  }

  function setTorch(caps) {
    if (!caps) {
      ui.torchState.textContent = 'Flash: idle';
      return;
    }
    if (caps.torchSupported) {
      const on = String(caps.torchState || '').toLowerCase();
      ui.torchState.textContent = on === 'on' || on === 'true' ? 'Flash: on' : 'Flash: available';
    } else {
      ui.torchState.textContent = 'Flash: unavailable';
    }
  }

  function showResult(result) {
    const at = result.at;
    ui.resultBpm.textContent = String(result.bpm);
    ui.resultQuality.textContent = `${qualityLabel(result.score)} · ${result.score}/100`;
    ui.resultDuration.textContent = `${result.durationSec} s`;
    ui.resultIntervals.textContent = String(result.intervalCount);
    ui.resultClock.textContent = formatClock(at);
    ui.resultTime.textContent = formatDate(at);
    ui.resultCard.hidden = false;
    renderQuality(result.score);
    ui.bpmValue.textContent = String(result.bpm);

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ui.resultCard.tabIndex = -1;
    ui.resultCard.focus({ preventScroll: true });
    ui.resultCard.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  function hideResult() {
    ui.resultCard.hidden = true;
  }

  /* ---------------- measurement lifecycle ---------------- */

  function elapsedSec() {
    return startedAt ? (performance.now() - startedAt) / 1000 : 0;
  }

  function releaseCamera() {
    if (camera) {
      camera.stop();
      camera = null;
    }
    if (ticker !== null) {
      clearInterval(ticker);
      ticker = null;
    }
    waveform.stop();
    ui.cameraGuide.hidden = false;
    setTorch(null);
  }

  function startTicker() {
    if (ticker !== null) clearInterval(ticker);
    ticker = setInterval(() => {
      const elapsed = elapsedSec();
      setProgress(elapsed);
      if (elapsed >= TARGET_SEC) {
        // The minimum capture is done; the signal still has to pass the gate.
        if (!finishing && state === 'collecting') {
          finishing = true;
          ui.statusText.textContent = 'Finishing measurement';
          ui.progressWrap.dataset.waiting = '1';
        }
        evaluate(false);
      }
      if (elapsed >= MAX_SEC) evaluate(true);
    }, 200);
  }

  async function cameraPermissionState() {
    try {
      if (!navigator.permissions || typeof navigator.permissions.query !== 'function') return 'unknown';
      const status = await navigator.permissions.query({ name: 'camera' });
      return status.state;
    } catch {
      return 'unknown';
    }
  }

  async function startMeasurement() {
    if (isRunning()) return;

    hideResult();
    resetReadout();
    waveform.clear();
    waveform.start();
    gate = new SessionGate();
    startedAt = 0;

    const run = ++sequence;
    setState('requesting');
    setMessage('Camera access is required for the measurement. Frames never leave this device.', 'neutral');

    const permission = await cameraPermissionState();
    if (run !== sequence) return;
    if (permission === 'granted') setState('initialising');

    // Keep our own handle on the adapter this call opens: the shared slot can be
    // cleared by a Stop (or replaced by a retry) while start() is still pending.
    const session = new CameraPPG(ui.video);
    camera = session;
    try {
      const caps = await session.start({
        onReady: (detail) => {
          if (run !== sequence) return;
          setTorch(detail);
          ui.cameraGuide.hidden = true;
        },
        onState: (detail) => {
          if (run !== sequence || !detail) return;
          if (detail.state === 'NO_FINGER') {
            if (state === 'collecting') setState('detecting');
          } else if (state === 'detecting' || state === 'initialising') {
            setState('collecting');
          }
        },
        onMetrics: (metrics) => {
          if (run !== sequence || !metrics) return;
          gate.addWindow(metrics, elapsedSec());
          // Until the first window passes the engine gate there is no quality
          // figure yet; showing "Poor" during settling would be misleading.
          renderQuality(gate.liveScore, !gate.windows.some((entry) => entry.good));
          if (metrics.guidanceMessage && metrics.guidanceMessage !== lastGuidance) {
            lastGuidance = metrics.guidanceMessage;
            ui.readoutNote.textContent = lastGuidance;
          }
          const live = gate.evaluate({ elapsedSec: elapsedSec(), tachogram: session.getTachogram() });
          if (live.status === 'pass') ui.bpmValue.textContent = String(live.bpm);
          if (elapsedSec() >= TARGET_SEC) evaluate(false);
        },
        onWaveform: (sample) => {
          if (run !== sequence || !sample) return;
          waveform.push(sample.value);
          ui.waveState.textContent = sample.isProcessing ? 'Processing' : 'Live signal';
        },
        onError: (error) => {
          if (run !== sequence) return;
          fail(error);
        },
      });

      if (run !== sequence) {
        // A Stop (or a newer run) superseded this start while acquisition was
        // pending. Release the stream this call actually opened — the shared
        // slot may be null or belong to the newer session.
        session.stop();
        if (camera === session) camera = null;
        return;
      }

      startedAt = performance.now();
      setTorch(caps);
      setState(state === 'collecting' ? 'collecting' : 'detecting');
      setMessage('Measuring. Keep the fingertip over the lens and flash without pressing harder.', 'neutral');
      startTicker();
    } catch (error) {
      if (run !== sequence) return;
      fail(error);
    }
  }

  function evaluate(final) {
    if (!camera || !camera.active || state === 'analysing') return;
    const elapsed = elapsedSec();
    const result = gate.evaluate({ elapsedSec: elapsed, tachogram: camera.getTachogram() });

    if (result.status === 'pass') {
      finishValid(result, elapsed);
      return;
    }
    if (final || elapsed >= MAX_SEC) finishPoor(result);
  }

  async function finishValid(result, elapsed) {
    const run = sequence;
    const snapshot = {
      bpm: result.bpm,
      score: result.score,
      intervalCount: result.intervalCount,
      durationSec: Math.max(1, Math.round(elapsed)),
      at: new Date(),
    };

    setState('analysing');
    setMessage('Signal accepted. Calculating your pulse rate…', 'ok');
    releaseCamera();
    await delay(ANALYSE_DELAY_MS);
    if (run !== sequence) return;

    setState('valid', { message: `Pulse rate estimated from ${snapshot.intervalCount} accepted intervals.` , tone: 'ok' });
    ui.waveState.textContent = 'Measurement complete';
    showResult(snapshot);
  }

  function finishPoor(result) {
    const reason = (result && result.reason) || 'collecting';
    releaseCamera();
    resetProgress();
    setState('poor', {
      message: REASON_HINTS[reason] || 'The signal never reached the quality required for a pulse estimate.',
      tone: 'warn',
    });
    ui.waveState.textContent = 'No valid signal';
  }

  function fail(error) {
    sequence += 1;
    releaseCamera();
    resetProgress();
    const cameraError = toCameraError(error);
    setState('error', {
      note: 'Check the camera permission and try again.',
      message: cameraError.message || CAMERA_ERROR_COPY.unknown,
      tone: 'danger',
    });
    ui.waveState.textContent = 'No valid signal';
  }

  function stopMeasurement(reason = 'user') {
    const wasActive = Boolean(camera && camera.active);
    if (!wasActive && !isRunning()) return;

    if (wasActive && reason === 'user') {
      const elapsed = elapsedSec();
      const result = gate.evaluate({ elapsedSec: elapsed, tachogram: camera.getTachogram() });
      if (result.status === 'pass') {
        finishValid(result, elapsed);
        return;
      }
    }

    sequence += 1;
    const elapsed = elapsedSec();
    releaseCamera();
    resetProgress();

    if (reason === 'hidden') {
      setState('stopped', {
        note: 'Measurement stopped because you left the page.',
        message: 'Measurement stopped because you left the page. Start again when you are ready.',
        tone: 'warn',
      });
    } else if (reason === 'user' && elapsed >= 3) {
      setState('stopped', {
        note: 'Measurement stopped before the signal passed the quality check.',
        message: 'Measurement stopped. No pulse rate is shown because the signal did not pass the quality check.',
        tone: 'warn',
      });
    } else {
      setState('stopped', {
        note: COPY.stopped.note,
        message: 'Measurement stopped. The camera has been released.',
        tone: 'neutral',
      });
    }
    ui.bpmValue.textContent = '--';
  }

  /* ---------------- wiring ---------------- */

  ui.startBtn.addEventListener('click', startMeasurement);
  ui.stopBtn.addEventListener('click', () => stopMeasurement('user'));
  ui.againBtn.addEventListener('click', startMeasurement);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isRunning()) stopMeasurement('hidden');
  });
  window.addEventListener('pagehide', () => {
    if (camera) releaseCamera();
  });

  // A camera stream must never outlive the page.
  window.addEventListener('beforeunload', () => {
    if (camera) camera.stop();
  });

  ui.progressWrap.setAttribute('aria-valuemax', String(TARGET_SEC));
  setState('ready');
  resetReadout();
  waveform.draw();

  return {
    start: startMeasurement,
    stop: stopMeasurement,
    get state() { return state; },
  };
}
