import { AnimationMixer } from 'https://unpkg.com/three@0.117.0/build/three.module.js';

function setupModel(data) {
  const model = data.scene;
  if (data.animations && data.animations.length >= 1) {
    const mixer = new AnimationMixer(model);
    for (const clip of data.animations) {
      mixer.clipAction(clip).play();
    }
    model.tick = (delta) => mixer.update(delta);
  }

  return model;
}

export { setupModel };
