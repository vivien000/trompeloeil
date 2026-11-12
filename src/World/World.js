import { loadObjects, disposeObject } from './components/objects/objects.js';
import { createCamera } from './components/camera.js';
import { createLights } from './components/lights.js';
import { createScene } from './components/scene.js';
import { createReferenceRoom } from './components/room.js';
import { DEFAULT_DISTANCE, FaceTracker } from './components/geometry/geometry.js';
import { createRenderer } from './systems/renderer.js';
import { Resizer } from './systems/Resizer.js';
import { Loop } from './systems/Loop.js';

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
    this.resizer = new Resizer(this.container, this.camera, this.renderer);
    this.resizer.onResize = (nextAspect) => {
      this.room.updateAspect(nextAspect);
    };

    this.currentObject = null;
    this.loadToken = 0;
  }

  async init(objectID = 0, { onModelProgress } = {}) {
    const objectPromise = this.setObject(objectID, onModelProgress);
    const trackerPromise = this.loop.init().catch((err) => {
      console.warn('Face tracker initialization failed:', err);
      return false;
    });
    await objectPromise;
    return trackerPromise;
  }

  async setObject(objectID, onProgress) {
    const token = ++this.loadToken;
    const nextObject = await loadObjects(objectID, onProgress);

    if (token !== this.loadToken) {
      disposeObject(nextObject);
      return;
    }

    this.clearCurrentObject();
    this.currentObject = nextObject;

    if (typeof nextObject.tick === 'function') {
      this.loop.updatables.push(nextObject);
    }
    this.scene.add(nextObject);
  }

  setRoomVisible(visible) {
    this.room.visible = Boolean(visible);
  }

  isRoomVisible() {
    return this.room.visible;
  }

  calibrate() {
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
    this.loop.dispose();
    this.resizer.dispose();
    this.clearCurrentObject();
    disposeObject(this.room);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export { World };
