"""
SignBridge Standalone Python FastAPI Backend.

Implements the complete SignBridge REST API using:
- FastAPI + Uvicorn
- SQLite persistent storage
- FFmpeg mono 16 kHz audio extraction
- faster-whisper speech recognition (background worker, no PyTorch)
- Optional Google Gemini study assistance (strictly transcript-grounded)

Run locally:
    pip install -r backend/requirements.txt
    uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
"""

from __future__ import annotations

import os
import shutil
import sqlite3
import subprocess
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel

load_dotenv()

DATA_DIR = Path(os.environ.get("DATA_DIR", "./data")).resolve()
UPLOADS_DIR = (DATA_DIR / "uploads").resolve()
AUDIO_DIR = (DATA_DIR / "audio").resolve()
DB_PATH = (DATA_DIR / "signbridge.db").resolve()
WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "base")
MAX_UPLOAD_BYTES = 250 * 1024 * 1024

UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
AUDIO_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="SignBridge FastAPI Backend", version="1.0.0")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    with get_db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS lectures (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                subject TEXT NOT NULL DEFAULT 'General Studies',
                instructor TEXT NOT NULL DEFAULT 'Classroom Instructor',
                description TEXT NOT NULL DEFAULT '',
                original_filename TEXT NOT NULL,
                stored_filename TEXT NOT NULL,
                audio_filename TEXT,
                file_size_bytes INTEGER NOT NULL DEFAULT 0,
                duration_seconds REAL NOT NULL DEFAULT 0,
                is_sample INTEGER NOT NULL DEFAULT 0,
                caption_source TEXT NOT NULL DEFAULT 'none',
                transcription_status TEXT NOT NULL DEFAULT 'not_started',
                transcription_error TEXT,
                audio_extracted INTEGER NOT NULL DEFAULT 0,
                whisper_model TEXT,
                uploaded_by TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS transcript_segments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lecture_id TEXT NOT NULL,
                segment_index INTEGER NOT NULL,
                start_time REAL NOT NULL,
                end_time REAL NOT NULL,
                text TEXT NOT NULL,
                FOREIGN KEY (lecture_id) REFERENCES lectures(id) ON DELETE CASCADE
            );
            """
        )


init_db()


def safe_resolve(base_dir: Path, filename: str) -> Path:
    clean = Path(filename).name
    if not clean or clean != filename or ".." in clean:
        raise HTTPException(status_code=400, detail="Invalid filename")
    resolved = (base_dir / clean).resolve()
    if not str(resolved).startswith(str(base_dir) + os.sep):
        raise HTTPException(status_code=400, detail="Invalid file path")
    return resolved


def probe_duration(file_path: Path) -> float:
    if not shutil.which("ffprobe"):
        return 0.0
    try:
        proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(file_path),
            ],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        val = float(proc.stdout.strip())
        return round(val, 1) if val > 0 else 0.0
    except Exception:  # noqa: BLE001
        return 0.0


def serialize_lecture(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    count_row = conn.execute(
        "SELECT COUNT(*) as cnt FROM transcript_segments WHERE lecture_id = ?",
        (row["id"],),
    ).fetchone()
    return {
        "id": row["id"],
        "title": row["title"],
        "subject": row["subject"],
        "instructor": row["instructor"],
        "description": row["description"],
        "originalFilename": row["original_filename"],
        "fileSizeBytes": row["file_size_bytes"],
        "durationSeconds": row["duration_seconds"],
        "isSample": row["is_sample"] == 1,
        "captionSource": row["caption_source"],
        "transcriptionStatus": row["transcription_status"],
        "transcriptionError": row["transcription_error"],
        "audioExtracted": row["audio_extracted"] == 1,
        "whisperModel": row["whisper_model"],
        "uploadedBy": row["uploaded_by"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "segmentCount": int(count_row["cnt"]) if count_row else 0,
    }


def _check_faster_whisper() -> bool:
    try:
        import faster_whisper  # noqa: F401
        return True
    except ImportError:
        return False


def _run_transcription_job(lecture_id: str) -> None:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not row:
            return
        conn.execute(
            "UPDATE lectures SET transcription_status = 'processing', transcription_error = NULL, updated_at = ? WHERE id = ?",
            (utc_now(), lecture_id),
        )

    try:
        video_path = safe_resolve(UPLOADS_DIR, row["stored_filename"])
        if not video_path.exists():
            raise RuntimeError("Stored lecture video not found.")
        if not shutil.which("ffmpeg"):
            raise RuntimeError("FFmpeg is not installed on this system.")

        audio_name = f"{lecture_id}.wav"
        audio_path = safe_resolve(AUDIO_DIR, audio_name)

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(video_path),
                "-vn",
                "-acodec",
                "pcm_s16le",
                "-ar",
                "16000",
                "-ac",
                "1",
                str(audio_path),
            ],
            check=True,
            capture_output=True,
            timeout=180,
        )

        with get_db() as conn:
            conn.execute(
                "UPDATE lectures SET audio_filename = ?, audio_extracted = 1, updated_at = ? WHERE id = ?",
                (audio_name, utc_now(), lecture_id),
            )

        try:
            from faster_whisper import WhisperModel  # type: ignore
        except ImportError as exc:
            raise RuntimeError(
                "FFmpeg extracted mono 16 kHz audio, but faster-whisper is not installed. Run 'pip install -r backend/requirements.txt'."
            ) from exc

        model = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8")
        segments_iter, _info = model.transcribe(str(audio_path), language="en", vad_filter=True)
        segments = [
            (round(float(s.start), 2), round(float(s.end), 2), (s.text or "").strip())
            for s in segments_iter
            if (s.text or "").strip()
        ]

        with get_db() as conn:
            conn.execute("DELETE FROM transcript_segments WHERE lecture_id = ?", (lecture_id,))
            conn.executemany(
                "INSERT INTO transcript_segments (lecture_id, segment_index, start_time, end_time, text) VALUES (?, ?, ?, ?, ?)",
                [(lecture_id, i, st, en, txt) for i, (st, en, txt) in enumerate(segments)],
            )
            conn.execute(
                """UPDATE lectures
                   SET transcription_status = 'completed',
                       transcription_error = NULL,
                       caption_source = 'whisper',
                       is_sample = 0,
                       whisper_model = ?,
                       updated_at = ?
                   WHERE id = ?""",
                (WHISPER_MODEL, utc_now(), lecture_id),
            )
    except Exception as exc:  # noqa: BLE001
        with get_db() as conn:
            conn.execute(
                "UPDATE lectures SET transcription_status = 'failed', transcription_error = ?, updated_at = ? WHERE id = ?",
                (str(exc), utc_now(), lecture_id),
            )


@app.get("/api/health")
def health() -> dict[str, Any]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    return {
        "status": "ok",
        "service": "signbridge-fastapi",
        "timestamp": utc_now(),
        "capabilities": {
            "database": "sqlite",
            "ffmpegAvailable": bool(shutil.which("ffmpeg")),
            "ffprobeAvailable": bool(shutil.which("ffprobe")),
            "pythonAvailable": True,
            "fasterWhisperAvailable": _check_faster_whisper(),
            "geminiConfigured": bool(api_key and api_key != "MY_GEMINI_API_KEY"),
        },
    }


@app.post("/api/lectures/upload", status_code=201)
async def upload_lecture(
    file: UploadFile = File(...),
    title: str = Form(""),
    subject: str = Form("General Studies"),
    instructor: str = Form("Classroom Instructor"),
    description: str = Form(""),
) -> dict[str, Any]:
    original = file.filename or "lecture.mp4"
    if Path(original).suffix.lower() != ".mp4":
        raise HTTPException(status_code=400, detail="Only MP4 video files (.mp4) are accepted.")

    lecture_id = str(uuid.uuid4())
    stored_filename = f"{lecture_id}.mp4"
    dest = safe_resolve(UPLOADS_DIR, stored_filename)

    written = 0
    with dest.open("wb") as out:
        while chunk := await file.read(1024 * 1024):
            written += len(chunk)
            if written > MAX_UPLOAD_BYTES:
                out.close()
                dest.unlink(missing_ok=True)
                raise HTTPException(status_code=400, detail="File exceeds 250 MB limit.")
            out.write(chunk)

    duration = probe_duration(dest)
    clean_title = title.strip() or Path(original).stem.replace("_", " ").replace("-", " ")
    now = utc_now()

    with get_db() as conn:
        conn.execute(
            """INSERT INTO lectures (
                id, title, subject, instructor, description,
                original_filename, stored_filename, audio_filename,
                file_size_bytes, duration_seconds, is_sample,
                caption_source, transcription_status, transcription_error,
                audio_extracted, whisper_model, uploaded_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, 'none', 'not_started', NULL, 0, NULL, 'FastAPI Upload', ?, ?)""",
            (
                lecture_id,
                clean_title[:120],
                subject.strip()[:80] or "General Studies",
                instructor.strip()[:80] or "Classroom Instructor",
                description.strip()[:600],
                original,
                stored_filename,
                written,
                duration,
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        return {"lecture": serialize_lecture(conn, row)}


@app.get("/api/lectures")
def list_lectures() -> dict[str, Any]:
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM lectures ORDER BY is_sample ASC, created_at DESC").fetchall()
        return {"lectures": [serialize_lecture(conn, r) for r in rows]}


@app.get("/api/lectures/{lecture_id}")
def get_lecture(lecture_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lecture not found.")
        return {"lecture": serialize_lecture(conn, row)}


@app.delete("/api/lectures/{lecture_id}")
def delete_lecture(lecture_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lecture not found.")
        safe_resolve(UPLOADS_DIR, row["stored_filename"]).unlink(missing_ok=True)
        if row["audio_filename"]:
            safe_resolve(AUDIO_DIR, row["audio_filename"]).unlink(missing_ok=True)
        conn.execute("DELETE FROM lectures WHERE id = ?", (lecture_id,))
    return {"ok": True, "deletedId": lecture_id}


@app.post("/api/lectures/{lecture_id}/transcribe", status_code=202)
def trigger_transcription(lecture_id: str, background_tasks: BackgroundTasks) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT id FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lecture not found.")
        conn.execute(
            "UPDATE lectures SET transcription_status = 'queued', transcription_error = NULL, updated_at = ? WHERE id = ?",
            (utc_now(), lecture_id),
        )
    background_tasks.add_task(_run_transcription_job, lecture_id)
    return {"lectureId": lecture_id, "status": "queued", "message": "Transcription job queued."}


@app.get("/api/lectures/{lecture_id}/transcription/status")
def transcription_status(lecture_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lecture not found.")
        cnt = conn.execute(
            "SELECT COUNT(*) as cnt FROM transcript_segments WHERE lecture_id = ?",
            (lecture_id,),
        ).fetchone()["cnt"]
        return {
            "lectureId": row["id"],
            "status": row["transcription_status"],
            "captionSource": row["caption_source"],
            "audioExtracted": row["audio_extracted"] == 1,
            "audioDurationSeconds": row["duration_seconds"],
            "whisperModel": row["whisper_model"],
            "error": row["transcription_error"],
            "segmentCount": int(cnt),
            "updatedAt": row["updated_at"],
        }


@app.get("/api/lectures/{lecture_id}/transcription")
def get_transcription(lecture_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lecture not found.")
        segs = conn.execute(
            "SELECT id, start_time, end_time, text FROM transcript_segments WHERE lecture_id = ? ORDER BY segment_index ASC",
            (lecture_id,),
        ).fetchall()
        return {
            "lectureId": row["id"],
            "status": row["transcription_status"],
            "captionSource": row["caption_source"],
            "isSample": row["is_sample"] == 1,
            "whisperModel": row["whisper_model"],
            "segments": [
                {"id": s["id"], "start": s["start_time"], "end": s["end_time"], "text": s["text"]}
                for s in segs
            ],
        }


@app.get("/api/lectures/{lecture_id}/video")
def stream_video(lecture_id: str, request: Request):
    with get_db() as conn:
        row = conn.execute("SELECT stored_filename FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lecture not found.")
    video_path = safe_resolve(UPLOADS_DIR, row["stored_filename"])
    if not video_path.exists():
        raise HTTPException(status_code=404, detail="Video file not found.")

    range_header = request.headers.get("range")
    if not range_header:
        return FileResponse(video_path, media_type="video/mp4")

    file_size = video_path.stat().st_size
    byte_range = range_header.replace("bytes=", "").split("-")
    start = int(byte_range[0]) if byte_range[0] else 0
    end = int(byte_range[1]) if len(byte_range) > 1 and byte_range[1] else file_size - 1
    end = min(end, file_size - 1)
    chunk_len = end - start + 1

    def iterfile():
        with video_path.open("rb") as f:
            f.seek(start)
            remaining = chunk_len
            while remaining > 0:
                data = f.read(min(65536, remaining))
                if not data:
                    break
                remaining -= len(data)
                yield data

    headers = {
        "Content-Range": f"bytes {start}-{end}/{file_size}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(chunk_len),
    }
    return StreamingResponse(iterfile(), status_code=206, media_type="video/mp4", headers=headers)


class AiAssistPayload(BaseModel):
    task: str
    concept: Optional[str] = None


@app.post("/api/lectures/{lecture_id}/ai-assist")
def ai_assist(lecture_id: str, payload: AiAssistPayload):
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "MY_GEMINI_API_KEY":
        return JSONResponse(
            status_code=503,
            content={
                "error": "Gemini AI assistance is not configured. Set GEMINI_API_KEY in your backend environment."
            },
        )

    with get_db() as conn:
        row = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lecture not found.")
        segs = conn.execute(
            "SELECT text FROM transcript_segments WHERE lecture_id = ? ORDER BY segment_index ASC",
            (lecture_id,),
        ).fetchall()

    transcript = " ".join(s["text"].strip() for s in segs if s["text"].strip())
    if not transcript:
        raise HTTPException(status_code=400, detail="No transcript available for this lecture.")

    from google import genai  # type: ignore

    client = genai.Client(api_key=api_key)
    prompt = f"Lecture: {row['title']}\nTask: {payload.task}\nConcept: {payload.concept or ''}\nTranscript:\n{transcript}"
    response = client.models.generate_content(model="gemini-4-hydrogen", contents=prompt)
    return {
        "task": payload.task,
        "model": "gemini-4-hydrogen",
        "captionSource": row["caption_source"],
        "content": (response.text or "").strip(),
        "generatedAt": utc_now(),
    }
