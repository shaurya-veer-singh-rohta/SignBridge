#!/usr/bin/env python3
"""
Refined MediaPipe 21-Landmark Geometric Classifier using BOTH:
  - /Users/shauryaveersinghrohta/Downloads/csv_ISL (train_ISL.csv & test_ISL.csv)
  - /Users/shauryaveersinghrohta/Downloads/dataset_ISL (all a-z images)

Extracts 108 scale-, translation-, and tilt-invariant geometric features from
21 3D hand landmarks, trains a Soft-Voting Ensemble (MLPClassifier(384, 192) +
ExtraTreesClassifier(250)), evaluates on pure test_ISL.csv landmarks, and saves
gesture_recognition/models/landmark_model.joblib.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import time
from pathlib import Path

import cv2
import joblib
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision
from sklearn.ensemble import ExtraTreesClassifier, VotingClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

DEFAULT_DATASET_DIR = Path("/Users/shauryaveersinghrohta/Downloads/dataset_ISL")
DEFAULT_CSV_DIR = Path("/Users/shauryaveersinghrohta/Downloads/csv_ISL")
DEFAULT_TASK_PATH = Path(__file__).resolve().parent / "models" / "hand_landmarker.task"
DEFAULT_OUT_PATH = Path(__file__).resolve().parent / "models" / "landmark_model.joblib"
VALID_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}

_JOINT_TRIPLES = [
    (0, 1, 2), (1, 2, 3), (2, 3, 4),
    (0, 5, 6), (5, 6, 7), (6, 7, 8),
    (0, 9, 10), (9, 10, 11), (10, 11, 12),
    (0, 13, 14), (13, 14, 15), (14, 15, 16),
    (0, 17, 18), (17, 18, 19), (18, 19, 20),
]


def _angle_cos(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> float:
    v1 = a - b
    v2 = c - b
    n1 = float(np.linalg.norm(v1))
    n2 = float(np.linalg.norm(v2))
    if n1 < 1e-6 or n2 < 1e-6:
        return 0.0
    return float(np.clip(np.dot(v1, v2) / (n1 * n2), -1.0, 1.0))


def landmarks_to_features(coords: np.ndarray) -> np.ndarray:
    """Convert (21, 3) hand landmarks into 108 geometric features."""
    wrist = coords[0].copy()
    centered = coords - wrist
    palm_scale = float(np.linalg.norm(centered[9, :2]))
    if palm_scale < 1e-5:
        palm_scale = float(np.max(np.linalg.norm(centered[:, :2], axis=1))) + 1e-5
    normed = (centered / palm_scale).astype(np.float32)

    angles = np.array(
        [_angle_cos(normed[a], normed[b], normed[c]) for a, b, c in _JOINT_TRIPLES],
        dtype=np.float32,
    )

    tips = [4, 8, 12, 16, 20]
    mcps = [2, 5, 9, 13, 17]
    dists = []
    for t in tips:
        dists.append(float(np.linalg.norm(normed[t, :2])))
    for m, t in zip(mcps, tips):
        dists.append(float(np.linalg.norm(normed[t, :2] - normed[m, :2])))
    for a, b in zip(tips[:-1], tips[1:]):
        dists.append(float(np.linalg.norm(normed[a, :2] - normed[b, :2])))
    dists.append(float(np.linalg.norm(normed[4, :2] - normed[20, :2])))
    dists_arr = np.array(dists[:15], dtype=np.float32)

    extra = []
    thumb_tip = normed[4, :2]
    for j in [5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20]:
        extra.append(float(np.linalg.norm(thumb_tip - normed[j, :2])))
    palm_vec = normed[17, :2] - normed[5, :2]
    extra.append(float(palm_vec[0]))
    extra.append(float(palm_vec[1]))
    extra.append(float(np.linalg.norm(normed[8, :2] - normed[12, :2])))
    extra_arr = np.array(extra, dtype=np.float32)

    return np.concatenate([normed.flatten(), angles, dists_arr, extra_arr], axis=0)


def augment_landmarks(coords: np.ndarray, rng: np.random.Generator) -> list[np.ndarray]:
    """Generate 5 geometric variations of (21, 3) landmarks."""
    out = [coords]

    flipped = coords.copy()
    flipped[:, 0] = -flipped[:, 0]
    out.append(flipped)

    for sign in (-1.0, 1.0):
        theta = math.radians(sign * float(rng.uniform(7.0, 15.0)))
        c, s = math.cos(theta), math.sin(theta)
        rot = coords.copy()
        dx = rot[:, 0] - rot[0, 0]
        dy = rot[:, 1] - rot[0, 1]
        rot[:, 0] = rot[0, 0] + dx * c - dy * s
        rot[:, 1] = rot[0, 1] + dx * s + dy * c
        out.append(rot)

    jitter = coords + rng.normal(0.0, 0.007, size=coords.shape).astype(np.float32)
    out.append(jitter)
    return out


def _detect_on_image(detector: vision.HandLandmarker, img: np.ndarray) -> np.ndarray | None:
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    up = cv2.resize(img, (200, 200), interpolation=cv2.INTER_CUBIC)
    padded = cv2.copyMakeBorder(up, 35, 35, 35, 35, cv2.BORDER_REFLECT_101)
    rgb = cv2.cvtColor(padded, cv2.COLOR_BGR2RGB)
    mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
    res = detector.detect(mp_img)
    if res.hand_landmarks:
        return np.array(
            [[lm.x, lm.y, lm.z] for lm in res.hand_landmarks[0]],
            dtype=np.float32,
        )
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="Train refined landmark model on csv_ISL + dataset_ISL.")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET_DIR)
    parser.add_argument("--csv-dir", type=Path, default=DEFAULT_CSV_DIR)
    parser.add_argument("--task", type=Path, default=DEFAULT_TASK_PATH)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_PATH)
    args = parser.parse_args()

    opts = vision.HandLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(args.task)),
        num_hands=1,
        min_hand_detection_confidence=0.18,
    )
    detector = vision.HandLandmarker.create_from_options(opts)

    classes = [chr(ord("a") + i) for i in range(26)]
    class_to_idx = {c: i for i, c in enumerate(classes)}

    train_landmarks: list[np.ndarray] = []
    train_labels: list[int] = []
    test_landmarks: list[np.ndarray] = []
    test_labels: list[int] = []

    # 1. Extract from official csv_ISL train/test splits
    train_csv = args.csv_dir / "train_ISL.csv"
    test_csv = args.csv_dir / "test_ISL.csv"

    if train_csv.exists() and test_csv.exists():
        print(f"Extracting landmarks from {train_csv}...")
        with train_csv.open("r", encoding="utf-8") as f:
            reader = csv.reader(f)
            next(reader, None)
            for row in reader:
                if len(row) != 10001:
                    continue
                lbl = row[0].strip().lower()
                if lbl not in class_to_idx:
                    continue
                pixels = np.array(row[1:], dtype=np.uint8).reshape((100, 100))
                pts = _detect_on_image(detector, pixels)
                if pts is not None:
                    train_landmarks.append(pts)
                    train_labels.append(class_to_idx[lbl])

        print(f"Extracting landmarks from {test_csv}...")
        with test_csv.open("r", encoding="utf-8") as f:
            reader = csv.reader(f)
            next(reader, None)
            for row in reader:
                if len(row) != 10001:
                    continue
                lbl = row[0].strip().lower()
                if lbl not in class_to_idx:
                    continue
                pixels = np.array(row[1:], dtype=np.uint8).reshape((100, 100))
                pts = _detect_on_image(detector, pixels)
                if pts is not None:
                    test_landmarks.append(pts)
                    test_labels.append(class_to_idx[lbl])

    # 2. Extract from high-res & color dataset_ISL images into training
    if args.dataset.is_dir():
        print(f"Extracting landmarks from color {args.dataset}...")
        for cls in classes:
            cls_dir = args.dataset / cls
            if not cls_dir.is_dir():
                continue
            lbl_idx = class_to_idx[cls]
            for img_path in sorted(cls_dir.iterdir()):
                if img_path.name.startswith(".") or img_path.suffix.lower() not in VALID_EXTENSIONS:
                    continue
                img = cv2.imread(str(img_path))
                if img is None or img.size == 0:
                    continue
                pts = _detect_on_image(detector, img)
                if pts is not None:
                    train_landmarks.append(pts)
                    train_labels.append(lbl_idx)

    print(
        f"Extracted {len(train_landmarks)} training landmarks and {len(test_landmarks)} pure test landmarks."
    )

    rng = np.random.default_rng(42)
    X_train = []
    y_train = []
    for pts, lbl in zip(train_landmarks, train_labels):
        for aug in augment_landmarks(pts, rng):
            X_train.append(landmarks_to_features(aug))
            y_train.append(lbl)

    X_test = [landmarks_to_features(pts) for pts in test_landmarks]
    X_train_arr = np.vstack(X_train).astype(np.float32)
    y_train_arr = np.array(y_train, dtype=np.int64)
    X_test_arr = np.vstack(X_test).astype(np.float32)
    y_test_arr = np.array(test_labels, dtype=np.int64)

    mlp = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "mlp",
                MLPClassifier(
                    hidden_layer_sizes=(384, 192),
                    activation="relu",
                    solver="adam",
                    alpha=2e-3,
                    batch_size=128,
                    max_iter=120,
                    early_stopping=True,
                    validation_fraction=0.1,
                    n_iter_no_change=12,
                    random_state=42,
                ),
            ),
        ]
    )

    et = ExtraTreesClassifier(
        n_estimators=250,
        min_samples_leaf=2,
        n_jobs=-1,
        random_state=42,
    )

    ensemble = VotingClassifier(
        estimators=[("mlp", mlp), ("et", et)],
        voting="soft",
        weights=[2, 1],
    )

    t0 = time.perf_counter()
    ensemble.fit(X_train_arr, y_train_arr)
    elapsed = round(time.perf_counter() - t0, 2)
    test_acc = float(ensemble.score(X_test_arr, y_test_arr))

    artifact = {
        "pipeline": ensemble,
        "classes": classes,
        "feature_dim": int(X_train_arr.shape[1]),
        "architecture": "MediaPipe 21-Landmark 108-dim Ensemble (csv_ISL + dataset_ISL)",
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, args.out, compress=3)

    report = {
        "architecture": artifact["architecture"],
        "train_landmarks_raw": len(train_landmarks),
        "augmented_train_samples": int(len(X_train_arr)),
        "test_landmarks_pure_csv": int(len(X_test_arr)),
        "test_accuracy": round(test_acc, 4),
        "training_seconds": elapsed,
    }
    (args.out.parent / "landmark_report.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )
    print(
        f"Refined landmark ensemble trained in {elapsed}s on {len(X_train_arr)} samples. "
        f"Pure test_ISL.csv landmark accuracy ({len(X_test_arr)} samples): {test_acc * 100:.2f}%"
    )


if __name__ == "__main__":
    main()
