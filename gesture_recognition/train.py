#!/usr/bin/env python3
"""
3. Hardened Model Training Script

Trains a deep 3-layer StandardScaler + MLPClassifier(512, 256, 128) on the
8x augmented (~81k samples) csv_ISL + dataset_ISL training split and saves
gesture_recognition/models/isl_gesture_model.joblib.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import joblib
import numpy as np
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler


def train_model(
    preprocessed_path: Path,
    model_output_path: Path,
    random_state: int = 42,
) -> dict:
    if not preprocessed_path.exists():
        raise FileNotFoundError(
            f"Preprocessed dataset not found at {preprocessed_path}. Run preprocess.py first."
        )

    data = np.load(preprocessed_path, allow_pickle=False)
    X_train = data["X_train"]
    y_train = data["y_train"]
    classes = [str(c) for c in data["classes"].tolist()]

    pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "classifier",
                MLPClassifier(
                    hidden_layer_sizes=(512, 256, 128),
                    activation="relu",
                    solver="adam",
                    alpha=1e-2,
                    batch_size=256,
                    learning_rate_init=1e-3,
                    max_iter=60,
                    early_stopping=True,
                    validation_fraction=0.1,
                    n_iter_no_change=8,
                    random_state=random_state,
                    verbose=True,
                ),
            ),
        ]
    )

    print(
        f"Training StandardScaler + MLPClassifier(512, 256, 128) on {len(X_train)} hardened samples "
        f"({len(classes)} classes, {X_train.shape[1]} features)..."
    )
    t0 = time.perf_counter()
    pipeline.fit(X_train, y_train)
    elapsed = round(time.perf_counter() - t0, 2)

    clf: MLPClassifier = pipeline.named_steps["classifier"]
    train_acc = float(pipeline.score(X_train, y_train))
    label_to_text = {label: label.upper() for label in classes}

    artifact = {
        "pipeline": pipeline,
        "classes": classes,
        "label_to_text": label_to_text,
        "feature_dim": int(X_train.shape[1]),
        "architecture": "StandardScaler + MLPClassifier(512, 256, 128) [8x Augmented]",
    }

    model_output_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, model_output_path, compress=3)

    metadata = {
        "architecture": artifact["architecture"],
        "classes": classes,
        "num_classes": len(classes),
        "train_samples": int(len(X_train)),
        "feature_dim": int(X_train.shape[1]),
        "epochs_completed": int(clf.n_iter_),
        "best_internal_val_score": round(float(clf.best_validation_score_ or 0.0), 4),
        "train_accuracy": round(train_acc, 4),
        "training_seconds": elapsed,
        "model_path": str(model_output_path),
    }
    (model_output_path.parent / "model_metadata.json").write_text(
        json.dumps(metadata, indent=2), encoding="utf-8"
    )

    print(f"Training completed in {elapsed}s. Augmented train accuracy: {train_acc * 100:.2f}%")
    return metadata


def main() -> None:
    base = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description="Train hardened ISL gesture model.")
    parser.add_argument("--data", type=Path, default=base / "data" / "preprocessed_isl.npz")
    parser.add_argument(
        "--model-out",
        type=Path,
        default=base / "models" / "isl_gesture_model.joblib",
    )
    args = parser.parse_args()
    train_model(args.data, args.model_out)


if __name__ == "__main__":
    main()
