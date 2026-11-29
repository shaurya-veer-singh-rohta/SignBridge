import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export interface LandmarkMlpModel {
  classes: string[];
  feature_dim: number;
  activation: string;
  mean: number[] | null;
  scale: number[] | null;
  coefs: number[][][];
  intercepts: number[][];
}

export interface BrowserGesturePrediction {
  gesture: string;
  english_text: string;
  confidence: number;
  hand_detected: boolean;
  hands_count: number;
  bbox: [number, number, number, number];
  roi_preview: string;
  top_k: Array<{ gesture: string; text: string; confidence: number }>;
  latency_ms: number;
}

const JOINT_TRIPLES: Array<[number, number, number]> = [
  [0, 1, 2], [1, 2, 3], [2, 3, 4],
  [0, 5, 6], [5, 6, 7], [6, 7, 8],
  [0, 9, 10], [9, 10, 11], [10, 11, 12],
  [0, 13, 14], [13, 14, 15], [14, 15, 16],
  [0, 17, 18], [17, 18, 19], [18, 19, 20],
];

function norm2d(a: number[], b: number[]): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return Math.hypot(dx, dy);
}

function angleCos(a: number[], b: number[], c: number[]): number {
  const v1 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const v2 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const n1 = Math.hypot(v1[0], v1[1], v1[2]);
  const n2 = Math.hypot(v2[0], v2[1], v2[2]);
  if (n1 < 1e-6 || n2 < 1e-6) return 0;
  const dot = v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2];
  return Math.max(-1, Math.min(1, dot / (n1 * n2)));
}

export function landmarksToFeatures(coords: number[][]): number[] {
  const wrist = coords[0];
  const centered = coords.map((p) => [p[0] - wrist[0], p[1] - wrist[1], p[2] - wrist[2]]);
  let palmScale = Math.hypot(centered[9][0], centered[9][1]);
  if (palmScale < 1e-5) {
    let maxD = 0;
    for (const p of centered) {
      maxD = Math.max(maxD, Math.hypot(p[0], p[1]));
    }
    palmScale = maxD + 1e-5;
  }
  const normed = centered.map((p) => [p[0] / palmScale, p[1] / palmScale, p[2] / palmScale]);

  const features: number[] = [];
  for (const p of normed) {
    features.push(p[0], p[1], p[2]);
  }
  for (const [a, b, c] of JOINT_TRIPLES) {
    features.push(angleCos(normed[a], normed[b], normed[c]));
  }

  const tips = [4, 8, 12, 16, 20];
  const mcps = [2, 5, 9, 13, 17];
  const dists: number[] = [];
  for (const t of tips) dists.push(Math.hypot(normed[t][0], normed[t][1]));
  for (let i = 0; i < tips.length; i++) dists.push(norm2d(normed[tips[i]], normed[mcps[i]]));
  for (let i = 0; i < tips.length - 1; i++) dists.push(norm2d(normed[tips[i]], normed[tips[i + 1]]));
  dists.push(norm2d(normed[4], normed[20]));
  for (let i = 0; i < 15; i++) features.push(dists[i]);

  const thumbTip = normed[4];
  for (const j of [5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20]) {
    features.push(norm2d(thumbTip, normed[j]));
  }
  features.push(normed[17][0] - normed[5][0]);
  features.push(normed[17][1] - normed[5][1]);
  features.push(norm2d(normed[8], normed[12]));

  return features;
}

function predictMlp(model: LandmarkMlpModel, rawFeatures: number[]): number[] {
  let x = rawFeatures.slice();
  if (model.mean && model.scale) {
    for (let i = 0; i < x.length; i++) {
      const s = model.scale[i] || 1;
      x[i] = (x[i] - model.mean[i]) / s;
    }
  }

  for (let layer = 0; layer < model.coefs.length; layer++) {
    const W = model.coefs[layer];
    const b = model.intercepts[layer];
    const outDim = b.length;
    const next = new Array<number>(outDim);
    const isLast = layer === model.coefs.length - 1;
    for (let j = 0; j < outDim; j++) {
      let sum = b[j];
      for (let i = 0; i < x.length; i++) {
        sum += x[i] * W[i][j];
      }
      if (!isLast && model.activation === 'relu') {
        next[j] = sum > 0 ? sum : 0;
      } else {
        next[j] = sum;
      }
    }
    x = next;
  }

  // Softmax
  let maxVal = -Infinity;
  for (const v of x) if (v > maxVal) maxVal = v;
  const exps = x.map((v) => Math.exp(v - maxVal));
  const sumExp = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sumExp);
}

let cachedLandmarker: HandLandmarker | null = null;
let cachedMlp: LandmarkMlpModel | null = null;
let initPromise: Promise<{ landmarker: HandLandmarker; mlp: LandmarkMlpModel }> | null = null;

export async function initBrowserGestureEngine(
  baseUrl: string
): Promise<{ landmarker: HandLandmarker; mlp: LandmarkMlpModel }> {
  if (cachedLandmarker && cachedMlp) {
    return { landmarker: cachedLandmarker, mlp: cachedMlp };
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const [vision, mlpRes] = await Promise.all([
      FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm'
      ),
      fetch(`${normalizedBase}models/isl_landmark_mlp.json`),
    ]);
    if (!mlpRes.ok) {
      throw new Error('Could not load browser ISL landmark classifier.');
    }
    const mlp = (await mlpRes.json()) as LandmarkMlpModel;
    const landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: `${normalizedBase}models/hand_landmarker.task`,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.45,
      minHandPresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
    cachedLandmarker = landmarker;
    cachedMlp = mlp;
    return { landmarker, mlp };
  })();

  return initPromise;
}

export function runBrowserGestureInference(
  landmarker: HandLandmarker,
  mlp: LandmarkMlpModel,
  video: HTMLVideoElement,
  roiCanvas: HTMLCanvasElement
): BrowserGesturePrediction {
  const t0 = performance.now();
  const result = landmarker.detectForVideo(video, t0);
  const hands = result.landmarks || [];
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;

  if (hands.length === 0) {
    return {
      gesture: '',
      english_text: '',
      confidence: 0,
      hand_detected: false,
      hands_count: 0,
      bbox: [0, 0, 0, 0],
      roi_preview: '',
      top_k: [],
      latency_ms: Math.round(performance.now() - t0),
    };
  }

  // Unified bounding box across detected hands
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const hand of hands) {
    for (const lm of hand) {
      if (lm.x < minX) minX = lm.x;
      if (lm.y < minY) minY = lm.y;
      if (lm.x > maxX) maxX = lm.x;
      if (lm.y > maxY) maxY = lm.y;
    }
  }

  const pad = 0.06;
  const bx = Math.max(0, Math.floor((minX - pad) * vw));
  const by = Math.max(0, Math.floor((minY - pad) * vh));
  const bx2 = Math.min(vw, Math.ceil((maxX + pad) * vw));
  const by2 = Math.min(vh, Math.ceil((maxY + pad) * vh));
  const bw = Math.max(20, bx2 - bx);
  const bh = Math.max(20, by2 - by);

  let roiPreview = '';
  const rctx = roiCanvas.getContext('2d');
  if (rctx) {
    roiCanvas.width = 100;
    roiCanvas.height = 100;
    rctx.drawImage(video, bx, by, bw, bh, 0, 0, 100, 100);
    roiPreview = roiCanvas.toDataURL('image/jpeg', 0.75);
  }

  const primaryHand = hands[0];
  const coords = primaryHand.map((lm) => [lm.x, lm.y, lm.z]);
  const features = landmarksToFeatures(coords);
  const probs = predictMlp(mlp, features);

  const ranked = probs
    .map((p, idx) => ({
      gesture: mlp.classes[idx],
      text: mlp.classes[idx].toUpperCase(),
      confidence: p,
    }))
    .sort((a, b) => b.confidence - a.confidence);

  const top = ranked[0];
  return {
    gesture: top.gesture,
    english_text: top.text,
    confidence: top.confidence,
    hand_detected: true,
    hands_count: hands.length,
    bbox: [bx, by, bw, bh],
    roi_preview: roiPreview,
    top_k: ranked.slice(0, 3),
    latency_ms: Math.round(performance.now() - t0),
  };
}
