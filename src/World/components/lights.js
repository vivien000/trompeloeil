import { DirectionalLight, HemisphereLight } from 'three';

function createLights() {
  const ambientLight = new HemisphereLight('white', 'darkslategrey', 3.2);

  const mainLight = new DirectionalLight('white', 2.8);
  mainLight.position.set(5, 8, 8);

  return { ambientLight, mainLight };
}

export { createLights };
