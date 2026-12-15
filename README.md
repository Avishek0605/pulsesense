# PulseSense

A mobile-first educational prototype that estimates fingertip pulse rate using smartphone-camera photoplethysmography (PPG).

**Developed by Avishek Bag.**

## Current implementation
- Responsive clinical-inspired interface with a live camera preview and pulse waveform.
- Guided 20-second capture target. The app may continue collecting if its signal-quality gate has not accepted a reading.
- Camera flash/torch request where supported by the browser and phone.
- Signal-quality-gated pulse estimates using [ppg-js](https://github.com/sontakey/ppg-js) v0.3.1.
- Adult resting-rate reference flags: below 60 BPM (bradycardia-range) and above 100 BPM (tachycardia-range). These are educational flags, not diagnoses or clinical alarms.
- Camera processing runs locally in the browser; this page does not upload camera frames.

## Run locally
Open `index.html` from an HTTPS-hosted site. Camera access requires a secure context (HTTPS or localhost), a supported browser, and user permission. Android Chrome is recommended for testing.

## Deploy with GitHub Pages
1. Open **Settings → Pages** in this repository.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch `main` and folder `/(root)`, then save.
4. Visit https://avishek0605.github.io/pulsesense/.

## Use
1. Sit quietly and rest your hand.
2. Tap **Start capture** and grant camera permission.
3. Gently cover the rear camera lens and flash with your fingertip.
4. Keep still for at least 20 seconds. If the quality gate has not accepted the signal, continue only as instructed by the interface or restart with a better finger position.
5. Repeat any result and compare it with a validated pulse oximeter or clinical monitor.

## Open-source signal engine
PulseSense loads the browser-global build of **[@sontakey/ppg-js](https://github.com/sontakey/ppg-js)** version **0.3.1** from unpkg. The library is distributed under the **MIT License**; see its [license](https://github.com/sontakey/ppg-js/blob/main/LICENSE). The library provides camera acquisition, pulse-signal processing, beat validation and a signal-quality gate. PulseSense has its own user interface and presentation layer.

## Important safety and limitations
- This is an educational/research prototype, not a medical device and not clinically validated.
- The displayed value is a camera-derived pulse-rate estimate, not an ECG heart rate or rhythm diagnosis.
- Adult resting pulse reference flags (<60 or >100 BPM) are not diagnostic. Age, activity, medication, symptoms, fitness, temperature and clinical context matter.
- Do not use this app for patient monitoring, treatment decisions, triage or emergencies. Never delay medical care because of an app reading.
- Movement, pressure, cold fingers, perfusion, camera frame rate, exposure/white-balance changes and device/browser differences can reduce accuracy.
- Torch control is not supported on every phone/browser.
- The upstream library's own documentation states that population-level ECG/chest-strap validation is not established. See its [accuracy and limitations](https://github.com/sontakey/ppg-js#accuracy-and-limitations).
