# PulseSense

**A mobile-first, browser-based fingertip photoplethysmography (PPG) prototype that estimates pulse rate from a phone camera.**

PulseSense reads the light that passes through a fingertip resting on the rear camera and flash, analyses the resulting optical signal on the device, and only shows a pulse rate when the signal passes a signal-quality gate.

It is an **educational and research prototype, not a medical device**, and it has **not** been clinically validated.

- **Developer:** Avishek Bag
- **Live demo:** https://avishek0605.github.io/pulsesense/
- **Status:** working prototype; physical-device testing still required (see [What still needs a physical device](#what-still-needs-a-physical-device))

| Area | Status |
|---|---|
| Rear-camera capture (`facingMode: environment`) | Implemented |
| Torch/flash requested and reported where the device exposes it | Implemented (device dependent) |
| Fingertip detection and settling state machine | Implemented (engine) |
| Signal processing (detrend → bandpass → peak detection → IBI validation → spectral cross-check) | Implemented (engine) |
| Signal-quality gate | Implemented, per window **and** per session |
| Pulse rate from accepted intervals only | Implemented |
| Live waveform drawn from real samples | Implemented |
| Camera teardown, single-session guard, error mapping | Implemented |
| Automated tests (synthetic BPM accuracy, noise rejection, session gate) | Implemented — `npm test` |
| Clinical validation | **Not performed** |

---

## How a measurement works

1. Tap **Start measurement**. The page requests the rear camera; Chrome asks for permission the first time.
2. The torch is switched on when the device and browser expose torch control. If they do not, the page says so and asks you to use a bright light instead.
3. Place the fingertip pad over the **rear camera lens and the adjacent LED flash** with gentle, steady pressure.
4. The app detects the finger, waits for the signal to settle, then collects PPG windows.
5. After at least 15 s of capture the session is evaluated. If the signal is good, a result appears; if not, collection continues up to 45 s and then reports poor signal quality instead of inventing a number.
6. The camera and torch are released as soon as the measurement ends, is stopped, or the page is hidden.

### Interface states

The measurement card reports each state in plain language: ready, requesting camera permission, starting camera, detecting fingertip, collecting pulse signal, finishing measurement, analysing signal, measurement complete, poor signal quality, camera error and measurement stopped.

---

## Project structure

```
index.html                 page markup (no logic)
assets/css/styles.css      design system: light clinical theme, one accent colour
assets/js/main.js          bootstrap
assets/js/app.js           measurement state machine, UI updates, session wiring
assets/js/camera.js        camera + engine adapter: lifecycle, teardown, error mapping
assets/js/session.js       session quality gate and BPM-from-intervals (pure, unit tested)
assets/js/waveform.js      canvas waveform renderer (real samples only)
vendor/ppg-js/             bundled @sontakey/ppg-js v0.3.0 (MIT) + licence
tests/engine.test.mjs      BPM accuracy / noise / saturation tests on the bundled engine
tests/session.test.mjs     quality-gate unit tests
tests/fake-camera.js       synthetic camera (canvas capture stream)
tests/harness.html         browser harness that runs the real page against the synthetic camera
```

---

## Signal-processing pipeline

Camera acquisition and per-window DSP are provided by the bundled **@sontakey/ppg-js v0.3.0** browser build, which is MIT-licensed, zero-dependency and pinned in `vendor/ppg-js/`. The library's published API was verified against its TypeScript declarations, and its accuracy was verified against synthetic signals (see [Testing](#testing)).

Each step the prototype needs maps onto the pipeline as follows:

| Step | Where it happens |
|---|---|
| 1. Acquire camera frames | Engine camera adapter: `getUserMedia` rear camera, `requestVideoFrameCallback` (falls back to `requestAnimationFrame`) |
| 2. Extract a consistent optical signal | Mean red/green/blue intensity of the central 30 % × 30 % ROI, drawn to an offscreen canvas each frame |
| 3. Remove baseline drift | Per-window detrending plus a band-pass filter (0.75–4 Hz cardiac band) on a uniform resampling grid |
| 4. Filter noise | Zero-phase band-pass filtering; exposure/white-balance locking while measuring |
| 5. Detect pulse peaks | Adaptive threshold (0.4 × rolling maximum envelope) with a refractory period, plus least-squares vertex refinement |
| 6. Inter-beat intervals | Interval validation: physiological range, missed-beat multiples, jumps against the recent median, pulse-shape (template) check |
| 7. Estimate BPM | Median of accepted intervals in the session tachogram (`bpmFromIntervals` in `assets/js/session.js`) |
| 8. Reject artefacts | Per-window gate (clipping, motion, pulsatile amplitude, artefact ratio, template correlation) **and** the session gate below |
| 9. Quality before display | Four-segment quality meter (0–100 score) and the session gate; no number is shown until both pass |

### Session quality gate

`assets/js/session.js` refuses a result unless **all** of these hold:

- at least **3 recent analysis windows** passed the engine's own per-window gate (within the last 12 s);
- at least **8 accepted inter-beat intervals** exist in the session tachogram;
- the accepted windows' own heart rates agree within **10 BPM**;
- the interval-derived rate agrees with the window-derived rate within **10 BPM** (independent cross-check);
- the median quality score of those windows is **≥ 20/100**.

If the gate never passes within 45 s, the app reports:

> Poor signal quality. Adjust your fingertip and try again.

No random, interpolated or hard-coded pulse rate is ever displayed.

---

## Camera handling

- Rear camera only (`facingMode: 'environment'`), 640×480 target, 30 fps target — 30 fps is enough for PPG and keeps a low-end phone cooler.
- One stream at a time: the Start button is disabled while a measurement runs, and a second engine instance cannot be created.
- The stream is released on stop, on result, on error, when the page is hidden and on unload. Tracks are stopped and the video element is detached.
- Torch is requested only when the device reports torch capability; the UI states `Flash: on / available / unavailable`.
- Errors are mapped to written guidance: insecure context (HTTPS required), unsupported browser, permission denied, no camera, camera busy, unsupported constraints, interrupted camera.
- Camera frames never leave the device: there is no upload, no account, no stored footage and no analytics on frames.

---

## Technologies

- HTML5, CSS3 and plain ES modules — no framework, no build step.
- WebRTC `getUserMedia()` for camera capture.
- Canvas 2D for ROI sampling and the waveform.
- [@sontakey/ppg-js](https://github.com/sontakey/ppg-js) v0.3.0 (MIT) for acquisition state machine and DSP, bundled locally so the app works offline and without a CDN.
- Node's built-in test runner for the automated tests (development only).

No other runtime dependencies.

### Design decisions

- **Why the library was kept, not replaced.** `@sontakey/ppg-js` is real, published, typed and MIT licensed. Its API was checked against the published TypeScript declarations, and its accuracy was checked against synthetic signals before any of the UI work (see [Testing](#testing)). Replacing a verified detector with a hand-written one would have been a regression risk, not an improvement.
- **Why it is bundled instead of loaded from a CDN.** A camera app that cannot start when unpkg or jsDelivr is slow or blocked is a broken app. The exact v0.3.0 build is committed in `vendor/ppg-js/` (byte-identical to the published file) so the page has no network dependency at runtime.
- **Why no Web Worker.** The engine's camera path is tied to the `<video>` element and canvas sampling, so a worker could only cover a small slice of the work. One 5 s analysis window is computed once every 5 s on a 60 Hz resampled grid — small enough that a worker would add complexity and message-copy overhead without a measurable benefit on the target phone.
- **Why the app waits instead of showing a live guess.** A pulse rate appears only when the session gate passes, and the result screen waits for the minimum capture plus that gate. Earlier partial windows are never promoted to a displayed number.

---

## Run locally

The app is a static site. Serve the repository root over HTTP — camera access requires HTTPS **or** `localhost`:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Any static server works (GitHub Pages, nginx, `npx serve`). Opening `index.html` from the filesystem (`file://`) will **not** work, because browsers block camera access outside a secure context.

### Camera permission

1. Open the page over HTTPS (or `localhost`).
2. Tap **Start measurement** and accept the camera prompt.
3. If you denied it, allow camera access for the site in the browser's site settings and reload.
4. Android Chrome is the primary target; iOS Safari works where torch control is available. In-app browsers often cannot open the camera — use the full browser.

---

## Testing

### Automated (no camera required)

```bash
npm test
```

Runs, against the exact bundled engine file:

- BPM accuracy for synthetic PPG signals at 54, 60, 72, 88, 110 and 130 BPM (must be within 3 BPM);
- rejection of a signal with no pulse (no accepted window, no heart rate);
- rejection of a saturated/overexposed signal;
- peak detection on a clean 1 Hz signal;
- session-gate unit tests: acceptance, too few windows, disagreeing windows, window/interval disagreement, too few intervals, low quality, stale windows, engine-rejected windows.

### Browser harness (synthetic camera)

`tests/harness.html` replaces `getUserMedia` with a canvas capture stream that renders a pulsatile red field, then boots the real page and controller. It exercises camera start, finger detection, window collection, the quality gate, the result screen, stop/teardown, permission denial and a non-pulsatile signal — without a phone.

Serve the repo and open `/tests/harness.html` (options: `?bpm=96`, `?mode=noise`, `?mode=deny`).

### What still needs a physical device

Automated checks cannot replace real hardware. These still need manual testing on the target phone (Vivo Y53s, Android 13, Chrome):

- rear camera actually opens and the torch switches on/off;
- finger placement guidance is enough to reach a result without help;
- measurement completes in a reasonable time and the result is plausible against a reference pulse (count beats manually or use a second device);
- repeated Start/Stop cycles do not leave the camera or torch on;
- behaviour on lock screen, incoming call, and app switch;
- phone temperature and battery use over several measurements;
- behaviour on a second phone/browser and with different skin tones, finger sizes and cold hands.

No claim of physical-device testing is made by this repository.

---

## Known limitations

- Camera PPG is sensitive to motion, contact pressure, finger temperature, ambient light and automatic exposure changes.
- Torch availability is device and browser dependent; without it, signal quality drops sharply.
- Low frame rates or heavy camera compression reduce the usable signal.
- The quality score is a software signal-quality indicator, not a clinical confidence measure.
- No arrhythmia detection, SpO₂, blood pressure, HRV reporting or ECG feature is provided, and none should be inferred.
- Pulse rate can be wrong on a good-looking waveform; the gate reduces, but does not eliminate, that risk.

---

## Safety disclaimer

PulseSense is an educational research prototype. It is not a medical device, is not clinically validated, and must not be used for diagnosis, treatment, patient monitoring, triage or emergencies. A camera-derived pulse rate is not an ECG and cannot identify a heart rhythm. Do not delay medical care because of an app result; seek urgent assessment for chest pain, fainting or severe breathlessness.

---

## Deployment

The repository is configured for GitHub Pages:

1. **Settings → Pages**
2. **Deploy from a branch** → branch `main`, folder `/(root)`
3. The site is served at https://avishek0605.github.io/pulsesense/

All asset paths are relative, so the site works from a project sub-path. HTTPS is provided by GitHub Pages, which camera access requires.

---

## Licence and attribution

PulseSense application code is maintained in this repository. The bundled signal engine is [@sontakey/ppg-js](https://github.com/sontakey/ppg-js) v0.3.0, MIT licensed — see `vendor/ppg-js/LICENSE`. Research references used while building this prototype are listed in [PPG_RESEARCH.md](PPG_RESEARCH.md).
