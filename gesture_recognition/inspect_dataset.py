#!/usr/bin/env python3
"""
1. Dataset Inspection Script

Inspects the provided ISL dataset directory, validates image files,
collects class names, sample counts, image dimensions, and channel formats,
and writes a structured summary to gesture_recognition/data/dataset_summary.json.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import cv2

DEFAULT_DATASET_DIR = "/Users/shauryaveersinghrohta/Downloads/Indian"
VALID_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}


def inspect_dataset(dataset_dir: Path) -> dict[str, Any]:
    if not dataset_dir.exists() or not dataset_dir.is_dir():
        raise FileNotFoundError(
            f"Dataset directory not found: {dataset_dir}. "
            "Pass --dataset /path/to/dataset_ISL if stored elsewhere."
        )

    class_dirs = sorted(
        [p for p in dataset_dir.iterdir() if p.is_dir() and not p.name.startswith(".")],
        key=lambda p: p.name.lower(),
    )

    if not class_dirs:
        raise ValueError(f"No class subdirectories found in {dataset_dir}.")

    class_counts: dict[str, int] = {}
    corrupted_files: list[str] = []
    shapes_seen: dict[str, int] = {}
    extensions_seen: dict[str, int] = {}

    for class_dir in class_dirs:
        label = class_dir.name
        valid_count = 0
        for file_path in sorted(class_dir.iterdir()):
            if file_path.name.startswith(".") or not file_path.is_file():
                continue
            ext = file_path.suffix.lower()
            if ext not in VALID_EXTENSIONS:
                continue

            extensions_seen[ext] = extensions_seen.get(ext, 0) + 1
            img = cv2.imread(str(file_path))
            if img is None or img.size == 0:
                corrupted_files.append(str(file_path))
                continue

            shape_key = f"{img.shape[1]}x{img.shape[0]}x{img.shape[2] if img.ndim == 3 else 1}"
            shapes_seen[shape_key] = shapes_seen.get(shape_key, 0) + 1
            valid_count += 1

        class_counts[label] = valid_count

    total_images = sum(class_counts.values())
    if total_images == 0:
        raise ValueError(f"No valid images found inside {dataset_dir}.")

    # Dataset classes are ISL alphabet letters a-z; map each class to its uppercase English character
    label_to_text = {label: label.upper() for label in class_counts}

    return {
        "dataset_path": str(dataset_dir.resolve()),
        "num_classes": len(class_counts),
        "classes": list(class_counts.keys()),
        "total_valid_images": total_images,
        "corrupted_files_count": len(corrupted_files),
        "corrupted_files": corrupted_files[:20],
        "shapes_seen": shapes_seen,
        "extensions_seen": extensions_seen,
        "class_counts": class_counts,
        "label_to_text": label_to_text,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect the ISL hand gesture dataset.")
    parser.add_argument(
        "--dataset",
        type=Path,
        default=Path(DEFAULT_DATASET_DIR),
        help="Path to dataset_ISL root folder.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parent / "data" / "dataset_summary.json",
        help="Where to save dataset_summary.json",
    )
    args = parser.parse_args()

    summary = inspect_dataset(args.dataset)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print(f"Dataset path       : {summary['dataset_path']}")
    print(f"Classes detected   : {summary['num_classes']} ({', '.join(summary['classes'])})")
    print(f"Total valid images : {summary['total_valid_images']}")
    print(f"Corrupted files    : {summary['corrupted_files_count']}")
    print(f"Image dimensions   : {summary['shapes_seen']}")
    print(f"File formats       : {summary['extensions_seen']}")
    print(f"Saved summary to   : {args.output}")


if __name__ == "__main__":
    main()
