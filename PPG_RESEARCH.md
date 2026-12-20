# PulseSense — PPG research notes

This document separates what PulseSense currently implements from research directions suggested by the PPG literature and the curated [Awesome PPG](https://github.com/mintisan/awesome-ppg) collection.

## Current implementation

- Smartphone rear-camera fingertip acquisition in the browser (`facingMode: environment`).
- Flash/torch requested and reported only where the device exposes it.
- Signal processing delegated to the pinned `@sontakey/ppg-js` v0.3.0 build, bundled locally in `vendor/ppg-js/` so no CDN is required.
- Per-window quality gate plus a session-level gate (window agreement, interval count, cross-check) before any pulse rate is displayed.
- Live waveform drawn from real engine samples; no decorative signal.
- Automated tests against synthetic signals: BPM accuracy, noise and saturation rejection, session-gate behaviour.
- No independent clinical validation has been completed.

## Research resources

| Resource | What it is useful for | Status in PulseSense |
|---|---|---|
| [ppg-js](https://github.com/sontakey/ppg-js) | Camera-based browser PPG acquisition and quality feedback | Integrated dependency |
| [HeartPy](https://github.com/paulvangentcom/heartrate_analysis_python) | Offline PPG/ECG heart-rate analysis and exploratory comparison | Not integrated |
| [NeuroKit2](https://github.com/neuropsychology/NeuroKit) | Offline physiological signal processing and analysis | Not integrated |
| [PPG-Beats](https://ppg-beats.readthedocs.io/en/latest/) | Beat-oriented PPG analysis | Not integrated |
| [Awesome PPG papers](https://github.com/mintisan/awesome-ppg#papers) | Reviews, peak detection, motion-artifact handling and HR estimation literature | Reading list |
| [Awesome PPG tutorials](https://github.com/mintisan/awesome-ppg#tutorial) | PPG fundamentals, waveform interpretation and dataset discovery | Reading list |

## Recommended development sequence

### 1. Acquisition reliability

- Test the rear camera and flash together on each target phone/browser.
- Make torch support explicit; do not assume that requesting torch means it switched on.
- Provide clear placement guidance: fingertip must cover both the camera lens and LED flash.
- Handle camera permission denial, unavailable camera, unsupported torch and interrupted sessions.
- Avoid showing a fabricated or interpolated waveform when no valid signal is available.

### 2. Signal quality and pulse estimation

- Preserve the upstream library's quality gate; do not bypass it to force a BPM result.
- Log quality outcomes and capture failures separately from accepted readings.
- Investigate motion artifacts, baseline drift, clipping, exposure changes and unstable contact pressure.
- Any alternative peak detector or filter should first be evaluated offline against labelled/reference signals.
- Keep experimental algorithms behind a test branch until they outperform the current baseline on held-out data.

### 3. Reproducible evaluation

For every test session, record (with informed consent and without unnecessary identifiers):

- Phone model, operating-system version and browser.
- Capture duration and whether torch control was available.
- Reference-device pulse rate measured as close in time as possible.
- PulseSense estimate, signal-quality outcome and whether capture failed.
- Relevant test conditions such as rest/activity, hand temperature and finger placement.

Report at least:
- Mean absolute error and mean bias.
- Limits of agreement (where appropriate).
- Repeatability across repeated captures.
- Percentage of sessions producing no accepted result.
- Results by device and relevant test conditions.

Correlation alone is not proof of agreement or clinical accuracy.

### 4. Scope control

Do not present camera PPG pulse rate as ECG, SpO₂, blood pressure, arrhythmia detection or a substitute for a clinical monitor. These are separate measurement and validation problems.

## Safety and research status

PulseSense is an educational/research prototype, not a medical device. It is not clinically validated and must not be used for diagnosis, patient monitoring, triage, treatment decisions or emergencies.

## Upstream acknowledgement

The PPG resources list is inspired by the organization of [mintisan/awesome-ppg](https://github.com/mintisan/awesome-ppg). Individual libraries, papers, datasets and tutorials remain the work of their respective authors and maintainers. This document is a project roadmap, not a reproduction of the upstream repository.
