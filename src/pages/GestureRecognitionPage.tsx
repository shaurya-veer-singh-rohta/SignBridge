import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Delete,
  Eraser,
  FlipHorizontal2,
  Space,
  Volume2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiUrl, staticIslSignImageUrl } from '../api/client';
import {
  initBrowserGestureEngine,
  runBrowserGestureInference,
  type LandmarkMlpModel,
} from '../utils/browserGesture';
import type { HandLandmarker } from '@mediapipe/tasks-vision';

interface PredictionTopItem {
  gesture: string;
  text: string;
  confidence: number;
}

interface GesturePrediction {
  gesture: string;
  english_text: string;
  confidence: number;
  hand_detected: boolean;
  hands_count?: number;
  bbox: [number, number, number, number];
  guide_bbox: [number, number, number, number];
  all_landmarks?: Array<Array<[number, number]>>;
  top3: PredictionTopItem[];
  probs?: number[];
  latency_ms: number;
  roi_preview?: string;
}

interface ModelInfo {
  ready: boolean;
  classes?: string[];
  num_classes?: number;
  architecture?: string;
  error?: string;
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const CLASSROOM_VOCABULARY = [
  'HELLO', 'HELP', 'YES', 'NO', 'PLEASE', 'THANK', 'THANKS', 'SORRY',
  'QUESTION', 'REPEAT', 'SLOW', 'UNDERSTAND', 'WATER', 'CLASS', 'BOOK',
  'READ', 'WRITE', 'TEACHER', 'STUDENT', 'GOOD', 'MORNING', 'LEARN',
  'NAME', 'WHAT', 'WHERE', 'WHEN', 'WHY', 'HOW', 'STOP', 'WAIT',
];

const STABLE_FRAMES_REQUIRED = 5;
const REPEAT_COOLDOWN_MS = 1500;

export function GestureRecognitionPage() {
  const { speakText, announce } = useApp();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);

  // Strong EMA probability smoothing + hysteresis to prevent jitter
  const emaProbsRef = useRef<number[] | null>(null);
  const displayedIdxRef = useRef<number | null>(null);
  const classesRef = useRef<string[]>([]);
  const stableCandidateRef = useRef<string | null>(null);
  const stableCountRef = useRef(0);
  const lastAppendedCharRef = useRef<string | null>(null);
  const lastAppendedAtRef = useRef(0);

  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [mirrorView, setMirrorView] = useState(true);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.55);
  const [prediction, setPrediction] = useState<GesturePrediction | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [outputText, setOutputText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mirrorRef = useRef(mirrorView);
  const thresholdRef = useRef(confidenceThreshold);
  useEffect(() => {
    mirrorRef.current = mirrorView;
  }, [mirrorView]);
  useEffect(() => {
    thresholdRef.current = confidenceThreshold;
  }, [confidenceThreshold]);

  const browserModeRef = useRef(false);
  const browserEngineRef = useRef<{ landmarker: HandLandmarker; mlp: LandmarkMlpModel } | null>(
    null
  );
  const roiCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch(apiUrl('/api/gesture/info'))
      .then((r) => {
        if (!r.ok) throw new Error('Backend unavailable');
        return r.json();
      })
      .then((data: ModelInfo) => {
        if (active && data.ready) {
          browserModeRef.current = false;
          setModelInfo(data);
          if (data.classes) classesRef.current = data.classes;
        } else {
          throw new Error('Backend model not ready');
        }
      })
      .catch(async () => {
        try {
          const engine = await initBrowserGestureEngine(import.meta.env.BASE_URL || '/');
          if (!active) return;
          browserModeRef.current = true;
          browserEngineRef.current = engine;
          classesRef.current = engine.mlp.classes;
          setModelInfo({
            ready: true,
            num_classes: engine.mlp.classes.length,
            classes: engine.mlp.classes,
          });
        } catch {
          if (active) {
            setModelInfo({
              ready: false,
              error: 'Unable to initialize ISL gesture recognition model.',
            });
          }
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const wordSuggestions = useMemo(() => {
    const parts = outputText.split(/\s+/);
    const currentWord = (parts[parts.length - 1] ?? '').toUpperCase();
    if (!currentWord) return ['HELLO', 'HELP', 'PLEASE', 'THANKS'];
    return CLASSROOM_VOCABULARY.filter(
      (w) => w.startsWith(currentWord) && w !== currentWord
    ).slice(0, 4);
  }, [outputText]);

  const applySuggestion = (word: string) => {
    setOutputText((prev) => {
      const idx = prev.lastIndexOf(' ');
      if (idx === -1) return `${word} `;
      return `${prev.slice(0, idx + 1)}${word} `;
    });
    lastAppendedCharRef.current = null;
  };

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    const overlay = overlayRef.current;
    if (overlay) {
      const ctx = overlay.getContext('2d');
      ctx?.clearRect(0, 0, overlay.width, overlay.height);
    }
    emaProbsRef.current = null;
    displayedIdxRef.current = null;
    setCameraActive(false);
    announce('Webcam stopped.');
  }, [announce]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const drawOverlay = useCallback(
    (pred: GesturePrediction, labelText: string, confVal: number) => {
      const video = videoRef.current;
      const overlay = overlayRef.current;
      if (!video || !overlay || !video.videoWidth || !video.videoHeight) return;

      if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
        overlay.width = video.videoWidth;
        overlay.height = video.videoHeight;
      }
      const ctx = overlay.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, overlay.width, overlay.height);

      const [gx, gy, gw, gh] = pred.guide_bbox;
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.strokeRect(gx, gy, gw, gh);
      ctx.restore();

      if (pred.all_landmarks && pred.all_landmarks.length > 0) {
        const w = overlay.width;
        const h = overlay.height;
        for (const handPts of pred.all_landmarks) {
          if (handPts.length !== 21) continue;
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#22c55e';
          for (const [a, b] of HAND_CONNECTIONS) {
            const ptA = handPts[a];
            const ptB = handPts[b];
            ctx.beginPath();
            ctx.moveTo(ptA[0] * w, ptA[1] * h);
            ctx.lineTo(ptB[0] * w, ptB[1] * h);
            ctx.stroke();
          }
          ctx.fillStyle = '#ef4444';
          for (const [lx, ly] of handPts) {
            ctx.beginPath();
            ctx.arc(lx * w, ly * h, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Only draw the green box & label when MediaPipe confirms real hand(s) (never on face/background)
      if (!pred.hand_detected) {
        return;
      }

      const [x, y, bw, bh] = pred.bbox;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#22c55e';
      ctx.strokeRect(x, y, bw, bh);

      const label = `${labelText} (${Math.round(confVal * 100)}%)`;
      ctx.font = 'bold 16px sans-serif';
      const textW = ctx.measureText(label).width + 16;
      ctx.fillStyle = '#15803d';
      ctx.fillRect(x, Math.max(0, y - 28), textW, 26);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, x + 8, Math.max(18, y - 9));
    },
    []
  );

  const processFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!streamRef.current || inFlightRef.current || !video || video.readyState < 2) {
      return;
    }
    inFlightRef.current = true;
    try {
      let data: GesturePrediction;

      if (browserModeRef.current && browserEngineRef.current) {
        if (!roiCanvasRef.current) {
          roiCanvasRef.current = document.createElement('canvas');
        }
        const browserPred = runBrowserGestureInference(
          browserEngineRef.current.landmarker,
          browserEngineRef.current.mlp,
          video,
          roiCanvasRef.current
        );
        const guideSide = Math.round(Math.min(video.videoWidth, video.videoHeight) * 0.72);
        const gx = Math.round((video.videoWidth - guideSide) / 2);
        const gy = Math.round((video.videoHeight - guideSide) / 2);
        data = {
          ...browserPred,
          top3: browserPred.top_k,
          guide_bbox: [gx, gy, guideSide, guideSide],
        };
      } else {
        if (!captureCanvasRef.current) {
          captureCanvasRef.current = document.createElement('canvas');
        }
        const canvas = captureCanvasRef.current;
        const targetW = Math.min(video.videoWidth, 480);
        const targetH = Math.round((video.videoHeight / video.videoWidth) * targetW);
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.save();
        if (mirrorRef.current) {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();

        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        const res = await fetch(apiUrl('/api/gesture/predict'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: dataUrl, preview: true }),
        });
        const apiData = (await res.json()) as GesturePrediction & { error?: string };
        if (!res.ok) {
          throw new Error(apiData.error || 'Gesture prediction failed.');
        }

        const scaleX = video.videoWidth / targetW;
        const scaleY = video.videoHeight / targetH;
        const scaleBox = (b: [number, number, number, number]): [number, number, number, number] => [
          Math.round(b[0] * scaleX),
          Math.round(b[1] * scaleY),
          Math.round(b[2] * scaleX),
          Math.round(b[3] * scaleY),
        ];
        apiData.bbox = scaleBox(apiData.bbox);
        apiData.guide_bbox = scaleBox(apiData.guide_bbox);
        data = apiData;
      }

      // Strong EMA smoothing (alpha = 0.25) + hysteresis to keep predictions rock-steady
      let smoothedText = data.english_text;
      let smoothedGesture = data.gesture;
      let smoothedConf = data.confidence;

      if (data.hand_detected && data.probs && classesRef.current.length === data.probs.length) {
        if (!emaProbsRef.current) {
          emaProbsRef.current = [...data.probs];
        } else {
          const alpha = 0.28;
          emaProbsRef.current = emaProbsRef.current.map(
            (prev, idx) => alpha * data.probs![idx] + (1 - alpha) * prev
          );
        }

        let bestIdx = 0;
        for (let i = 1; i < emaProbsRef.current.length; i += 1) {
          if (emaProbsRef.current[i] > emaProbsRef.current[bestIdx]) bestIdx = i;
        }

        // Hysteresis: only switch away from current letter if new letter is meaningfully stronger
        if (displayedIdxRef.current !== null && displayedIdxRef.current !== bestIdx) {
          const currentScore = emaProbsRef.current[displayedIdxRef.current];
          const newScore = emaProbsRef.current[bestIdx];
          if (newScore < currentScore + 0.06) {
            bestIdx = displayedIdxRef.current;
          }
        }
        displayedIdxRef.current = bestIdx;

        smoothedGesture = classesRef.current[bestIdx];
        smoothedText = smoothedGesture.toUpperCase();
        smoothedConf = emaProbsRef.current[bestIdx];
      } else if (!data.hand_detected) {
        emaProbsRef.current = null;
        displayedIdxRef.current = null;
      }

      setPrediction({
        ...data,
        gesture: smoothedGesture,
        english_text: smoothedText,
        confidence: smoothedConf,
      });
      drawOverlay(data, smoothedText, smoothedConf);

      const now = Date.now();
      if (data.hand_detected && smoothedConf >= thresholdRef.current) {
        if (stableCandidateRef.current === smoothedText) {
          stableCountRef.current += 1;
        } else {
          stableCandidateRef.current = smoothedText;
          stableCountRef.current = 1;
        }
        setHoldProgress(Math.min(100, Math.round((stableCountRef.current / STABLE_FRAMES_REQUIRED) * 100)));

        if (
          stableCountRef.current >= STABLE_FRAMES_REQUIRED &&
          (smoothedText !== lastAppendedCharRef.current ||
            now - lastAppendedAtRef.current >= REPEAT_COOLDOWN_MS)
        ) {
          setOutputText((prev) => prev + smoothedText);
          lastAppendedCharRef.current = smoothedText;
          lastAppendedAtRef.current = now;
          stableCountRef.current = 0;
          setHoldProgress(0);
        }
      } else {
        stableCandidateRef.current = null;
        stableCountRef.current = 0;
        setHoldProgress(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inference error');
    } finally {
      inFlightRef.current = false;
    }
  }, [drawOverlay]);

  const startCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Webcam API (getUserMedia) is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      announce('Webcam started for single-hand live ISL gesture recognition.');
      timerRef.current = window.setInterval(() => {
        void processFrame();
      }, 90);
    } catch (err) {
      setError(
        `Unable to access webcam: ${
          err instanceof Error ? err.message : 'Permission denied or no camera found.'
        }`
      );
    }
  };

  const handleClearText = () => {
    setOutputText('');
    stableCandidateRef.current = null;
    stableCountRef.current = 0;
    lastAppendedCharRef.current = null;
    announce('Cleared recognized text.');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            Live ISL Hand Gesture Recognition
          </h1>
          {modelInfo?.ready === false && modelInfo?.error && (
            <p className="text-sm text-red-300">{modelInfo.error}</p>
          )}
        </div>

        <div
          role="status"
          aria-label={cameraActive ? 'Camera active' : 'Camera stopped'}
          title={cameraActive ? 'Camera active' : 'Camera stopped'}
          className="flex items-center gap-2"
        >
          <span
            className={`w-3 h-3 rounded-full transition-colors ${
              cameraActive
                ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.85)]'
                : 'bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.75)]'
            }`}
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-sm text-red-300 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Live webcam feed"
          className="lg:col-span-7 sb-surface border sb-border rounded-xl p-4 sm:p-5 space-y-4"
        >
          <div className="relative w-full aspect-[4/3] bg-slate-950 rounded-xl overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{ transform: mirrorView ? 'scaleX(-1)' : 'none' }}
              className="absolute inset-0 w-full h-full object-cover"
            />
            <canvas
              ref={overlayRef}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 text-sm p-6 text-center">
                <Camera className="w-8 h-8 mb-2 text-slate-400" aria-hidden />
                <p>Click &ldquo;Start Camera&rdquo; and hold one hand steady in the center box.</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={cameraActive || modelInfo?.ready === false}
              onClick={() => void startCamera()}
              title="Start Camera"
              aria-label="Start Camera"
              className="sb-btn-primary p-3 rounded-lg inline-flex items-center justify-center disabled:opacity-45 min-h-11 min-w-11"
            >
              <Camera className="w-5 h-5" aria-hidden />
            </button>

            <button
              type="button"
              disabled={!cameraActive}
              onClick={stopCamera}
              title="Stop Camera"
              aria-label="Stop Camera"
              className="p-3 rounded-lg border sb-border hover:bg-white/[0.06] disabled:opacity-45 inline-flex items-center justify-center min-h-11 min-w-11"
            >
              <CameraOff className="w-5 h-5" aria-hidden />
            </button>

            <button
              type="button"
              onClick={() => {
                setOutputText((p) => p + ' ');
                lastAppendedCharRef.current = null;
              }}
              title="Space"
              aria-label="Space"
              className="p-3 rounded-lg border sb-border hover:bg-white/[0.06] inline-flex items-center justify-center min-h-11 min-w-11"
            >
              <Space className="w-5 h-5" aria-hidden />
            </button>

            <button
              type="button"
              onClick={() => {
                setOutputText((p) => p.slice(0, -1));
                lastAppendedCharRef.current = null;
              }}
              title="Backspace"
              aria-label="Backspace"
              className="p-3 rounded-lg border sb-border hover:bg-white/[0.06] inline-flex items-center justify-center min-h-11 min-w-11"
            >
              <Delete className="w-5 h-5" aria-hidden />
            </button>

            <button
              type="button"
              onClick={handleClearText}
              title="Clear Text"
              aria-label="Clear Text"
              className="p-3 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-500/15 inline-flex items-center justify-center min-h-11 min-w-11"
            >
              <Eraser className="w-5 h-5" aria-hidden />
            </button>

            <button
              type="button"
              aria-pressed={mirrorView}
              onClick={() => setMirrorView((m) => !m)}
              title="Mirror webcam view"
              aria-label="Mirror webcam view"
              className={`p-3 rounded-lg border inline-flex items-center justify-center min-h-11 min-w-11 transition-colors ${
                mirrorView
                  ? 'bg-[#648BFF]/20 border-[#648BFF]/50 text-[#9DB5FF]'
                  : 'sb-border hover:bg-white/[0.06] sb-text-secondary'
              }`}
            >
              <FlipHorizontal2 className="w-5 h-5" aria-hidden />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-2 border-t sb-border text-xs sb-text-secondary">
            <label className="inline-flex items-center gap-2.5">
              <span>Confidence threshold:</span>
              <input
                type="range"
                min={0.35}
                max={0.9}
                step={0.05}
                value={confidenceThreshold}
                onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
                className="accent-[#648BFF]"
              />
              <span className="font-mono-tabular font-semibold">
                {Math.round(confidenceThreshold * 100)}%
              </span>
            </label>
          </div>
        </section>

        <section
          aria-label="Recognition results and English text output"
          className="lg:col-span-5 sb-surface border sb-border rounded-xl p-4 sm:p-5 space-y-4"
        >
          <div className="grid grid-cols-2 gap-3 items-stretch">
            <div className="p-3 rounded-lg sb-surface-muted border sb-border">
              <div className="text-xs sb-text-muted">Predicted Letter</div>
              <div className="font-display font-bold text-2xl font-mono-tabular mt-1">
                {prediction ? prediction.english_text : '—'}
              </div>
            </div>

            <div className="p-3 rounded-lg sb-surface-muted border sb-border">
              <div className="text-xs sb-text-muted">Confidence</div>
              <div className="font-display font-bold text-2xl font-mono-tabular mt-1">
                {prediction ? `${(prediction.confidence * 100).toFixed(1)}%` : '—'}
              </div>
            </div>

            <div
              className="rounded-lg border sb-border bg-[#08090C] overflow-hidden flex flex-col items-center justify-center aspect-square relative"
              title="Live 100x100 hand crop sent to model"
            >
              {prediction?.roi_preview ? (
                <img
                  src={prediction.roi_preview}
                  alt="Cropped hand region sent to classifier"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-[11px] text-slate-400 text-center px-2">Live ROI</span>
              )}
            </div>

            <div
              className="rounded-lg border sb-border bg-[#08090C] overflow-hidden flex flex-col items-center justify-center aspect-square relative"
              title="Reference ISL sign from dataset_ISL"
            >
              {prediction?.hand_detected && prediction.gesture ? (
                <img
                  src={apiUrl(`/api/isl/sign-image/${prediction.gesture}`)}
                  onError={(e) => {
                    const fallback = staticIslSignImageUrl(prediction.gesture, 'dataset_isl');
                    if (!e.currentTarget.src.endsWith(fallback)) {
                      e.currentTarget.src = fallback;
                    }
                  }}
                  alt={`Dataset reference sign for ${prediction.english_text}`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-[11px] text-slate-400 text-center px-2">Dataset Ref</span>
              )}
            </div>
          </div>

          {/* Hold-steady lock progress bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] sb-text-muted">
              <span>Hold sign steady to lock letter</span>
              <span className="font-mono-tabular">{holdProgress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#648BFF] transition-all duration-75"
                style={{ width: `${holdProgress}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="gesture-output-text" className="text-sm font-semibold">
                Converted English Text
              </label>
              <button
                type="button"
                disabled={!outputText.trim()}
                onClick={() => speakText(outputText, 'aac', { isAutoTriggered: false })}
                className="px-3 py-1.5 rounded-lg border sb-border text-xs font-semibold hover:bg-white/[0.06] disabled:opacity-45 inline-flex items-center gap-1.5"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden />
                Speak Text
              </button>
            </div>
            <textarea
              id="gesture-output-text"
              readOnly
              value={outputText}
              placeholder="Recognized ISL letters and words will appear here..."
              className="w-full min-h-32 p-3.5 rounded-lg border sb-border sb-surface text-lg font-semibold tracking-wide"
            />
          </div>

          {wordSuggestions.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium sb-text-muted">Word Suggestions</div>
              <div className="flex flex-wrap gap-1.5">
                {wordSuggestions.map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => applySuggestion(word)}
                    className="px-3 py-1.5 rounded-md border sb-border sb-surface-muted text-xs font-semibold hover:border-[#648BFF]/60 hover:bg-[#648BFF]/15"
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="text-xs sb-text-muted">
            Top predictions:{' '}
            {prediction?.top3
              ? prediction.top3
                  .map((t) => `${t.text} (${Math.round(t.confidence * 100)}%)`)
                  .join(' · ')
              : '—'}
          </div>
        </section>
      </div>
    </div>
  );
}
