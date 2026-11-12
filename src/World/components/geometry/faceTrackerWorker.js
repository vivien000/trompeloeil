import {
  FaceDetector,
  FaceLandmarker,
  FilesetResolver,
} from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const BLAZE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

const NUM_KEYPOINTS = 468;
const NUM_IRIS_KEYPOINTS = 5;
const SOFTWARE_RENDERER_RE = /SwiftShader|Software|llvmpipe|Basic Render/i;

let detector = null;
let isBlaze = false;
let lastTimestamp = 0;

function hasHardwareWebGL2() {
  if (typeof OffscreenCanvas === 'undefined') {
    return false;
  }
  try {
    const probe = new OffscreenCanvas(1, 1);
    const gl = probe.getContext('webgl2');
    if (!gl) {
      return false;
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg
      ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    if (typeof renderer === 'string' && SOFTWARE_RENDERER_RE.test(renderer)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function resolveVisionFileset() {
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  if (vision.wasmLoaderPath) {
    const response = await fetch(vision.wasmLoaderPath);
    if (!response.ok) {
      throw new Error(`Failed to fetch WASM loader (${response.status})`);
    }
    const loaderScript = await response.text();
    (0, eval)(`${loaderScript}\nself.ModuleFactory = ModuleFactory;`);
    vision.wasmLoaderPath = '';
  }
  return vision;
}

async function createDetector(vision, blaze, delegate) {
  const useOffscreen = delegate === 'GPU' && typeof OffscreenCanvas !== 'undefined';
  const canvasOption = useOffscreen ? { canvas: new OffscreenCanvas(1, 1) } : {};

  if (blaze) {
    return FaceDetector.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: BLAZE_MODEL_URL,
        delegate,
      },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.5,
      ...canvasOption,
    });
  }

  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: FACE_LANDMARKER_MODEL_URL,
      delegate,
    },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
    ...canvasOption,
  });
}

function extractFeatures(result, blaze) {
  if (blaze) {
    const detections = result?.detections;
    if (!detections || detections.length === 0) {
      return null;
    }
    const kp = detections[0].keypoints;
    if (!kp || kp.length < 2) {
      return null;
    }
    return {
      centerXNorm: (kp[0].x + kp[1].x) / 2,
      centerYNorm: (kp[0].y + kp[1].y) / 2,
    };
  }

  const faces = result?.faceLandmarks;
  if (!faces || faces.length === 0) {
    return null;
  }
  const landmarks = faces[0];
  const center = landmarks[168];
  const forehead = landmarks[10];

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
    const tx = matrixData[12] / 100;
    const ty = matrixData[13] / 100;
    const tz = matrixData[14] / 100;
    const dist = Math.hypot(tx, ty, tz);
    if (Number.isFinite(dist) && dist > 0.05 && dist < 5) {
      metricDistance = dist;
    }
  }

  return {
    centerXNorm: center.x,
    centerYNorm: center.y,
    foreheadXNorm: forehead.x,
    foreheadYNorm: forehead.y,
    irisPoints,
    metricDistance,
  };
}

self.addEventListener('message', async (event) => {
  const msg = event.data;

  if (msg.type === 'init') {
    try {
      isBlaze = Boolean(msg.blaze);
      const vision = await resolveVisionFileset();
      let delegate = hasHardwareWebGL2() ? 'GPU' : 'CPU';
      try {
        detector = await createDetector(vision, isBlaze, delegate);
      } catch {
        delegate = 'CPU';
        detector = await createDetector(vision, isBlaze, 'CPU');
      }
      self.postMessage({ type: 'ready', delegate });
    } catch (error) {
      self.postMessage({
        type: 'init-error',
        message: error?.message || String(error),
      });
    }
    return;
  }

  if (msg.type === 'detect') {
    const { id, bitmap, timestamp } = msg;
    try {
      if (!detector) {
        self.postMessage({ type: 'result', id, features: null });
        return;
      }
      const nextTs = Math.max(Math.floor(timestamp), lastTimestamp + 1);
      lastTimestamp = nextTs;
      const raw = detector.detectForVideo(bitmap, nextTs);
      const features = extractFeatures(raw, isBlaze);
      self.postMessage({ type: 'result', id, features });
    } catch (error) {
      self.postMessage({
        type: 'detect-error',
        id,
        message: error?.message || String(error),
      });
    } finally {
      if (bitmap && typeof bitmap.close === 'function') {
        bitmap.close();
      }
    }
    return;
  }

  if (msg.type === 'dispose') {
    if (detector && typeof detector.close === 'function') {
      detector.close();
    }
    detector = null;
  }
});
