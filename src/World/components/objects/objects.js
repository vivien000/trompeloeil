import { GLTFLoader } from 'https://unpkg.com/three@0.117.0/examples/jsm/loaders/GLTFLoader.js';

import { setupModel } from './setupModel.js';

const MODEL_CONFIGS = {
  0: {
    url: './models/tie.glb',
    scale: 0.00002,
    position: [0, 0, -0.05],
  },
  1: {
    url: './models/parrot.glb',
    scale: 0.15,
    position: [0, 0, -0.02],
  },
  2: {
    url: './models/vangogh.glb',
    scale: 0.2,
    position: [0, -0.3, -0.5],
  },
};

async function loadObjects(objectID = 0, onProgress) {
  const config = MODEL_CONFIGS[objectID] || MODEL_CONFIGS[0];
  const loader = new GLTFLoader();
  const data = await loader.loadAsync(config.url, onProgress);
  const object = setupModel(data);
  object.scale.setScalar(config.scale);
  object.position.set(...config.position);
  return object;
}

function disposeObject(object) {
  if (!object) return;
  object.traverse((node) => {
    if (node.geometry) {
      node.geometry.dispose();
    }
    if (node.material) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value && typeof value.dispose === 'function') {
            value.dispose();
          }
        }
        material.dispose();
      }
    }
  });
}

export { loadObjects, disposeObject };
