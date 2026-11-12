import { loadObjects, disposeObject } from './components/objects/objects.js';
import { createCamera } from './components/camera.js';
import { createLights } from './components/lights.js';
import { createScene } from './components/scene.js';
import { createReferenceRoom } from './components/room.js';
import { DEFAULT_DISTANCE, FaceTracker } from './components/geometry/geometry.js';
import { createRenderer } from './systems/renderer.js';
import { Resizer } from './systems/Resizer.js';
import { Loop } from './systems/Loop.js';
import { PointerController } from './systems/PointerController.js';

class World {
  constructor(container, { showRoom = true } = {}) {
    this.container = container;
    const width = container.clientWidth || window.innerWidth || 1;
    const height = container.clientHeight || window.innerHeight || 1;
    const aspect = width / height;

    this.camera = createCamera([0, 0, DEFAULT_DISTANCE], aspect);
    this.renderer = createRenderer();
    this.scene = createScene();
    this.container.append(this.renderer.domElement);

    const { ambientLight, mainLight } = createLights();
    this.scene.add(ambientLight, mainLight);

    this.room = createReferenceRoom(aspect);
    this.room.visible = showRoom;
    this.scene.add(this.room);

    this.faceTracker = new FaceTracker();
    this.loop = new Loop(this.camera, this.scene, this.renderer, this.faceTracker);

    this.pointerController = new PointerController(this.container, (x, y, z) => {
      this.loop.setEyePosition(x, y, z);
    });
    this.loop.updatables.push(this.pointerController);

    this.resizer = new Resizer(this.container, this.camera, this.renderer);
    this.resizer.onResize = (nextAspect) => {
      this.room.updateAspect(nextAspect);
    };

    this.currentObject = null;
    this.loadToken = 0;
  }

  initTracker() {
    return this.loop.init().catch((err) => {
      console.warn('Face tracker initialization failed:', err);
      return false;
    });
  }

  async init(objectID = 0, { onModelProgress } = {}) {
    const trackerPromise = this.initTracker();
    await this.setObject(objectID, onModelProgress);
    return trackerPromise;
  }

  async setObject(objectID, onProgress) {
    const token = ++this.loadToken;
    const nextObject = await loadObjects(objectID, onProgress);

    if (token !== this.loadToken) {
      disposeObject(nextObject);
      return false;
    }

    this.clearCurrentObject();
    this.currentObject = nextObject;

    if (typeof nextObject.tick === 'function') {
      this.loop.updatables.push(nextObject);
    }
    this.scene.add(nextObject);
    return true;
  }

  setPointerMode(enabled) {
    const active = Boolean(enabled);
    this.loop.manualTrackingActive = active;
    this.pointerController.setEnabled(active);
  }

  isPointerMode() {
    return this.loop.manualTrackingActive;
  }

  async retryCamera() {
    const ready = await this.faceTracker.retryCamera();
    if (ready) {
      this.setPointerMode(false);
    }
    return ready;
  }

  setDynamicDepth(enabled) {
    this.faceTracker.setDistanceMethod(enabled ? 3 : 0);
    if (!enabled && !this.loop.manualTrackingActive) {
      this.loop.setEyePosition(
        this.camera.position.x,
        this.camera.position.y,
        DEFAULT_DISTANCE
      );
    }
  }

  isDynamicDepth() {
    return this.faceTracker.distanceMethod !== 0 && !this.faceTracker.blaze;
  }

  setRoomVisible(visible) {
    this.room.visible = Boolean(visible);
  }

  isRoomVisible() {
    return this.room.visible;
  }

  calibrate() {
    if (this.loop.manualTrackingActive) {
      this.pointerController.reset();
      return true;
    }
    const calibrated = this.faceTracker.calibrate();
    this.loop.setEyePosition(0, 0, DEFAULT_DISTANCE);
    return calibrated;
  }

  clearCurrentObject() {
    if (!this.currentObject) {
      return;
    }
    this.scene.remove(this.currentObject);
    this.loop.updatables = this.loop.updatables.filter((item) => item !== this.currentObject);
    disposeObject(this.currentObject);
    this.currentObject = null;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  start() {
    this.loop.start();
  }

  stop() {
    this.loop.stop();
  }

  dispose() {
    this.loadToken += 1;
    this.pointerController.dispose();
    this.loop.dispose();
    this.resizer.dispose();
    this.clearCurrentObject();
    disposeObject(this.room);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export { World };
