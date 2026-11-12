import { loadObjects, disposeObject } from './components/objects/objects.js';
import { createCamera } from './components/camera.js';
import { createLights } from './components/lights.js';
import { createScene } from './components/scene.js';
import { FaceTracker } from './components/geometry/geometry.js';
import { createRenderer } from './systems/renderer.js';
import { Resizer } from './systems/Resizer.js';
import { Loop } from './systems/Loop.js';

class World {
  constructor(container) {
    this.container = container;
    const width = container.clientWidth || window.innerWidth || 1;
    const height = container.clientHeight || window.innerHeight || 1;

    this.camera = createCamera([0, 0, 0.5], 43.6, width / height);
    this.renderer = createRenderer();
    this.scene = createScene();
    this.container.append(this.renderer.domElement);

    const { ambientLight, mainLight } = createLights();
    this.scene.add(ambientLight, mainLight);

    this.faceTracker = new FaceTracker();
    this.loop = new Loop(this.camera, this.scene, this.renderer, this.faceTracker);
    this.resizer = new Resizer(this.container, this.camera, this.renderer);

    this.currentObject = null;
    this.loadToken = 0;
  }

  async init(objectID = 0) {
    const objectPromise = this.setObject(objectID);
    const trackerPromise = this.loop.init().catch((err) => {
      console.warn('Face tracker initialization failed:', err);
    });
    await objectPromise;
    return trackerPromise;
  }

  async setObject(objectID) {
    const token = ++this.loadToken;
    const nextObject = await loadObjects(objectID);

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
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export { World };
