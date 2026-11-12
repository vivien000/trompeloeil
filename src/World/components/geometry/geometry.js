import { Point3DOneEuroFilter } from './oneEuroFilter.js';

const MAX_WIDTH = 1280;
const FOCAL_LENGTH = 1430;
const DFOV = Math.PI / 3;
const DEFAULT_DISTANCE = 0.5;
const IRIS_SIZE = 0.0117;
const NUM_KEYPOINTS = 468;
const NUM_IRIS_KEYPOINTS = 5;

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const BLAZE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

function parseParams() {
  const params = new URLSearchParams(window.location.search);
  const rawDistance = Number.parseInt(params.get('distanceMethod') ?? '0', 10);
  const distanceMethod = Number.isNaN(rawDistance) ? 0 : rawDistance;
  const blazeParam = (params.get('blaze') ?? '').toLowerCase();
  const blaze = blazeParam === 'true' || blazeParam === '1';
  const useWorker = params.get('worker') !== '0';
  return { distanceMethod, blaze, useWorker };
}

function fov(dfov, w, h) {
  const hypotenuse = Math.hypot(w, h);
  const tanDfov = Math.tan(dfov / 2);
  return [
    2 * Math.atan((w * tanDfov) / hypotenuse),
    2 * Math.atan((h * tanDfov) / hypotenuse),
  ];
}

function pixelSpan(aNorm, bNorm, width, height) {
  return Math.hypot((aNorm[0] - bNorm[0]) * width, (aNorm[1] - bNorm[1]) * height);
}

class FaceTracker {
  static hasHardwareWebGL2() {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      if (!gl) return false;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg
        ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER);
      return !(
        typeof renderer === 'string' &&
        /SwiftShader|Software|llvmpipe|Basic Render/i.test(renderer)
      );
    } catch {
      return false;
    }
  }

  constructor() {
    const { distanceMethod, blaze, useWorker } = parseParams();
    this.distanceMethod = distanceMethod;
    this.blaze = blaze;
    this.useWorker = useWorker;

    this.worker = null;
    this.pendingRequests = new Map();
    this.nextRequestId = 1;

    this.mainThreadDetector = null;
    this.lastMainTimestamp = 0;

    this.video = null;
    this.stream = null;
    this.width = 0;
    this.height = 0;
    this.hfov = 0;
    this.vfov = 0;
    this.isReady = false;
    this.cameraError = null;
    this.backendMode = 'none';

    this.rawAngle1 = 0;
    this.rawAngle2 = 0;
    this.angleOffset1 = 0;
    this.angleOffset2 = 0;
    this.hasSeenFace = false;

    this.positionFilter = new Point3DOneEuroFilter({
      xyMinCutoff: 1.4,
      xyBeta: 12.0,
      zMinCutoff: 0.7,
      zBeta: 3.5,
    });
  }

  async init() {
    const [detectorReady] = await Promise.all([
      this.initDetector(),
      this.initCamera(),
    ]);

    this.isReady = Boolean(
      detectorReady && this.stream && this.width > 0 && this.height > 0
    );
    return this.isReady;
  }

  async retryCamera() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    const camOk = await this.initCamera();
    const detectorOk = Boolean(this.worker || this.mainThreadDetector) || (await this.initDetector());
    this.isReady = Boolean(detectorOk && camOk && this.width > 0 && this.height > 0);
    this.positionFilter.reset();
    return this.isReady;
  }

  setDistanceMethod(method) {
    this.distanceMethod = method;
    this.positionFilter.z.reset();
  }

  calibrate() {
    if (!this.hasSeenFace) {
      this.angleOffset1 = 0;
      this.angleOffset2 = 0;
      this.positionFilter.reset();
      return false;
    }
    this.angleOffset1 = this.rawAngle1;
    this.angleOffset2 = this.rawAngle2;
    this.positionFilter.reset();
    return true;
  }

  resetCalibration() {
    this.angleOffset1 = 0;
    this.angleOffset2 = 0;
    this.positionFilter.reset();
  }

  async initDetector() {
    const canUseWorker =
      this.useWorker &&
      window.location.protocol !== 'file:' &&
      typeof Worker !== 'undefined' &&
      typeof OffscreenCanvas !== 'undefined' &&
      typeof createImageBitmap === 'function';

    if (canUseWorker) {
      try {
        await this.initWorkerDetector();
        return true;
      } catch (workerErr) {
        console.warn('Worker face tracker unavailable, falling back to main thread:', workerErr);
        this.terminateWorker();
      }
    }

    try {
      await this.initMainThreadDetector();
      return true;
    } catch (err) {
      console.error('Failed to initialize MediaPipe face detector:', err);
      return false;
    }
  }

  initWorkerDetector() {
    return new Promise((resolve, reject) => {
      const worker = new Worker(
        new URL('./faceTrackerWorker.js', import.meta.url),
        { type: 'module' }
      );
      this.worker = worker;

      const timeoutId = setTimeout(() => {
        cleanupStartup();
        reject(new Error('Worker initialization timed out'));
      }, 60000);

      const onStartupMessage = (event) => {
        const msg = event.data;
        if (msg.type === 'ready') {
          cleanupStartup();
          this.backendMode = `worker-${msg.delegate.toLowerCase()}`;
          worker.addEventListener('message', this.handleWorkerMessage);
          resolve();
        } else if (msg.type === 'init-error') {
          cleanupStartup();
          reject(new Error(msg.message));
        }
      };

      const onStartupError = (err) => {
        cleanupStartup();
        reject(err);
      };

      const cleanupStartup = () => {
        clearTimeout(timeoutId);
        worker.removeEventListener('message', onStartupMessage);
        worker.removeEventListener('error', onStartupError);
      };

      worker.addEventListener('message', onStartupMessage);
      worker.addEventListener('error', onStartupError);
      worker.postMessage({ type: 'init', blaze: this.blaze });
    });
  }

  handleWorkerMessage = (event) => {
    const msg = event.data;
    if (msg.type === 'result' || msg.type === 'detect-error') {
      const pending = this.pendingRequests.get(msg.id);
      if (!pending) return;
      this.pendingRequests.delete(msg.id);
      if (msg.type === 'result') {
        pending.resolve(msg.features);
      } else {
        pending.reject(new Error(msg.message));
      }
    }
  };

  async initMainThreadDetector() {
    const { FaceDetector, FaceLandmarker, FilesetResolver } = await import(
      '@mediapipe/tasks-vision'
    );
    const vision = await FilesetResolver.forVisionTasks(WASM_URL);

    const createWithDelegate = async (delegate) => {
      if (this.blaze) {
        return FaceDetector.createFromOptions(vision, {
          baseOptions: { modelAssetPath: BLAZE_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.5,
        });
      }
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: FACE_LANDMARKER_MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
      });
    };

    try {
      const preferred = FaceTracker.hasHardwareWebGL2() ? 'GPU' : 'CPU';
      this.mainThreadDetector = await createWithDelegate(preferred);
      this.backendMode = `main-${preferred.toLowerCase()}`;
    } catch {
      this.mainThreadDetector = await createWithDelegate('CPU');
      this.backendMode = 'main-cpu';
    }
  }

  async initCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.cameraError = new Error('MediaDevices API not supported in this browser.');
      console.warn(this.cameraError.message);
      return false;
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
      this.cameraError = null;
      return true;
    } catch (error) {
      this.cameraError = error;
      console.warn('Could not access the camera:', error);
      return false;
    }
  }

  async detectFeatures() {
    if (!this.isReady || !this.video || this.video.readyState < 2) {
      return null;
    }

    if (this.worker) {
      const bitmap = await createImageBitmap(this.video);
      const id = this.nextRequestId++;
      return new Promise((resolve, reject) => {
        this.pendingRequests.set(id, { resolve, reject });
        this.worker.postMessage(
          { type: 'detect', id, bitmap, timestamp: performance.now() },
          [bitmap]
        );
      });
    }

    if (!this.mainThreadDetector) {
      return null;
    }

    const nextTs = Math.max(Math.floor(performance.now()), this.lastMainTimestamp + 1);
    this.lastMainTimestamp = nextTs;
    const raw = this.mainThreadDetector.detectForVideo(this.video, nextTs);
    return this.extractMainThreadFeatures(raw);
  }

  extractMainThreadFeatures(result) {
    if (this.blaze) {
      const kp = result?.detections?.[0]?.keypoints;
      if (!kp || kp.length < 2) return null;
      return {
        centerXNorm: (kp[0].x + kp[1].x) / 2,
        centerYNorm: (kp[0].y + kp[1].y) / 2,
      };
    }

    const landmarks = result?.faceLandmarks?.[0];
    if (!landmarks) return null;

    let irisPoints = null;
    if (landmarks.length >= NUM_KEYPOINTS + 2 * NUM_IRIS_KEYPOINTS) {
      irisPoints = {
        l1: [landmarks[NUM_KEYPOINTS + 1].x, landmarks[NUM_KEYPOINTS + 1].y],
        l2: [landmarks[NUM_KEYPOINTS + 2].x, landmarks[NUM_KEYPOINTS + 2].y],
        l3: [landmarks[NUM_KEYPOINTS + 3].x, landmarks[NUM_KEYPOINTS + 3].y],
        l4: [landmarks[NUM_KEYPOINTS + 4].x, landmarks[NUM_KEYPOINTS + 4].y],
        r1: [
          landmarks[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 1].x,
          landmarks[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 1].y,
        ],
        r2: [
          landmarks[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 2].x,
          landmarks[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 2].y,
        ],
        r3: [
          landmarks[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 3].x,
          landmarks[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 3].y,
        ],
        r4: [
          landmarks[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 4].x,
          landmarks[NUM_KEYPOINTS + NUM_IRIS_KEYPOINTS + 4].y,
        ],
      };
    }

    let metricDistance = null;
    const matrixData = result?.facialTransformationMatrixes?.[0]?.data;
    if (matrixData && matrixData.length >= 16) {
      const dist = Math.hypot(
        matrixData[12] / 100,
        matrixData[13] / 100,
        matrixData[14] / 100
      );
      if (Number.isFinite(dist) && dist > 0.05 && dist < 5) {
        metricDistance = dist;
      }
    }

    return {
      centerXNorm: landmarks[168].x,
      centerYNorm: landmarks[168].y,
      foreheadXNorm: landmarks[10].x,
      foreheadYNorm: landmarks[10].y,
      irisPoints,
      metricDistance,
    };
  }

  computeDistance(features) {
    if (this.blaze || this.distanceMethod === 0) {
      return DEFAULT_DISTANCE;
    }

    if (this.distanceMethod === 3 && features.metricDistance) {
      return features.metricDistance;
    }

    if (this.distanceMethod === 2 && features.foreheadXNorm !== undefined) {
      const span = pixelSpan(
        [features.centerXNorm, features.centerYNorm],
        [features.foreheadXNorm, features.foreheadYNorm],
        this.width,
        this.height
      );
      if (span > 0) {
        return ((0.06 * FOCAL_LENGTH * this.width) / MAX_WIDTH) / span;
      }
    }

    if (this.distanceMethod === 1 && features.irisPoints) {
      const { l1, l2, l3, l4, r1, r2, r3, r4 } = features.irisPoints;
      const leftDiameterY = pixelSpan(l4, l2, this.width, this.height);
      const leftDiameterX = pixelSpan(l3, l1, this.width, this.height);
      const rightDiameterY = pixelSpan(r2, r4, this.width, this.height);
      const rightDiameterX = pixelSpan(r3, r1, this.width, this.height);
      const diameter = Math.max(
        leftDiameterX,
        leftDiameterY,
        rightDiameterX,
        rightDiameterY
      );
      if (diameter > 0) {
        return ((IRIS_SIZE * FOCAL_LENGTH * this.width) / MAX_WIDTH) / diameter;
      }
    }

    return features.metricDistance || DEFAULT_DISTANCE;
  }

  async getEyePosition() {
    const features = await this.detectFeatures();
    if (!features) {
      return null;
    }

    const rawDist = Math.min(Math.max(this.computeDistance(features), 0.18), 2.0);
    const rawAngle1 = Math.atan((2 * features.centerXNorm - 1) * Math.tan(this.hfov / 2));
    const rawAngle2 = Math.atan((2 * features.centerYNorm - 1) * Math.tan(this.vfov / 2));

    this.rawAngle1 = rawAngle1;
    this.rawAngle2 = rawAngle2;
    this.hasSeenFace = true;

    const adjAngle1 = rawAngle1 - this.angleOffset1;
    const adjAngle2 = rawAngle2 - this.angleOffset2;

    const tan1 = -Math.tan(adjAngle1);
    const tan2 = -Math.tan(adjAngle2);
    const rawZ = Math.sqrt((rawDist * rawDist) / (1 + tan1 * tan1 + tan2 * tan2));
    const rawPos = [rawZ * tan1, rawZ * tan2, rawZ];

    return this.positionFilter.filter(rawPos, performance.now());
  }

  terminateWorker() {
    if (this.worker) {
      this.worker.removeEventListener('message', this.handleWorkerMessage);
      this.worker.postMessage({ type: 'dispose' });
      this.worker.terminate();
      this.worker = null;
    }
    for (const pending of this.pendingRequests.values()) {
      pending.resolve(null);
    }
    this.pendingRequests.clear();
  }

  dispose() {
    this.isReady = false;
    this.terminateWorker();
    if (this.mainThreadDetector && typeof this.mainThreadDetector.close === 'function') {
      this.mainThreadDetector.close();
      this.mainThreadDetector = null;
    }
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

export { DEFAULT_DISTANCE, FaceTracker };
