import { PerspectiveCamera } from 'three';

const SCREEN_HALF_HEIGHT = 0.2;
const MIN_EYE_Z = 0.12;

function updateOffAxisProjection(camera, screenHalfHeight = SCREEN_HALF_HEIGHT) {
  const aspect = camera.aspect || 1;
  const halfH = screenHalfHeight;
  const halfW = halfH * aspect;

  const ex = camera.position.x;
  const ey = camera.position.y;
  const ez = Math.max(camera.position.z, MIN_EYE_Z);

  const near = camera.near;
  const far = camera.far;
  const scale = near / ez;

  const left = (-halfW - ex) * scale;
  const right = (halfW - ex) * scale;
  const top = (halfH - ey) * scale;
  const bottom = (-halfH - ey) * scale;

  camera.rotation.set(0, 0, 0);
  camera.projectionMatrix.makePerspective(left, right, top, bottom, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function createCamera(cameraPosition = [0, 0, 0.5], aspectRatio = 1) {
  const camera = new PerspectiveCamera(43.6, aspectRatio, 0.05, 100);
  camera.position.set(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
  updateOffAxisProjection(camera);
  return camera;
}

export { SCREEN_HALF_HEIGHT, createCamera, updateOffAxisProjection };
