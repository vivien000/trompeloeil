import { DEFAULT_DISTANCE } from '../components/geometry/geometry.js';

const MAX_OFFSET_X = 0.28;
const MAX_OFFSET_Y = 0.18;
const MIN_Z = 0.24;
const MAX_Z = 0.95;
const LERP_FACTOR = 0.16;

class PointerController {
  constructor(targetElement, onUpdate) {
    this.targetElement = targetElement;
    this.onUpdate = onUpdate;
    this.enabled = false;

    this.targetX = 0;
    this.targetY = 0;
    this.targetZ = DEFAULT_DISTANCE;

    this.currentX = 0;
    this.currentY = 0;
    this.currentZ = DEFAULT_DISTANCE;

    this.handlePointerMove = (event) => {
      if (!this.enabled) return;
      const rect = this.targetElement.getBoundingClientRect();
      const nx = ((event.clientX - rect.left) / (rect.width || 1)) * 2 - 1;
      const ny = -(((event.clientY - rect.top) / (rect.height || 1)) * 2 - 1);
      this.targetX = Math.max(-1, Math.min(1, nx)) * MAX_OFFSET_X;
      this.targetY = Math.max(-1, Math.min(1, ny)) * MAX_OFFSET_Y;
    };

    this.handleWheel = (event) => {
      if (!this.enabled) return;
      this.targetZ = Math.max(
        MIN_Z,
        Math.min(MAX_Z, this.targetZ + Math.sign(event.deltaY) * 0.035)
      );
    };

    this.handleOrientation = (event) => {
      if (!this.enabled || event.gamma === null || event.beta === null) return;
      const nx = Math.max(-1, Math.min(1, event.gamma / 30));
      const ny = Math.max(-1, Math.min(1, (45 - event.beta) / 30));
      this.targetX = nx * MAX_OFFSET_X;
      this.targetY = ny * MAX_OFFSET_Y;
    };

    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    this.targetElement.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('deviceorientation', this.handleOrientation, { passive: true });
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled) {
      this.onUpdate(this.currentX, this.currentY, this.currentZ);
    }
  }

  reset() {
    this.targetX = 0;
    this.targetY = 0;
    this.targetZ = DEFAULT_DISTANCE;
    this.currentX = 0;
    this.currentY = 0;
    this.currentZ = DEFAULT_DISTANCE;
    if (this.enabled) {
      this.onUpdate(0, 0, DEFAULT_DISTANCE);
    }
  }

  tick() {
    if (!this.enabled) return;
    this.currentX += (this.targetX - this.currentX) * LERP_FACTOR;
    this.currentY += (this.targetY - this.currentY) * LERP_FACTOR;
    this.currentZ += (this.targetZ - this.currentZ) * LERP_FACTOR;
    this.onUpdate(this.currentX, this.currentY, this.currentZ);
  }

  dispose() {
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.targetElement.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('deviceorientation', this.handleOrientation);
  }
}

export { PointerController };
