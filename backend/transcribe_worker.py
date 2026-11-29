#!/usr/bin/env python3
"""
SignBridge faster-whisper transcription worker.

Takes a mono 16 kHz WAV file extracted by FFmpeg and runs faster-whisper
(CTranslate2 CPU/INT8 backend, no PyTorch required) to emit timestamped
English transcript segments as JSON on stdout.

Never fabricates transcription results when faster-whisper is unavailable.
"""

import argparse
import json
import os
import sys
import wave

import numpy as np


def main() -> int:
    parser = argparse.ArgumentParser(description="Transcribe mono 16 kHz audio with faster-whisper.")
    parser.add_argument("audio_path", help="Path to extracted mono 16 kHz WAV file")
    parser.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "base"), help="Whisper model size")
    parser.add_argument("--language", default="en", help="Language code (default: en)")
    args = parser.parse_args()

    if not os.path.isfile(args.audio_path):
        print(
            json.dumps(
                {
                    "ok": False,
                    "setupRequired": False,
                    "error": f"Extracted audio file not found: {args.audio_path}",
                }
            )
        )
        return 1

    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        print(
            json.dumps(
                {
                    "ok": False,
                    "setupRequired": True,
                    "error": (
                        "FFmpeg mono 16 kHz audio extraction succeeded, but faster-whisper is not installed "
                        "in this runtime environment. Install Python dependencies with "
                        "'pip install -r backend/requirements.txt' (Python 3.10+) and click Retry Transcription."
                    ),
                }
            )
        )
        return 1

    try:
        with wave.open(args.audio_path, "rb") as wf:
            pcm = wf.readframes(wf.getnframes())
        audio_np = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0

        model = WhisperModel(args.model, device="cpu", compute_type="int8", cpu_threads=4)
        segments_iter, _info = model.transcribe(
            audio_np,
            language=args.language,
            vad_filter=True,
            beam_size=2,
        )
        segments = []
        for seg in segments_iter:
            text = (seg.text or "").strip()
            if text:
                segments.append(
                    {
                        "start": round(float(seg.start), 2),
                        "end": round(float(seg.end), 2),
                        "text": text,
                    }
                )

        print(
            json.dumps(
                {
                    "ok": True,
                    "model": args.model,
                    "segments": segments,
                }
            )
        )
        return 0
    except Exception as exc:  # noqa: BLE001
        print(
            json.dumps(
                {
                    "ok": False,
                    "setupRequired": False,
                    "error": f"faster-whisper transcription error: {exc}",
                }
            )
        )
        return 1


if __name__ == "__main__":
    sys.exit(main())
