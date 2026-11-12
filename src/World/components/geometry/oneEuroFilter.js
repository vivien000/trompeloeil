function smoothingFactor(deltaSeconds, cutoffHz) {
  const r = 2 * Math.PI * cutoffHz * deltaSeconds;
  return r / (r + 1);
}

class LowPassFilter {
  constructor() {
    this.initialized = false;
    this.hatXPrev = 0;
  }

  filter(value, alpha) {
    if (!this.initialized) {
      this.initialized = true;
      this.hatXPrev = value;
      return value;
    }
    const hatX = alpha * value + (1 - alpha) * this.hatXPrev;
    this.hatXPrev = hatX;
    return hatX;
  }

  lastValue() {
    return this.hatXPrev;
  }

  reset() {
    this.initialized = false;
    this.hatXPrev = 0;
  }
}

class OneEuroFilter {
  constructor({ minCutoff = 1.0, beta = 0.0, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xFilter = new LowPassFilter();
    this.dxFilter = new LowPassFilter();
    this.lastTimeSec = null;
  }

  filter(value, timestampMs = performance.now()) {
    const nowSec = timestampMs / 1000;
    if (this.lastTimeSec === null) {
      this.lastTimeSec = nowSec;
      this.dxFilter.filter(0, 1);
      return this.xFilter.filter(value, 1);
    }

    const dt = Math.max(nowSec - this.lastTimeSec, 1e-4);
    this.lastTimeSec = nowSec;

    const dx = (value - this.xFilter.lastValue()) / dt;
    const edx = this.dxFilter.filter(dx, smoothingFactor(dt, this.dCutoff));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, smoothingFactor(dt, cutoff));
  }

  reset() {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTimeSec = null;
  }
}

class Point3DOneEuroFilter {
  constructor({
    xyMinCutoff = 1.2,
    xyBeta = 10.0,
    zMinCutoff = 0.8,
    zBeta = 4.0,
    dCutoff = 1.0,
  } = {}) {
    this.x = new OneEuroFilter({ minCutoff: xyMinCutoff, beta: xyBeta, dCutoff });
    this.y = new OneEuroFilter({ minCutoff: xyMinCutoff, beta: xyBeta, dCutoff });
    this.z = new OneEuroFilter({ minCutoff: zMinCutoff, beta: zBeta, dCutoff });
  }

  filter([px, py, pz], timestampMs = performance.now()) {
    return [
      this.x.filter(px, timestampMs),
      this.y.filter(py, timestampMs),
      this.z.filter(pz, timestampMs),
    ];
  }

  reset() {
    this.x.reset();
    this.y.reset();
    this.z.reset();
  }
}

export { OneEuroFilter, Point3DOneEuroFilter };
