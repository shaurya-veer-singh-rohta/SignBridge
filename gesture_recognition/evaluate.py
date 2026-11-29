#!/usr/bin/env python3
"""
4. Model Evaluation Script

Loads the saved trained model (isl_gesture_model.joblib) and evaluates it
against the held-out test split in preprocessed_isl.npz.
Outputs overall accuracy, macro/weighted F1, per-class metrics, and saves
gesture_recognition/models/evaluation_report.json.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix


def evaluate_model(preprocessed_path: Path, model_path: Path, report_out: Path) -> dict:
    if not preprocessed_path.exists():
        raise FileNotFoundError(f"Preprocessed data not found: {preprocessed_path}")
    if not model_path.exists():
        raise FileNotFoundError(f"Trained model not found: {model_path}. Run train.py first.")

    data = np.load(preprocessed_path, allow_pickle=False)
    X_test = data["X_test"]
    y_test = data["y_test"]
    classes = [str(c) for c in data["classes"].tolist()]

    artifact = joblib.load(model_path)
    pipeline = artifact["pipeline"]

    y_pred = pipeline.predict(X_test)
    probs = pipeline.predict_proba(X_test)
    avg_confidence = float(np.max(probs, axis=1).mean())

    acc = float(accuracy_score(y_test, y_pred))
    report_dict = classification_report(
        y_test,
        y_pred,
        target_names=classes,
        output_dict=True,
        zero_division=0,
    )
    cm = confusion_matrix(y_test, y_pred)

    # Identify top off-diagonal confusions if any exist
    confusions = []
    for i in range(len(classes)):
        for j in range(len(classes)):
            if i != j and cm[i, j] > 0:
                confusions.append(
                    {
                        "true_label": classes[i],
                        "predicted_label": classes[j],
                        "count": int(cm[i, j]),
                    }
                )
    confusions.sort(key=lambda c: c["count"], reverse=True)

    summary = {
        "test_samples": int(len(X_test)),
        "num_classes": len(classes),
        "test_accuracy": round(acc, 4),
        "macro_f1": round(float(report_dict["macro avg"]["f1-score"]), 4),
        "weighted_f1": round(float(report_dict["weighted avg"]["f1-score"]), 4),
        "mean_prediction_confidence": round(avg_confidence, 4),
        "top_confusions": confusions[:10],
        "per_class": {
            cls: {
                "precision": round(float(report_dict[cls]["precision"]), 4),
                "recall": round(float(report_dict[cls]["recall"]), 4),
                "f1_score": round(float(report_dict[cls]["f1-score"]), 4),
                "support": int(report_dict[cls]["support"]),
            }
            for cls in classes
        },
    }

    report_out.parent.mkdir(parents=True, exist_ok=True)
    report_out.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print(f"Evaluated on {len(X_test)} held-out test samples:")
    print(f"  Test Accuracy : {acc * 100:.2f}%")
    print(f"  Macro F1      : {summary['macro_f1'] * 100:.2f}%")
    print(f"  Weighted F1   : {summary['weighted_f1'] * 100:.2f}%")
    print(f"  Mean Conf     : {avg_confidence * 100:.2f}%")
    print(f"Saved evaluation report to {report_out}")
    return summary


def main() -> None:
    base = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description="Evaluate trained ISL hand gesture model.")
    parser.add_argument("--data", type=Path, default=base / "data" / "preprocessed_isl.npz")
    parser.add_argument("--model", type=Path, default=base / "models" / "isl_gesture_model.joblib")
    parser.add_argument(
        "--report-out",
        type=Path,
        default=base / "models" / "evaluation_report.json",
    )
    args = parser.parse_args()
    evaluate_model(args.data, args.model, args.report_out)


if __name__ == "__main__":
    main()
