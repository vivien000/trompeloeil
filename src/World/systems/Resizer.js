import { updateOffAxisProjection } from '../components/camera.js';

const setSize = (container, camera, renderer) => {
  const width = container.clientWidth || window.innerWidth || 1;
  const height = container.clientHeight || window.innerHeight || 1;
  camera.aspect = width / height;
  updateOffAxisProjection(camera);
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
};

class Resizer {
  constructor(container, camera, renderer) {
    this.handleResize = () => {
      setSize(container, camera, renderer);
      this.onResize(camera.aspect);
    };

    setSize(container, camera, renderer);
    window.addEventListener('resize', this.handleResize);
  }

  onResize() {}

  dispose() {
    window.removeEventListener('resize', this.handleResize);
  }
}

export { Resizer };
