const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';
const model = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

function angle(a, b, c) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const cosine = u.reduce((sum, value, i) => sum + value * v[i], 0) / (Math.hypot(...u) * Math.hypot(...v) || 1);
  return Math.acos(Math.max(-1, Math.min(1, cosine)));
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function classifyHand(points, pinching = false) {
  const extended = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]]
    .map(([a, b, c]) => angle(points[a], points[b], points[c]) > 2.59 && distance(points[c], points[0]) > distance(points[b], points[0]));
  const fingers = extended.filter(Boolean).length;
  const pinch = distance(points[4], points[8]) / Math.max(distance(points[0], points[9]), .001);
  if (pinch < (pinching ? .42 : .28) && fingers > 0) return 'pinch';
  if (fingers === 0) return 'fist';
  if (fingers === 4) return 'open';
  return 'move';
}

async function createLandmarker() {
  const { FilesetResolver, HandLandmarker } = await import(base + '/vision_bundle.mjs');
  const resolver = await FilesetResolver.forVisionTasks(base + '/wasm');
  return HandLandmarker.createFromOptions(resolver, {
    baseOptions: { modelAssetPath: model },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: .63,
    minHandPresenceConfidence: .61,
    minTrackingConfidence: .64
  });
}

export function createGestures(video, status, actions) {
  let generation = 0;
  let stream = null, landmarker = null, animation = 0, enabled = false;
  const labels = { open: 'Open palm', fist: 'Fist', pinch: 'Pinch', move: 'Tracking hand', none: 'Show one hand to the camera' };

  function stop() {
    generation++;
    cancelAnimationFrame(animation);
    stream?.getTracks().forEach(track => track.stop());
    landmarker?.close();
    stream = landmarker = null;
    video.pause();
    video.srcObject = null;
    enabled = false;
  }

  async function start() {
    stop();
    const current = generation;
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'Camera access needs HTTPS or localhost. You can still use the on-screen controls.';
      return;
    }
    status.textContent = 'Waiting for camera permission…';
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 400 }, height: { ideal: 300 }, facingMode: 'user' },
        audio: false
      });
      if (current !== generation) {
        nextStream.getTracks().forEach(track => track.stop());
        return;
      }
      stream = nextStream;
      for (const track of stream.getVideoTracks()) track.addEventListener('ended', () => {
        if (current !== generation) return;
        stop();
        status.textContent = 'The camera was disconnected.';
      }, { once: true });
      video.srcObject = stream;
      await video.play();
      if (current !== generation) return;
      status.textContent = 'Loading hand tracking…';
      const nextLandmarker = await createLandmarker();
      if (current !== generation) {
        nextLandmarker.close();
        return;
      }
      landmarker = nextLandmarker;
      enabled = true;
      status.textContent = labels.none;
    } catch (error) {
      if (current !== generation) return;
      stop();
      status.textContent = error.name === 'NotAllowedError' ? 'Camera permission was declined.' :
        error.name === 'NotFoundError' ? 'No camera was found.' : 'Hand tracking could not start. Check your camera and connection.';
      return;
    }

    let lastCheck = -Infinity, lastVideo = -1, lastAction = -Infinity;
    let candidate = 'none', active = 'none', frames = 0, lastX;
    function loop(now) {
      if (current !== generation) return;
      animation = requestAnimationFrame(loop);
      if (video.readyState < 2 || video.currentTime === lastVideo || now - lastCheck < 65 || document.hidden) return;
      lastCheck = now;
      lastVideo = video.currentTime;
      try {
        const points = landmarker.detectForVideo(video, now).landmarks[0];
        const detected = points ? classifyHand(points, active === 'pinch') : 'none';
        frames = candidate === detected ? frames + 1 : 1;
        candidate = detected;
        if (frames >= 3 && active !== detected) {
          if (detected !== 'move' && detected !== 'none' && now - lastAction < 530) return;
          active = detected;
          status.textContent = labels[active];
          if (active === 'open' || active === 'fist' || active === 'pinch') {
            lastAction = now;
            if (active === 'pinch') actions.pinch();
            else actions.transform(active === 'open');
          }
        }
        if (!points) { lastX = undefined; return; }
        const x = 1 - (points[0].x + points[9].x) / 2;
        const filtered = lastX === undefined ? x : .66 * lastX + .34 * x;
        if (lastX !== undefined && active !== 'pinch') actions.turn((filtered - lastX) * 5);
        lastX = filtered;
      } catch {
        stop();
        status.textContent = 'Hand tracking stopped. You can reopen it or use the on-screen controls.';
      }
    }
    animation = requestAnimationFrame(loop);
  }
  return { start, stop, get enabled() { return enabled; } };
}
