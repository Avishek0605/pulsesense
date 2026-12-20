/**
 * Synthetic camera for the automated browser test (tests/harness.html).
 *
 * Replaces navigator.mediaDevices.getUserMedia with a canvas capture stream so
 * the real acquisition + processing pipeline can be exercised without a
 * physical phone. The generated frames mimic a fingertip over a torch: a
 * red-dominant field whose brightness follows a pulse waveform.
 */

export function createFakeCamera() {
  const state = { mode: 'pulse', bpm: 72, deny: false };
  let current = null;

  function makeStream() {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    const startedAt = performance.now();
    let raf = null;

    const draw = () => {
      const t = (performance.now() - startedAt) / 1000;
      let pulse = 0;
      if (state.mode === 'pulse' && state.bpm > 0) {
        const period = 60 / state.bpm;
        const phase = (t % period) / period;
        pulse =
          Math.exp(-(((phase - 0.15) / 0.08) ** 2)) +
          0.35 * Math.exp(-(((phase - 0.42) / 0.1) ** 2));
      }
      let red = 200 - 6 * pulse;
      if (state.mode === 'noise') red = 190 + Math.random() * 20;
      ctx.fillStyle = `rgb(${Math.round(red)}, 26, 18)`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      raf = requestAnimationFrame(draw);
    };
    draw();

    const stream = canvas.captureStream(30);
    const stopDrawing = () => {
      if (raf !== null) cancelAnimationFrame(raf);
      raf = null;
    };
    stream.getVideoTracks()[0].addEventListener('ended', stopDrawing);
    return { stream, stop: stopDrawing };
  }

  const mediaDevices = navigator.mediaDevices || (navigator.mediaDevices = {});
  const original = mediaDevices.getUserMedia;
  mediaDevices.getUserMedia = async () => {
    if (state.deny) throw new DOMException('Permission denied', 'NotAllowedError');
    if (current) current.stream.getTracks().forEach((track) => track.stop());
    current = makeStream();
    return current.stream;
  };

  return {
    state,
    get stream() {
      return current ? current.stream : null;
    },
    get liveTrackCount() {
      return current ? current.stream.getTracks().filter((track) => track.readyState === 'live').length : 0;
    },
    restore() {
      mediaDevices.getUserMedia = original;
    },
  };
}
