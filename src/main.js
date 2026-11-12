import { World } from './World/World.js';

const params = new URLSearchParams(window.location.search);
const parsedObjectId = Number.parseInt(params.get('object') ?? '0', 10);
const initialObjectId = [0, 1, 2].includes(parsedObjectId) ? parsedObjectId : 0;

const controlsParam = params.get('controls');
const initialShowControls =
  controlsParam === null ? true : controlsParam !== '0' && controlsParam !== 'false';

const roomParam = params.get('room');
const hasExplicitRoomParam = roomParam !== null;
let userRoomOverride = hasExplicitRoomParam
  ? roomParam !== '0' && roomParam !== 'false'
  : null;

function defaultRoomForObject(objectId) {
  // Van Gogh's Bedroom is already an enclosed 3D room; floating objects benefit from the reference tunnel
  return objectId !== 2;
}

async function main() {
  const container = document.querySelector('#scene-container');
  const controls = document.querySelector('#controls');
  const selector = document.querySelector('#object');
  const btnRoom = document.querySelector('#btn-room');
  const btnDepth = document.querySelector('#btn-depth');
  const btnCalibrate = document.querySelector('#btn-calibrate');
  const btnMode = document.querySelector('#btn-mode');
  const btnToggleUi = document.querySelector('#btn-toggle-ui');
  const videoContainer = document.querySelector('#video-container');
  const statusDot = document.querySelector('#status-dot');
  const statusLabel = document.querySelector('#status-label');
  const loaderPill = document.querySelector('#loader-pill');
  const loaderText = document.querySelector('#loader-text');
  const loaderBar = document.querySelector('#loader-bar');

  selector.value = String(initialObjectId);

  const setControlsVisible = (visible) => {
    controls.classList.toggle('is-hidden', !visible);
    document.body.classList.toggle('ui-hidden', !visible);
    btnToggleUi.textContent = visible ? 'Hide UI' : 'Show UI';
  };
  setControlsVisible(initialShowControls);

  const showLoader = (message, ratio = null) => {
    loaderText.textContent = message;
    loaderBar.style.width = ratio !== null ? `${Math.round(ratio * 100)}%` : '25%';
    loaderPill.classList.remove('is-hidden');
  };

  const hideLoader = () => {
    loaderBar.style.width = '100%';
    loaderPill.classList.add('is-hidden');
  };

  const onModelProgress = (xhr) => {
    if (xhr && xhr.total > 0) {
      const ratio = Math.min(xhr.loaded / xhr.total, 1);
      showLoader(`Loading 3D model… ${Math.round(ratio * 100)}%`, ratio);
    }
  };

  const initialRoomVisible =
    userRoomOverride !== null ? userRoomOverride : defaultRoomForObject(initialObjectId);

  const world = new World(container, { showRoom: initialRoomVisible });

  const syncButtons = () => {
    const roomOn = world.isRoomVisible();
    btnRoom.setAttribute('aria-pressed', String(roomOn));

    const depthOn = world.isDynamicDepth();
    btnDepth.setAttribute('aria-pressed', String(depthOn));
    btnDepth.disabled = world.faceTracker.blaze || world.isPointerMode();

    if (world.isPointerMode()) {
      btnMode.textContent = world.faceTracker.isReady ? 'Use Webcam' : 'Enable Webcam';
      btnMode.setAttribute('aria-pressed', 'true');
      videoContainer.classList.add('is-hidden');
      statusDot.className = 'status-dot status-pointer';
      statusLabel.textContent = world.faceTracker.cameraError
        ? 'Pointer parallax (move mouse or drag)'
        : 'Pointer parallax mode';
    } else {
      btnMode.textContent = 'Pointer Mode';
      btnMode.setAttribute('aria-pressed', 'false');
      videoContainer.classList.toggle('is-hidden', !world.faceTracker.isReady);
    }
  };

  world.loop.onTrackingUpdate = (faceDetected) => {
    if (world.isPointerMode()) return;
    if (faceDetected) {
      statusDot.className = 'status-dot status-tracking';
      statusLabel.textContent = 'Face tracked • Move your head';
    } else {
      statusDot.className = 'status-dot status-initializing';
      statusLabel.textContent = 'Searching for face…';
    }
  };

  syncButtons();
  showLoader('Loading 3D model…', 0.1);
  world.start();

  const trackerPromise = world.initTracker();

  try {
    await world.setObject(initialObjectId, onModelProgress);
    hideLoader();
  } catch (err) {
    console.error('Failed to load initial 3D model:', err);
    showLoader('Failed to load 3D model. Check your network connection.', 0);
  }

  trackerPromise.then((cameraReady) => {
    if (cameraReady) {
      statusDot.className = 'status-dot status-tracking';
      statusLabel.textContent = 'Webcam ready • Move your head';
    } else {
      world.setPointerMode(true);
    }
    syncButtons();
  });

  // UI Event Handlers
  const toggleRoom = () => {
    const next = !world.isRoomVisible();
    userRoomOverride = next;
    world.setRoomVisible(next);
    syncButtons();
  };

  const toggleDepth = () => {
    if (btnDepth.disabled) return;
    world.setDynamicDepth(!world.isDynamicDepth());
    syncButtons();
  };

  const calibratePose = () => {
    world.calibrate();
    const prev = statusLabel.textContent;
    statusLabel.textContent = 'Centered viewing angle';
    setTimeout(() => {
      if (statusLabel.textContent === 'Centered viewing angle') {
        statusLabel.textContent = prev;
      }
    }, 1200);
  };

  btnRoom.addEventListener('click', toggleRoom);
  btnDepth.addEventListener('click', toggleDepth);
  btnCalibrate.addEventListener('click', calibratePose);

  btnMode.addEventListener('click', async () => {
    if (world.isPointerMode()) {
      if (world.faceTracker.isReady) {
        world.setPointerMode(false);
        statusDot.className = 'status-dot status-tracking';
        statusLabel.textContent = 'Webcam active • Move your head';
      } else {
        statusDot.className = 'status-dot status-initializing';
        statusLabel.textContent = 'Requesting webcam access…';
        const ok = await world.retryCamera();
        if (!ok) {
          world.setPointerMode(true);
        }
      }
    } else {
      world.setPointerMode(true);
    }
    syncButtons();
  });

  btnToggleUi.addEventListener('click', () => {
    const currentlyHidden = controls.classList.contains('is-hidden');
    setControlsVisible(currentlyHidden);
  });

  selector.addEventListener('change', async () => {
    const nextObjectId = Number.parseInt(selector.value, 10);
    if (userRoomOverride === null) {
      world.setRoomVisible(defaultRoomForObject(nextObjectId));
      syncButtons();
    }
    showLoader('Loading 3D model…', 0.05);
    try {
      const applied = await world.setObject(nextObjectId, onModelProgress);
      if (applied !== false) {
        hideLoader();
      }
    } catch (err) {
      console.error('Failed to switch 3D model:', err);
      hideLoader();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'c') {
      setControlsVisible(controls.classList.contains('is-hidden'));
    } else if (key === 'g') {
      toggleRoom();
    } else if (key === 'd') {
      toggleDepth();
    } else if (key === 'r') {
      calibratePose();
    }
  });
}

main().catch((err) => {
  console.error(err);
  const loaderText = document.querySelector('#loader-text');
  if (loaderText) {
    loaderText.textContent = `Initialization error: ${err?.message || err}`;
  }
});
