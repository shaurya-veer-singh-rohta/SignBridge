#!/usr/bin/env python3
"""
6. Real-Time Hand Gesture Recognition (Strict Hand-Only Detection)

Uses MediaPipe 21-Landmark HandLandmarker EXCLUSIVELY (no YCrCb skin-color
fallback that could mistake a face for a hand). When 1 or 2 hands are detected,
encloses them in ONE unified green square and classifies them with the
35-class Indian + dataset_ISL model. When no hand is present, returns
hand_detected=False with no prediction.
"""

from __future__ import annotations

import argparse
import base64
import time
from pathlib import Path
from typing import Any

import cv2
import joblib
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

from preprocess import extract_hand_features

MODELS_DIR = Path(__file__).resolve().parent / "models"
DEFAULT_MODEL_PATH = MODELS_DIR / "isl_gesture_model.joblib"
DEFAULT_TASK_PATH = MODELS_DIR / "hand_landmarker.task"

_HAND_DETECTOR: vision.HandLandmarker | None = None
_SMOOTH_BBOX: tuple[float, float, float, float] | None = None


def _init_mediapipe() -> None:
    global _HAND_DETECTOR
    if _HAND_DETECTOR is None:
        if not DEFAULT_TASK_PATH.exists():
            raise FileNotFoundError(f"MediaPipe hand_landmarker.task not found at {DEFAULT_TASK_PATH}")
        opts = vision.HandLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(DEFAULT_TASK_PATH)),
            num_hands=2,
            min_hand_detection_confidence=0.50,
            min_hand_presence_confidence=0.50,
            min_tracking_confidence=0.50,
        )
        _HAND_DETECTOR = vision.HandLandmarker.create_from_options(opts)


def load_trained_artifact(model_path: Path) -> dict[str, Any]:
    if not model_path.exists():
        raise FileNotFoundError(
            f"Trained model not found at {model_path}. "
            "Run preprocess.py and train.py before starting the webcam app."
        )
    artifact = joblib.load(model_path)
    if "pipeline" not in artifact or "classes" not in artifact:
        raise ValueError(f"Invalid model artifact format in {model_path}.")
    _init_mediapipe()
    return artifact


def _smooth_box(
    raw_box: tuple[int, int, int, int],
    w: int,
    h: int,
    alpha: float = 0.35,
) -> tuple[int, int, int, int]:
    """Exponentially smooth the unified green bounding box so the crop stays steady."""
    global _SMOOTH_BBOX
    if _SMOOTH_BBOX is None:
        _SMOOTH_BBOX = tuple(float(v) for v in raw_box)  # type: ignore[assignment]
    else:
        _SMOOTH_BBOX = tuple(
            alpha * float(n) + (1.0 - alpha) * float(p)
            for n, p in zip(raw_box, _SMOOTH_BBOX)
        )  # type: ignore[assignment]

    x1 = max(0, min(w - 20, int(round(_SMOOTH_BBOX[0]))))
    y1 = max(0, min(h - 20, int(round(_SMOOTH_BBOX[1]))))
    bw = max(20, min(w - x1, int(round(_SMOOTH_BBOX[2]))))
    bh = max(20, min(h - y1, int(round(_SMOOTH_BBOX[3]))))
    return (x1, y1, bw, bh)


def detect_hands_strict(
    frame_bgr: np.ndarray,
) -> tuple[
    np.ndarray | None,
    tuple[int, int, int, int],
    tuple[int, int, int, int],
    bool,
    list[np.ndarray],
]:
    """
    Strictly detect real hands using MediaPipe HandLandmarker (21 landmarks).
    Never falls back to skin-color segmentation so faces are NEVER mistaken for hands.
    """
    global _SMOOTH_BBOX
    h, w = frame_bgr.shape[:2]
    roi_size = int(min(h, w) * 0.72)
    rx1 = max(0, (w - roi_size) // 2)
    ry1 = max(0, (h - roi_size) // 2)
    rx2 = min(w, rx1 + roi_size)
    ry2 = min(h, ry1 + roi_size)
    guide_bbox = (int(rx1), int(ry1), int(rx2 - rx1), int(ry2 - ry1))

    if _HAND_DETECTOR is not None:
        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        res = _HAND_DETECTOR.detect(mp_img)
        if res.hand_landmarks:
            all_pts: list[np.ndarray] = []
            for lm_list in res.hand_landmarks:
                pts = np.array([[lm.x, lm.y, lm.z] for lm in lm_list], dtype=np.float32)
                all_pts.append(pts)

            combined = np.vstack(all_pts)
            xs = combined[:, 0] * w
            ys = combined[:, 1] * h
            min_x, max_x = float(xs.min()), float(xs.max())
            min_y, max_y = float(ys.min()), float(ys.max())
            side = max(int(max(max_x - min_x, max_y - min_y) * 1.16), 64)
            cx = (min_x + max_x) / 2.0
            cy = (min_y + max_y) / 2.0
            raw_x1 = max(0, int(cx - side / 2.0))
            raw_y1 = max(0, int(cy - side / 2.0))
            raw_x2 = min(w, raw_x1 + side)
            raw_y2 = min(h, raw_y1 + side)
            bx, by, bw, bh = _smooth_box((raw_x1, raw_y1, raw_x2 - raw_x1, raw_y2 - raw_y1), w, h)
            crop = frame_bgr[by : by + bh, bx : bx + bw]
            if crop.size > 0:
                return crop, (bx, by, bw, bh), guide_bbox, True, all_pts

    _SMOOTH_BBOX = None
    return None, guide_bbox, guide_bbox, False, []


def predict_frame(
    frame_bgr: np.ndarray,
    artifact: dict[str, Any],
    include_preview: bool = False,
) -> dict[str, Any]:
    t0 = time.perf_counter()

    orig_h, orig_w = frame_bgr.shape[:2]
    scale = 1.0
    if orig_w > 480:
        scale = orig_w / 480.0
        proc_frame = cv2.resize(
            frame_bgr,
            (480, max(1, int(orig_h / scale))),
            interpolation=cv2.INTER_AREA,
        )
    else:
        proc_frame = frame_bgr

    crop, bbox_proc, guide_proc, hand_detected, all_landmarks = detect_hands_strict(proc_frame)

    def _rescale(b: tuple[int, int, int, int]) -> list[int]:
        return [
            int(round(b[0] * scale)),
            int(round(b[1] * scale)),
            int(round(b[2] * scale)),
            int(round(b[3] * scale)),
        ]

    # Do NOT run classifier when no hand is detected (prevents face/background predictions)
    if not hand_detected or crop is None:
        return {
            "gesture": "",
            "english_text": "—",
            "confidence": 0.0,
            "hand_detected": False,
            "hands_count": 0,
            "bbox": _rescale(guide_proc),
            "guide_bbox": _rescale(guide_proc),
            "all_landmarks": [],
            "top3": [],
            "probs": [],
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        }

    crop_100 = cv2.resize(crop, (128, 128), interpolation=cv2.INTER_AREA)
    features = extract_hand_features(crop_100).reshape(1, -1)

    classes: list[str] = artifact["classes"]
    label_to_text: dict[str, str] = artifact.get("label_to_text", {c: c.upper() for c in classes})
    probs = artifact["pipeline"].predict_proba(features)[0]

    best_idx = int(np.argmax(probs))
    confidence = float(probs[best_idx])
    gesture_label = classes[best_idx]
    english_text = label_to_text.get(gesture_label, gesture_label.upper())

    top3_indices = np.argsort(probs)[::-1][:3]
    top3 = [
        {
            "gesture": classes[int(i)],
            "text": label_to_text.get(classes[int(i)], classes[int(i)].upper()),
            "confidence": round(float(probs[int(i)]), 4),
        }
        for i in top3_indices
    ]

    result: dict[str, Any] = {
        "gesture": gesture_label,
        "english_text": english_text,
        "confidence": round(confidence, 4),
        "hand_detected": True,
        "hands_count": len(all_landmarks),
        "bbox": _rescale(bbox_proc),
        "guide_bbox": _rescale(guide_proc),
        "all_landmarks": [
            [[round(float(p[0]), 4), round(float(p[1]), 4)] for p in pts]
            for pts in all_landmarks
        ],
        "top3": top3,
        "probs": [round(float(p), 4) for p in probs],
        "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
    }

    if include_preview:
        ok, buf = cv2.imencode(".jpg", crop_100, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
        if ok:
            result["roi_preview"] = "data:image/jpeg;base64," + base64.b64encode(buf).decode("ascii")

    return result
