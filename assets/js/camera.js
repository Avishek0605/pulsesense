/**
 * Camera + PPG engine adapter.
 *
 * All optical acquisition and per-window signal processing is provided by the
 * bundled @sontakey/ppg-js build (vendor/ppg-js/index.global.js, v0.3.0, MIT).
 * This module owns the lifecycle instead: one stream at a time, explicit
 * teardown of tracks/listeners, and readable errors for every failure mode the
 * browser can report.
 */

export const CAMERA_ERROR_COPY = {
  insecure_context: 'Camera access needs a secure connection. Open PulseSense over HTTPS (or localhost) and try again.',
  unsupported: 'This browser cannot open the camera. Use Chrome on Android or Safari on iOS, not an in-app browser.',
  permission_denied: 'Camera permission was denied. Allow camera access for this site in your browser settings, then try again.',
  no_camera: 'No camera was found on this device.',
  camera_busy: 'The camera is in use by another app or tab. Close it and try again.',
  overconstrained: 'This camera does not support the requested video settings.',
  aborted: 'The camera was interrupted. Try again.',
  engine_unavailable: 'The signal engine failed to load. Reload the page to try again.',
  already_running: 'A measurement is already running.',
  unknown: 'The camera could not be started. Check the browser permissions and try again.',
};

export class CameraError extends Error {
  constructor(code, message) {
    // Known codes get the written guidance; the raw browser message is only a
    // fallback for failures we cannot classify.
    super(CAMERA_ERROR_COPY[code] || message || CAMERA_ERROR_COPY.unknown);
    this.name = 'CameraError';
    this.code = CAMERA_ERROR_COPY[code] ? code : 'unknown';
  }
}

/** getUserMedia / DOMException names mapped onto our own error codes. */
const CODE_BY_NAME = {
  NotAllowedError: 'permission_denied',
  PermissionDeniedError: 'permission_denied',
  SecurityError: 'permission_denied',
  NotFoundError: 'no_camera',
  DevicesNotFoundError: 'no_camera',
  NotReadableError: 'camera_busy',
  TrackStartError: 'camera_busy',
  OverconstrainedError: 'overconstrained',
  ConstraintNotSatisfiedError: 'overconstrained',
  AbortError: 'aborted',
};

/** Normalise anything the camera layer throws into a CameraError. */
export function toCameraError(error) {
  if (error instanceof CameraError) return error;
  const rawCode = error && typeof error.code === 'string' ? error.code : '';
  const code = CAMERA_ERROR_COPY[rawCode] ? rawCode : CODE_BY_NAME[error && error.name] || 'unknown';
  return new CameraError(code, error && error.message);
}

function getEngineClass() {
  const lib = typeof window !== 'undefined' ? window.PPG : null;
  return lib && typeof lib.PPG === 'function' ? lib.PPG : null;
}

export class CameraPPG {
  /**
   * @param {HTMLVideoElement} video - element the capture stream is attached to
   */
  constructor(video) {
    this.video = video;
    this.engine = null;
    this.capabilities = null;
    this.bound = [];
    /** Engine whose start() is still in flight, if any. */
    this.acquiring = null;
  }

  get active() {
    return this.engine !== null;
  }

  /**
   * Open the rear camera and start the analysis engine.
   * @param {object} handlers - onReady, onState, onMetrics, onBeat, onWaveform, onError
   * @returns {Promise<{torchSupported:boolean, torchState:string}>}
   */
  async start(handlers = {}) {
    if (this.engine) throw new CameraError('already_running');
    const PPG = getEngineClass();
    if (!PPG) throw new CameraError('engine_unavailable');
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      throw new CameraError('insecure_context');
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      throw new CameraError('unsupported');
    }

    const engine = new PPG({
      video: this.video,
      camera: {
        facingMode: 'environment',
        width: { ideal: 640 },
        height: { ideal: 480 },
        // 30 fps is plenty for a pulse signal and keeps a low-end phone cool.
        frameRate: { ideal: 30 },
        torch: true,
        lockExposure: 'measuring',
      },
      wakeLock: true,
      debug: { persistLastSession: false, includeUserAgent: false },
    });
    this.engine = engine;
    this.acquiring = engine;

    const bind = (type, handler) => {
      if (typeof handler !== 'function') return;
      const fn = (event) => handler(event.detail);
      engine.addEventListener(type, fn);
      this.bound.push([type, fn]);
    };

    bind('ready', (detail) => {
      this.capabilities = detail || null;
      if (handlers.onReady) handlers.onReady(detail);
    });
    bind('state', handlers.onState);
    bind('metrics', handlers.onMetrics);
    bind('beat', handlers.onBeat);
    bind('waveform', handlers.onWaveform);
    bind('error', (detail) => {
      const error = detail && detail.error ? detail.error : detail;
      if (handlers.onError) handlers.onError(error);
    });

    try {
      await engine.start();
    } catch (error) {
      this.acquiring = null;
      this.disposeEngine(engine);
      this.releaseVideo();
      throw toCameraError(error);
    }

    this.acquiring = null;
    if (this.engine !== engine) {
      // stop() arrived while acquisition was still pending and left the
      // teardown to us: the stream this engine opened is reachable only here.
      this.disposeEngine(engine);
      this.releaseVideo();
      throw new CameraError('aborted');
    }

    return {
      torchSupported: Boolean(this.capabilities && this.capabilities.torchSupported),
      torchState: (this.capabilities && this.capabilities.torchState) || 'off',
    };
  }

  /** Session tachogram: beats from windows that passed the quality gate. */
  getTachogram() {
    if (!this.engine) return [];
    try {
      return this.engine.getTachogram({ goodOnly: true }) || [];
    } catch {
      return [];
    }
  }

  getMetrics() {
    if (!this.engine) return null;
    try {
      return this.engine.getMetrics();
    } catch {
      return null;
    }
  }

  /** Tear down one engine instance: listeners, camera track and engine. */
  disposeEngine(engine) {
    for (const [type, fn] of this.bound) {
      try { engine.removeEventListener(type, fn); } catch { /* engine already gone */ }
    }
    this.bound = [];
    try { engine.stop(); } catch { /* already stopped */ }
    try { engine.destroy(); } catch { /* already destroyed */ }
  }

  /** Detach the preview element from any stream it may still hold. */
  releaseVideo() {
    if (!this.video) return;
    try { this.video.pause(); } catch { /* not playing */ }
    if (this.video.srcObject) this.video.srcObject = null;
  }

  /** Stop the engine, release the camera track and detach every listener. */
  stop() {
    const engine = this.engine;
    this.engine = null;
    this.capabilities = null;

    if (!engine) {
      this.bound = [];
      this.releaseVideo();
      return;
    }
    if (this.acquiring === engine) {
      // Acquisition is still in flight. Destroying the engine now would make it
      // drop the stream it is opening (leaving the camera on), so start() does
      // the teardown as soon as the acquisition settles.
      return;
    }
    this.disposeEngine(engine);
    this.releaseVideo();
  }
}
