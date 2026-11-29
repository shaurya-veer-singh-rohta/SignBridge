#!/usr/bin/env python3
"""
2. Unified Dataset Preprocessing (Indian + dataset_ISL)

Combines BOTH:
  - /Users/shauryaveersinghrohta/Downloads/Indian (42,745 images, 35 classes: 1-9, A-Z)
  - /Users/shauryaveersinghrohta/Downloads/dataset_ISL (12,637 images, 26 classes: a-z)

Total: 55,382 source images across 35 classes.
Performs a stratified 80/20 train/test split, applies 3x webcam-domain
augmentation to training images, and extracts 2,283 shape/edge features.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from sklearn.model_selection import train_test_split

DEFAULT_INDIAN_DIR = "/Users/shauryaveersinghrohta/Downloads/Indian"
DEFAULT_DATASET_ISL_DIR = "/Users/shauryaveersinghrohta/Downloads/dataset_ISL"
VALID_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}

_HOG = cv2.HOGDescriptor(
    _winSize=(64, 64),
    _blockSize=(16, 16),
    _blockStride=(8, 8),
    _cellSize=(8, 8),
    _nbins=9,
)
_CLAHE = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(4, 4))


def extract_hand_features(bgr_or_gray_image: np.ndarray) -> np.ndarray:
    """Extract 2,283 shape- and edge-focused features from a hand image."""
    if bgr_or_gray_image is None or bgr_or_gray_image.size == 0:
        raise ValueError("Empty image passed to extract_hand_features.")

    if bgr_or_gray_image.ndim == 3:
        gray = cv2.cvtColor(bgr_or_gray_image, cv2.COLOR_BGR2GRAY)
    else:
        gray = bgr_or_gray_image

    resized = cv2.resize(gray, (64, 64), interpolation=cv2.INTER_AREA)
    blurred = cv2.GaussianBlur(resized, (3, 3), 0)
    normalized = _CLAHE.apply(blurred)

    hog_vec = _HOG.compute(normalized).flatten().astype(np.float32)
    hog_norm = np.linalg.norm(hog_vec)
    if hog_norm > 1e-6:
        hog_vec = hog_vec / hog_norm

    gx = cv2.Sobel(normalized, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(normalized, cv2.CV_32F, 0, 1, ksize=3)
    mag = cv2.magnitude(gx, gy)
    mag_small = cv2.resize(mag, (16, 16), interpolation=cv2.INTER_AREA).astype(np.float32)
    mag_small = mag_small / (mag_small.max() + 1e-6)
    mag_vec = mag_small.flatten()

    edges = cv2.Canny(normalized, 50, 150).astype(np.float32) / 255.0
    edge_small = cv2.resize(edges, (16, 16), interpolation=cv2.INTER_AREA).flatten()

    moments = cv2.moments(normalized)
    hu = cv2.HuMoments(moments).flatten()
    hu_log = (-np.sign(hu) * np.log10(np.abs(hu) + 1e-12)).astype(np.float32)

    return np.concatenate([hog_vec, mag_vec, edge_small, hu_log], axis=0)


def augment_training_image(img: np.ndarray, rng: np.random.Generator) -> list[np.ndarray]:
    """Generate 3x webcam-hardened training samples from a single image."""
    h, w = img.shape[:2]
    augmented = [img]

    flipped = cv2.flip(img, 1)
    augmented.append(flipped)

    angle = float(rng.choice([-1, 1]) * rng.uniform(5.0, 13.0))
    M_rot = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle, 1.0)
    rot = cv2.warpAffine(img, M_rot, (w, h), borderMode=cv2.BORDER_REPLICATE)
    scale = float(rng.uniform(0.82, 0.94))
    cw, ch = int(w * scale), int(h * scale)
    x0 = int(rng.integers(0, max(1, w - cw + 1)))
    y0 = int(rng.integers(0, max(1, h - ch + 1)))
    cropped = cv2.resize(rot[y0 : y0 + ch, x0 : x0 + cw], (w, h), interpolation=cv2.INTER_AREA)
    alpha = float(rng.uniform(0.82, 1.20))
    beta = float(rng.uniform(-18, 18))
    augmented.append(cv2.convertScaleAbs(cropped, alpha=alpha, beta=beta))

    return augmented


def preprocess_combined(
    indian_dir: Path,
    dataset_isl_dir: Path,
    test_size: float = 0.2,
    random_state: int = 42,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, list[str]]:
    classes = [str(i) for i in range(1, 10)] + [chr(ord("A") + i) for i in range(26)]
    class_to_idx = {c.upper(): i for i, c in enumerate(classes)}

    file_paths: list[Path] = []
    labels_list: list[int] = []

    for root_dir in (indian_dir, dataset_isl_dir):
        if not root_dir.is_dir():
            continue
        for sub in sorted(root_dir.iterdir()):
            if not sub.is_dir() or sub.name.startswith("."):
                continue
            key = sub.name.strip().upper()
            if key not in class_to_idx:
                continue
            lbl_idx = class_to_idx[key]
            for img_path in sorted(sub.iterdir()):
                if img_path.name.startswith(".") or not img_path.is_file():
                    continue
                if img_path.suffix.lower() not in VALID_EXTENSIONS:
                    continue
                file_paths.append(img_path)
                labels_list.append(lbl_idx)

    if not file_paths:
        raise ValueError("No valid images found in Indian or dataset_ISL.")

    train_paths, test_paths, train_labels, test_labels = train_test_split(
        file_paths,
        labels_list,
        test_size=test_size,
        random_state=random_state,
        stratify=labels_list,
    )

    rng = np.random.default_rng(random_state)
    X_train_list: list[np.ndarray] = []
    y_train_list: list[int] = []
    X_test_list: list[np.ndarray] = []
    y_test_list: list[int] = []

    print(
        f"Preprocessing {len(train_paths)} train + {len(test_paths)} test images "
        f"from Indian + dataset_ISL across {len(classes)} classes..."
    )
    for img_path, lbl in zip(train_paths, train_labels):
        img = cv2.imread(str(img_path))
        if img is None or img.size == 0:
            continue
        img_128 = cv2.resize(img, (128, 128), interpolation=cv2.INTER_AREA)
        for aug in augment_training_image(img_128, rng):
            X_train_list.append(extract_hand_features(aug))
            y_train_list.append(lbl)

    for img_path, lbl in zip(test_paths, test_labels):
        img = cv2.imread(str(img_path))
        if img is None or img.size == 0:
            continue
        img_128 = cv2.resize(img, (128, 128), interpolation=cv2.INTER_AREA)
        X_test_list.append(extract_hand_features(img_128))
        y_test_list.append(lbl)

    X_train = np.vstack(X_train_list).astype(np.float32)
    y_train = np.array(y_train_list, dtype=np.int64)
    X_test = np.vstack(X_test_list).astype(np.float32)
    y_test = np.array(y_test_list, dtype=np.int64)

    print(
        f"Unified preprocessing complete: {len(X_train)} augmented train samples, "
        f"{len(X_test)} pure test samples, {X_train.shape[1]} features."
    )
    return X_train, X_test, y_train, y_test, classes


def main() -> None:
    parser = argparse.ArgumentParser(description="Preprocess Indian + dataset_ISL combined.")
    parser.add_argument("--indian", type=Path, default=Path(DEFAULT_INDIAN_DIR))
    parser.add_argument("--dataset-isl", type=Path, default=Path(DEFAULT_DATASET_ISL_DIR))
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parent / "data" / "preprocessed_isl.npz",
    )
    args = parser.parse_args()

    X_train, X_test, y_train, y_test, classes = preprocess_combined(
        args.indian, args.dataset_isl, test_size=args.test_size
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        args.output,
        X_train=X_train,
        X_test=X_test,
        y_train=y_train,
        y_test=y_test,
        classes=np.array(classes),
    )

    meta_path = args.output.with_suffix(".json")
    meta_path.write_text(
        json.dumps(
            {
                "indian_dir": str(args.indian.resolve()),
                "dataset_isl_dir": str(args.dataset_isl.resolve()),
                "classes": classes,
                "train_samples": int(len(X_train)),
                "test_samples": int(len(X_test)),
                "feature_dim": int(X_train.shape[1]),
            },
            indent=2,
        ),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
