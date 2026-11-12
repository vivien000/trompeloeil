const MAX_WIDTH = 1280;
const FOCAL_LENGTH = 1430;
const DFOV = Math.PI / 3;
const DEFAULT_DISTANCE = 0.5;
const IRIS_SIZE = 0.0117;
const NUM_KEYPOINTS = 468;
const NUM_IRIS_KEYPOINTS = 5;
const SMOOTHING = 0;
const HALF_DIAGONAL = 0.2;

function parseParams() {
  const params = new URLSearchParams(window.location.search);
  const rawDistance = Number.parseInt(params.get('distanceMethod') ?? '0', 10);
  const distanceMethod = Number.isNaN(rawDistance) ? 0 : rawDistance;
  const blazeParam = (params.get('blaze') ?? '').toLowerCase();
  const blaze = blazeParam === 'true' || blazeParam === '1';
  return { distanceMethod, blaze };
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function fov(dfov, w, h) {
  const hypotenuse = Math.hypot(w, h);
  const tanDfov = Math.tan(dfov / 2);
  return [
    2 * Math.atan((w * tanDfov) / hypotenuse),
    2 * Math.atan((h * tanDfov) / hypotenuse),
  ];
}

class FaceTracker {
  constructor() {
    const { distanceMethod, blaze } = parseParams();
    this.distanceMethod = distanceMethod;
    this.blaze = blaze;

    this.model = null;
    this.video = null;
    this.stream = null;
    this.width = 0;
    this.height = 0;
    this.hfov = 0;
    this.vfov = 0;
    this.isReady = false;
    this.cameraError = null;

    this.angle1 = 0;
    this.angle2 = 0;
    this.rawDistanceEma = 0;
    this.distance = DEFAULT_DISTANCE;
    this.step = 1;
  }

  async init() {
    await tf.setBackend('webgl');

    const modelPromise = this.blaze
      ? blazeface.load()
      : faceLandmarksDetection.load(
          faceLandmarksDetection.SupportedPackages.mediapipeFacemesh,
          {
            shouldLoadIrisModel: this.distanceMethod === 1,
            maxFaces: 1,
          }
        );

    const cameraPromise = this.initCamera();
    const [loadedModel] = await Promise.all([modelPromise, cameraPromise]);
    this.model = loadedModel;
    this.isReady = Boolean(this.model && this.stream && this.width > 0 && this.height > 0);
  }

  async initCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.cameraError = new Error('MediaDevices API not supported in this browser.');
      console.warn(this.cameraError.message);
      return;
    }

    this.video = document.querySelector('#video');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false,
      });
      this.stream = stream;
      this.video.srcObject = stream;

      if (this.video.readyState < 1) {
        await new Promise((resolve) => {
          this.video.addEventListener('loadedmetadata', resolve, { once: true });
        });
      }
      await this.video.play().catch(() => {});

      const settings = stream.getVideoTracks()[0]?.getSettings?.() || {};
      this.width = this.video.videoWidth || settings.width || 640;
      this.height = this.video.videoHeight || settings.height || 480;
      [this.hfov, this.vfov] = fov(DFOV, this.width, this.height);
    } catch (error) {
      this.cameraError = error;
      console.warn('Could not access the camera:', error);
    }
  }

  async getLocation() {
    if (!this.isReady || !this.video || this.video.readyState < 2) {
      return null;
    }

    let predictions;
    if (this.blaze) {
      predictions = await this.model.estimateFaces(this.video, false);
    } else {
      predictions = await this.model.estimateFaces({
        input: this.video,
        predictIrises: this.distanceMethod === 1,
        flipHorizontal: false,
      });
    }

    if (!predictions || predictions.length === 0) {
      return null;
    }

    let centerX;
    let centerY;
    let keypoints;
    let foreheadX;
    let foreheadY;

    if (this.blaze) {
      centerX = (predictions[0].landmarks[0][0] + predictions[0].landmarks[1][0]) / 2;
      centerY = (predictions[0].landmarks[0][1] + predictions[0].landmarks[1][1]) / 2;
    } else {
      keypoints = predictions[0].scaledMesh;
      centerX = keypoints[168][0];
      centerY = keypoints[168][1];
      foreheadX = keypoints[10][0];
      foreheadY = keypoints[10][1];
    }

    let d = DEFAULT_DISTANCE;
    if (this.distanceMethod === 0 || this.blaze) {
      d = DEFAULT_DISTANCE;
    } else if (this.distanceMethod === 2) {
      const span = Math.hypot(centerX - foreheadX, centerY - foreheadY);
      if (span > 0) {
        d = ((0.06 * FOCAL_LENGTH * this.width) / MAX_WIDTH) / span;
      }
    } else if (keypoints && keypoints.length > NUM_KEYPOINTS) {
      const leftDiameterY = distance(
        keypoints[NUM_KEYPOINTS + 4],
        keypoints[NUM_KEYPOINTS + 2]
      );
      const leftDiameterX = distance(
        keypoints[NUM_KEYPOINTS + 3],
        keypoints[NUM_KEYPOINTS + 1]
      );
      let diameter = Math.max(leftDiameterX, leftDiameterY);

      if (keypoints.length > NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS) {
        const rightDiameterY = distance(
          keypoints[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 2],
          keypoints[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 4]
        );
        const rightDiameterX = distance(
          keypoints[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 3],
          keypoints[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 1]
        );
        diameter = Math.max(diameter, rightDiameterX, rightDiameterY);
      }
      if (diameter > 0) {
        d = ((IRIS_SIZE * FOCAL_LENGTH * this.width) / MAX_WIDTH) / diameter;
      }
    }

    return [
      Math.atan(((2 * (centerX - this.width / 2)) / this.width) * Math.tan(this.hfov / 2)),
      Math.atan(((2 * (centerY - this.height / 2)) / this.height) * Math.tan(this.vfov / 2)),
      d,
    ];
  }

  async getCameraParameters() {
    const result = await this.getLocation();
    if (result === null) {
      return null;
    }

    const [angle1, angle2, dist] = result;
    this.angle1 = angle1;
    this.angle2 = angle2;

    if (SMOOTHING > 0) {
      this.rawDistanceEma = (1 - SMOOTHING) * dist + SMOOTHING * this.rawDistanceEma;
      const biasCorrection = 1 - Math.pow(SMOOTHING, this.step);
      this.distance = this.rawDistanceEma / biasCorrection;
    } else {
      this.distance = dist;
    }
    this.step += 1;

    const d = this.distance;
    const tan1 = -Math.tan(this.angle1);
    const tan2 = -Math.tan(this.angle2);
    const z = Math.sqrt((d * d) / (1 + tan1 * tan1 + tan2 * tan2));
    const cameraPosition = [z * tan1, z * tan2, z];
    const verticalFov = (180 / Math.PI) * 2 * Math.atan(HALF_DIAGONAL / d);
    return [cameraPosition, verticalFov];
  }

  dispose() {
    this.isReady = false;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
  }
}

export { FaceTracker };
