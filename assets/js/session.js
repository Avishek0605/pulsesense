/**
 * Session-level PPG decision logic.
 *
 * The per-window signal processing (detrending, bandpass filtering, peak
 * detection, interval validation, spectral cross-check and per-window signal
 * quality) is done by the bundled @sontakey/ppg-js engine. This module makes
 * the *session* decision: it only reports a pulse rate when several
 * consecutive windows agree, enough valid intervals exist, and the combined
 * quality score clears the gate. It is pure JavaScript so it can be unit
 * tested with synthetic data in Node.
 */

/** Median of a numeric array (NaN for an empty array). */
export function median(values) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return NaN;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/**
 * Heart rate from inter-beat intervals.
 * Plausibility bounds (250–2000 ms ≈ 30–240 BPM) drop intervals that cannot
 * belong to a human pulse before the median is taken.
 */
export function bpmFromIntervals(ibisMs) {
  const valid = ibisMs.filter((ms) => Number.isFinite(ms) && ms >= 250 && ms <= 2000);
  if (valid.length < 3) return null;
  const bpm = 60000 / median(valid);
  return Number.isFinite(bpm) ? bpm : null;
}

/** 1–4 segment level for the quality meter. */
export function qualityLevel(score) {
  if (!Number.isFinite(score)) return 0;
  if (score < 20) return 1;
  if (score < 45) return 2;
  if (score < 70) return 3;
  return 4;
}

const QUALITY_LABELS = ['Not measured', 'Poor', 'Fair', 'Good', 'Excellent'];

export function qualityLabel(score) {
  return QUALITY_LABELS[qualityLevel(score)];
}

export const GATE_DEFAULTS = Object.freeze({
  /** Consecutive accepted analysis windows required before a result. */
  minGoodWindows: 3,
  /** Maximum spread between the accepted windows' own heart rates, BPM. */
  maxSpreadBpm: 10,
  /** Minimum accepted inter-beat intervals in the session tachogram. */
  minIntervals: 8,
  /** Minimum median signal-quality score (0–100) of the accepted windows. */
  minScore: 20,
  /** A good window must be this recent (seconds) for the gate to pass. */
  maxAgeSec: 12,
});

/**
 * Collects per-window metrics and decides whether a session may display a
 * pulse rate. Every window that arrives is stored; only windows the engine
 * marked as good, with a positive heart rate, can support a result.
 */
export class SessionGate {
  constructor(options = {}) {
    this.options = { ...GATE_DEFAULTS, ...options };
    this.reset();
  }

  reset() {
    this.windows = [];
    this.lastScore = NaN;
  }

  /**
   * @param {object} metrics - the engine's per-window metrics
   * @param {number} elapsedSec - seconds since the measurement started
   */
  addWindow(metrics, elapsedSec = 0) {
    if (!metrics || typeof metrics !== 'object') return;
    const score = Number(metrics.qualityScore);
    if (Number.isFinite(score)) this.lastScore = score;
    const heartRate = Number(metrics.heartRate);
    const good = Boolean(metrics.quality && metrics.quality.good) && heartRate > 0;
    this.windows.push({
      good,
      heartRate: good ? heartRate : 0,
      score: Number.isFinite(score) ? score : 0,
      reason: (metrics.quality && metrics.quality.reason) || null,
      at: elapsedSec,
    });
    // A session longer than this many windows is not expected; keep memory flat.
    if (this.windows.length > 24) this.windows.shift();
  }

  /** The most recent window's quality score, for the live meter. */
  get liveScore() {
    const last = this.windows[this.windows.length - 1];
    if (last && Number.isFinite(last.score)) return last.score;
    return this.lastScore;
  }

  /**
   * Decide the session outcome.
   * @param {object} input
   * @param {number} input.elapsedSec - seconds since the measurement started
   * @param {Array} input.tachogram - accepted beats (from the engine)
   * @returns {{status:'pending'|'pass', reason:string, bpm?:number, score?:number, intervalCount?:number}}
   */
  evaluate({ elapsedSec = 0, tachogram = [] } = {}) {
    const { minGoodWindows, maxSpreadBpm, minIntervals, minScore, maxAgeSec } = this.options;

    const beats = (tachogram || []).filter(
      (beat) => beat && beat.valid !== false && beat.good !== false && Number.isFinite(beat.ibiMs),
    );
    const bpm = bpmFromIntervals(beats.map((beat) => beat.ibiMs));

    // Only recent good windows count: if the finger was lifted, old windows
    // must not keep a stale result alive.
    const accepted = this.windows
      .filter((w) => w.good && elapsedSec - w.at <= maxAgeSec)
      .slice(-5);

    if (accepted.length < minGoodWindows) return { status: 'pending', reason: 'collecting' };
    if (!bpm) return { status: 'pending', reason: 'collecting' };
    if (beats.length < minIntervals) return { status: 'pending', reason: 'collecting' };

    const rates = accepted.map((w) => w.heartRate);
    const spread = Math.max(...rates) - Math.min(...rates);
    if (spread > maxSpreadBpm) return { status: 'pending', reason: 'unstable' };

    // Independent cross-check: the interval-derived rate must agree with the
    // rate the engine measured window by window.
    if (Math.abs(median(rates) - bpm) > maxSpreadBpm) return { status: 'pending', reason: 'disagree' };

    const score = Math.round(median(accepted.map((w) => w.score)));
    if (score < minScore) return { status: 'pending', reason: 'weak' };

    return {
      status: 'pass',
      reason: 'ok',
      bpm: Math.round(bpm),
      score,
      intervalCount: beats.length,
    };
  }
}
