import { World } from './World/World.js';

const params = new URLSearchParams(window.location.search);
const parsedObjectId = Number.parseInt(params.get('object') ?? '0', 10);
const initialObjectId = [0, 1, 2].includes(parsedObjectId) ? parsedObjectId : 0;
const controlsParam = params.get('controls');
const displayControls = controlsParam === null ? true : controlsParam !== '0' && controlsParam !== 'false';

async function main() {
  const selector = document.querySelector('#object');
  const controls = document.querySelector('#controls');
  selector.value = String(initialObjectId);

  controls.style.visibility = displayControls ? 'visible' : 'hidden';

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return;
    }
    if (event.key.toLowerCase() === 'c') {
      controls.style.visibility =
        controls.style.visibility === 'visible' ? 'hidden' : 'visible';
    }
  });

  const container = document.querySelector('#scene-container');
  const world = new World(container);
  window.__world = world;

  world.start();
  await world.init(initialObjectId);

  selector.addEventListener('change', async () => {
    const nextObjectId = Number.parseInt(selector.value, 10);
    try {
      await world.setObject(nextObjectId);
    } catch (err) {
      console.error('Failed to switch 3D model:', err);
    }
  });
}

main().catch((err) => {
  console.error(err);
});
