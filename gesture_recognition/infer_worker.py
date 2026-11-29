#!/usr/bin/env python3
"""
Persistent stdin/stdout JSON-line inference worker for SignBridge (server.ts).
Loads isl_gesture_model.joblib once at startup and processes webcam frames
at ~2-5ms per frame without subprocess spawn overhead.
"""

from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

import cv2
import numpy as np

# Ensure sibling modules (preprocess, webcam_app) are importable regardless of cwd
sys.path.insert(0, str(Path(__file__).resolve().parent))

from webcam_app import DEFAULT_MODEL_PATH, load_trained_artifact, predict_frame


def main() -> int:
    model_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_MODEL_PATH
    try:
        artifact = load_trained_artifact(model_path)
    except Exception as exc:  # noqa: BLE001
        sys.stdout.write(json.dumps({"ready": False, "error": str(exc)}) + "\n")
        sys.stdout.flush()
        return 1

    sys.stdout.write(
        json.dumps(
            {
                "ready": True,
                "classes": artifact["classes"],
                "num_classes": len(artifact["classes"]),
                "architecture": artifact.get("architecture", "MLPClassifier"),
            }
        )
        + "\n"
    )
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            req_id = req.get("id")
            img_data = str(req.get("image", ""))
            if "," in img_data:
                img_data = img_data.split(",", 1)[1]
            jpg_bytes = base64.b64decode(img_data)
            arr = np.frombuffer(jpg_bytes, dtype=np.uint8)
            frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
            if frame is None:
                resp = {"id": req_id, "ok": False, "error": "Could not decode webcam frame."}
            else:
                pred = predict_frame(
                    frame,
                    artifact,
                    include_preview=bool(req.get("preview", False)),
                )
                resp = {"id": req_id, "ok": True, "result": pred}
        except Exception as exc:  # noqa: BLE001
            resp = {"id": req.get("id") if "req" in locals() else None, "ok": False, "error": str(exc)}

        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
