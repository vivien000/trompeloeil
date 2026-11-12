const TRACKING_INTERVAL_MS = 25;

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
  }

  async init() {
    await this.faceTracker.init();
  }

  maybeUpdateCameraParameters() {
    if (this.isUpdating || !this.faceTracker.isReady) {
      return;
    }
    const now = performance.now();
    if (now - this.lastUpdate < TRACKING_INTERVAL_MS) {
      return;
    }

    this.isUpdating = true;
    this.lastUpdate = now;

    this.faceTracker
      .getCameraParameters()
      .then((result) => {
        if (!this.isRunning || result === null) {
          return;
        }
        const [cameraPosition, fov] = result;
        this.camera.position.set(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
        this.camera.lookAt(0, 0, 0);
        if (this.camera.fov !== fov) {
          this.camera.fov = fov;
          this.camera.updateProjectionMatrix();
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
