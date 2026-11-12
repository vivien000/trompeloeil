import { DirectionalLight, HemisphereLight } from 'three';

function createLights() {
  const ambientLight = new HemisphereLight('white', 'darkslategrey', 3.2);

  const mainLight = new DirectionalLight('white', 2.8);
  mainLight.position.set(1.2, 1.8, 2.2);
  mainLight.castShadow = true;
  mainLight.shadow.mapSize.set(1024, 1024);
  mainLight.shadow.camera.near = 0.5;
  mainLight.shadow.camera.far = 6;
  mainLight.shadow.camera.left = -1.2;
  mainLight.shadow.camera.right = 1.2;
  mainLight.shadow.camera.top = 1.2;
  mainLight.shadow.camera.bottom = -1.2;
  mainLight.shadow.bias = -0.0005;

  return { ambientLight, mainLight };
}

export { createLights };
