import { updateOffAxisProjection } from '../components/camera.js';

const TRACKING_INTERVAL_MS = 20;

class Loop {
  constructor(camera, scene, renderer, faceTracker) {
    this.camera = camera;
    this.scene = scene;
    this.renderer = renderer;
    this.faceTracker = faceTracker;
    this.updatables = [];
    this.lastFrameTime = null;
    this.lastUpdate = 0;
    this.isUpdating = false;
    this.isRunning = false;
    this.manualTrackingActive = false;
    this.onTrackingUpdate = null;
  }

  async init() {
    return this.faceTracker.init();
  }

  setEyePosition(x, y, z) {
    this.camera.position.set(x, y, z);
    updateOffAxisProjection(this.camera);
  }

  maybeUpdateCameraParameters() {
    if (this.manualTrackingActive || this.isUpdating || !this.faceTracker.isReady) {
      return;
    }
    const now = performance.now();
    if (now - this.lastUpdate < TRACKING_INTERVAL_MS) {
      return;
    }

    this.isUpdating = true;
    this.lastUpdate = now;

    this.faceTracker
      .getEyePosition()
      .then((eyePosition) => {
        if (!this.isRunning || this.manualTrackingActive) {
          return;
        }
        if (eyePosition !== null) {
          this.setEyePosition(eyePosition[0], eyePosition[1], eyePosition[2]);
          if (this.onTrackingUpdate) {
            this.onTrackingUpdate(true);
          }
        } else if (this.onTrackingUpdate) {
          this.onTrackingUpdate(false);
        }
      })
      .catch((err) => {
        console.warn('Face tracking frame error:', err);
      })
      .finally(() => {
        this.isUpdating = false;
      });
  }

  start() {
    this.isRunning = true;
    this.lastFrameTime = null;
    this.renderer.setAnimationLoop((timestamp) => {
      const delta =
        this.lastFrameTime !== null
          ? Math.min((timestamp - this.lastFrameTime) / 1000, 0.1)
          : 0;
      this.lastFrameTime = timestamp;

      this.maybeUpdateCameraParameters();
      this.tick(delta);
      this.renderer.render(this.scene, this.camera);
    });
  }

  stop() {
    this.isRunning = false;
    this.lastFrameTime = null;
    this.renderer.setAnimationLoop(null);
  }

  tick(delta) {
    for (const object of this.updatables) {
      object.tick(delta);
    }
  }

  dispose() {
    this.stop();
    this.updatables = [];
    this.faceTracker.dispose();
  }
}

export { Loop };
