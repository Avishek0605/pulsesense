# PulseSense

A mobile-friendly educational prototype that estimates pulse rate from fingertip camera video using camera-based photoplethysmography (PPG).

## Run locally
Open `index.html` from an HTTPS-hosted site. Camera access requires a secure context (HTTPS or localhost) and user permission.

## Deploy with GitHub Pages
1. Open **Settings → Pages** in this repository.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch `main` and folder `/ (root)`, then save.
4. Visit `https://Avishek0605.github.io/pulsesense/`.

## Use
Open the site in a supported mobile browser, tap **Start measurement**, grant camera access, then gently cover the rear camera and flash with a fingertip. Keep still and wait for the signal to settle.

## Important limitations
- This is an educational prototype, not a medical device and not clinically validated.
- BPM is an experimental estimate; movement, finger pressure, temperature, camera frame rate, exposure/white-balance changes and device/browser differences can reduce accuracy.
- Browser torch control is not supported on every phone/browser. If unavailable, this page cannot guarantee illumination.
- Do not use this app for diagnosis or urgent decisions. It is not an ECG and does not measure oxygen saturation or blood pressure.
- Camera frames are processed locally in the browser; this page does not upload them.
