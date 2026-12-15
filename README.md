# PulseSense

**A mobile-first fingertip photoplethysmography (PPG) research prototype.**

PulseSense explores camera-based pulse-rate estimation using a smartphone's rear camera and LED flash. It is an educational software project, not a medical device.

**Developer:** Avishek Bag  
**Live demo:** https://avishek0605.github.io/pulsesense/

## Project status

| Area | Current status |
|---|---|
| Browser-based camera capture | Implemented |
| Rear-camera selection | Implemented |
| Flash/torch request | Requested where supported; device/browser dependent |
| Fingertip PPG analysis | Integrated through `@sontakey/ppg-js` browser build |
| Signal-quality gate | Uses the library's quality output before presenting an estimate |
| Live waveform and session UI | Implemented |
| Clinical validation | Not performed |
| Medical-device status | Not a medical device |

## How it works

1. The user opens PulseSense over HTTPS and grants camera permission.
2. The user places a fingertip over the rear camera lens **and adjacent LED flash**.
3. The browser captures changes in fingertip colour/light intensity.
4. The integrated PPG library analyses the signal and reports quality information.
5. PulseSense displays an estimate only when the library's quality gate accepts a reading.

The camera stream is processed in the browser. This page does not upload camera frames to a server.

## Run and test

1. Open the live demo in a supported mobile browser (Android Chrome is the recommended starting point).
2. Allow camera permission.
3. Sit quietly and rest your hand.
4. Cover the rear camera lens and flash together with the soft pad of one fingertip. Use gentle, steady pressure.
5. Keep the finger and phone still. Restart if the signal remains poor.

Camera access requires HTTPS (or localhost), browser permission and compatible hardware. Flash control is optional and is not supported on every device/browser combination.

## Signal-processing approach

PulseSense currently delegates camera acquisition and PPG analysis to the pinned browser package `@sontakey/ppg-js` **v0.3.0**. The application layer handles the interface, user guidance, capture state and presentation of accepted estimates.

The project does not currently implement independent algorithms for motion-artifact removal, beat-to-beat validation, HRV, SpO₂ or blood pressure. These must not be inferred from the displayed pulse-rate estimate.

See [PPG research notes and development roadmap](PPG_RESEARCH.md) for the research resources and validation work planned for future versions.

## Validation roadmap

Before making any accuracy claims, the project needs a documented, repeatable evaluation:

- Compare repeated measurements against a suitable reference device under controlled resting conditions.
- Record paired measurements, device/browser details, signal-quality outcomes and failed captures.
- Evaluate bias, limits of agreement, repeatability and failure rate; do not rely on correlation alone.
- Test across different users, fingertip placement, skin pigmentation, temperature/perfusion conditions and supported phones.
- Keep a clear distinction between software signal-quality indicators and clinical validity.

No clinical accuracy or population-level validation claim is made by this project.

## Open-source research resources

The following resources inform the project's learning and future research. They are references, not dependencies of the current browser app.

- [Awesome PPG](https://github.com/mintisan/awesome-ppg) — curated PPG libraries, papers, tutorials and datasets.
- [ppg-js](https://github.com/sontakey/ppg-js) — browser-based camera PPG library used by this project.
- [HeartPy](https://github.com/paulvangentcom/heartrate_analysis_python) — Python heart-rate analysis for PPG and ECG signals; useful for offline research.
- [NeuroKit2](https://github.com/neuropsychology/NeuroKit) — physiological-signal processing toolkit.
- [PPG-Beats](https://ppg-beats.readthedocs.io/en/latest/) — PPG beat-analysis resource.
- [PPG research papers and datasets](https://github.com/mintisan/awesome-ppg#papers) — further reading and research data sources.

## Safety and limitations

- PulseSense is an educational/research prototype and has not been clinically validated.
- A camera-derived pulse-rate estimate is not an ECG heart rate and cannot identify cardiac rhythm or diagnose a condition.
- Adult resting-rate reference flags are educational context only, not diagnoses or clinical alarms.
- Do not use PulseSense for patient monitoring, triage, treatment decisions or emergencies.
- Do not delay medical care because of an app result. Seek appropriate medical assessment for concerning symptoms.
- Motion, pressure, cold fingers, low perfusion, camera frame rate, automatic exposure/white-balance changes and device differences can affect signal quality.
- Torch availability depends on the phone and browser.

## Deployment

This repository is configured for GitHub Pages:

1. Open **Settings → Pages**.
2. Select **Deploy from a branch**.
3. Choose branch `main` and folder `/(root)`.
4. Save and open https://avishek0605.github.io/pulsesense/.

## License and attribution

PulseSense application code is maintained in this repository. The integrated `@sontakey/ppg-js` package is a separate open-source project; review its [repository](https://github.com/sontakey/ppg-js) and [license](https://github.com/sontakey/ppg-js/blob/main/LICENSE) for its terms. Third-party research resources retain their own licenses and attribution.
