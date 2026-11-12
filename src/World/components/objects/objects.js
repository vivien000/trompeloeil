import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { setupModel } from './setupModel.js';

const REMOTE_BASE_URL = 'https://vivien000.github.io/trompeloeil/';

const MODEL_CONFIGS = {
  0: {
    file: 'models/tie.glb',
    scale: 0.00002,
    position: [0, 0, -0.05],
  },
  1: {
    file: 'models/parrot.glb',
    scale: 0.15,
    position: [0, 0, -0.02],
  },
  2: {
    file: 'models/vangogh.glb',
    scale: 0.2,
    position: [0, -0.3, -0.5],
  },
};

function resolveModelUrl(file) {
  const base = window.location.protocol === 'file:' ? REMOTE_BASE_URL : './';
  return `${base}${file}`;
}

function createConfiguredLoader() {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

async function loadObjects(objectID = 0, onProgress) {
  const config = MODEL_CONFIGS[objectID] || MODEL_CONFIGS[0];
  const loader = createConfiguredLoader();
  const data = await loader.loadAsync(resolveModelUrl(config.file), onProgress);
  const object = setupModel(data);
  object.scale.setScalar(config.scale);
  object.position.set(...config.position);
  object.traverse((node) => {
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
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
