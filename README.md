# SignBridge

**One Classroom. Every Voice. Every Learner.**

SignBridge is a full-stack classroom accessibility platform that transforms recorded classroom video lectures into inclusive learning experiences uniting synchronized English captions, searchable transcripts, an Indian Sign Language (ISL) 3D avatar presentation workspace, Blind & Low-Vision audio narration, AAC communication tools, and optional Gemini educational study assistance.

---

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                   React 19 + TypeScript + Vite UI                    │
│  Landing · Auth · Dashboard · Upload · Lecture Workspace · Library   │
│  Accessibility Settings · About & Impact · Three.js 3D ISL Avatar    │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ REST API (/api/*) + HTTP Range Video
┌──────────────────────────────────▼───────────────────────────────────┐
│        Integrated Full-Stack Server (server.ts — Express + Vite)     │
│        OR Standalone Python FastAPI Backend (backend/main.py)        │
├──────────────────────────────────────────────────────────────────────┤
│  • SQLite Database (data/signbridge.db) — lectures, transcripts,     │
│    local dev users, sessions, activity logs                          │
│  • Local Disk Storage — data/uploads/*.mp4 & data/audio/*.wav        │
│  • FFmpeg / FFprobe — media validation & mono 16 kHz WAV extraction  │
│  • faster-whisper Worker (backend/transcribe_worker.py — no PyTorch) │
│  • Optional Google Gemini Study Assistant (@google/genai, server-side)│
└──────────────────────────────────────────────────────────────────────┘
```

### Dual Backend Support (Independently Deployable)
1. **Integrated Full-Stack Server (`server.ts`, port 3000)**: Runs out of the box in Node.js 22+ with Express, Vite dev middleware, built-in `node:sqlite`, real `ffmpeg`/`ffprobe` execution, Python `faster-whisper` worker invocation, and server-side `@google/genai`.
2. **Standalone Python FastAPI Backend (`backend/main.py`, port 8000)**: Complete FastAPI implementation matching the exact same REST API contract (`/api/health`, `/api/lectures/*`, `/api/lectures/{id}/transcribe`, `/api/lectures/{id}/video`, `/api/lectures/{id}/ai-assist`) for independent Python deployment.

---

## Project Structure

```
.
├── backend/
│   ├── main.py                  # Standalone FastAPI REST backend (SQLite + FFmpeg + faster-whisper)
│   ├── transcribe_worker.py     # faster-whisper CLI transcription worker (CPU/INT8, no PyTorch)
│   └── requirements.txt         # Python backend dependencies
├── server/
│   ├── db.ts                    # SQLite schema, parameterized queries, scrypt auth, safe path checks
│   ├── media.ts                 # FFprobe validation, FFmpeg 16 kHz extraction, background worker, demo MP4 seeder
│   ├── islRegistry.ts           # Structured ISL v1 sequence registry & strict linguistic policy
│   └── gemini.ts                # Optional server-side @google/genai study assistant
├── server.ts                    # Express + Vite full-stack server on port 3000
├── src/
│   ├── api/client.ts            # Typed REST client + XHR upload progress + in-memory Bearer auth
│   ├── components/
│   │   ├── AacPanel.tsx         # Large preset AAC buttons + custom SpeechSynthesis composer
│   │   ├── BlindNarrationPanel.tsx # Caption/transcript narration, rate, pause/stop, high contrast
│   │   ├── GeminiAssistPanel.tsx# Transcript-grounded summaries, explanations, notes, revision Qs
│   │   ├── IslAvatarCanvas.tsx  # Three.js neutral humanoid avatar + ISL sequence inspector
│   │   └── Layout.tsx           # Collapsible sidebar, top breadcrumbs, mobile drawer, skip link
│   ├── context/AppContext.tsx   # Auth, persistent settings, non-exclusive modes, speech arbitration
│   ├── pages/
│   │   ├── LandingPage.tsx
│   │   ├── AuthPage.tsx
│   │   ├── DashboardPage.tsx
│   │   ├── UploadPage.tsx
│   │   ├── LectureWorkspacePage.tsx
│   │   ├── LibraryPage.tsx
│   │   ├── SettingsPage.tsx
│   │   └── AboutPage.tsx
│   └── utils/
│       ├── transcriptUtils.ts   # Pure caption sync, search, TXT export, file & ISL validation
│       ├── accessibilityUtils.ts# Pure non-exclusive mode combining & speech arbitration logic
│       └── signbridge.test.ts   # node:test unit test suite
├── .env.example
├── FEATURE_STATUS.md            # Verified feature implementation & status matrix
└── README.md
```

---

## REST API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Backend health and live runtime capability detection (`ffmpeg`, `ffprobe`, `faster-whisper`, `geminiConfigured`) |
| `POST` | `/api/auth/signup` | Create local dev account (salted `scrypt` password hash) |
| `POST` | `/api/auth/signin` | Sign in and receive in-memory Bearer session token |
| `POST` | `/api/auth/signout` | Revoke active session token |
| `GET` | `/api/auth/me` | Fetch current signed-in user profile |
| `PATCH` | `/api/auth/profile` | Update user name, role, or institution |
| `POST` | `/api/lectures/upload` | Multipart `.mp4` upload (max 250 MB), FFprobe validation, disk & SQLite persistence |
| `GET` | `/api/lectures` | List all persisted lectures (uploaded + clearly labeled sample demos) |
| `GET` | `/api/lectures/:id` | Retrieve single lecture metadata |
| `DELETE` | `/api/lectures/:id` | Delete lecture record along with stored MP4, extracted WAV, and transcript segments |
| `POST` | `/api/lectures/:id/transcribe` | Queue background FFmpeg 16 kHz WAV extraction + faster-whisper transcription |
| `GET` | `/api/lectures/:id/transcription/status` | Poll real transcription status (`not_started`, `queued`, `processing`, `completed`, `failed`) |
| `GET` | `/api/lectures/:id/transcription` | Retrieve timestamped transcript segments and `captionSource` (`sample` vs `whisper`) |
| `GET` | `/api/lectures/:id/video` | Stream MP4 video with HTTP `206 Partial Content` byte-range seeking |
| `POST` | `/api/lectures/:id/ai-assist` | Optional Gemini educational assistance (`summarize`, `explain`, `key_points`, `revision_questions`, `lecture_notes`) |
| `GET` | `/api/isl/sequences` | Retrieve structured ISL v1 sequence registry and language policy |
| `GET` | `/api/activity` | Recent classroom activity log |

---

## Installation & Local Development

### Prerequisites
- Node.js 22+
- FFmpeg & FFprobe on `PATH`
- Python 3.10+ with `pip` (required to install `faster-whisper` for local speech recognition)

### 1. Run Integrated Full-Stack App (Frontend + Node/SQLite/FFmpeg Server)
```bash
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:3000`.

### 2. Enable Real `faster-whisper` Speech Recognition Locally
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
```
Set `PYTHON_BIN="./.venv/bin/python"` in `.env` (or run with the virtualenv active).

### 3. Run Standalone Python FastAPI Backend (Optional Independent Deployment)
```bash
source .venv/bin/activate
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Run Tests & Production Build
```bash
npm test
npm run lint
npm run build
NODE_ENV=production npm start
```

---

## Environment Variables

See `.env.example`:
- `GEMINI_API_KEY` *(optional)*: Enables server-side Gemini study aids. SignBridge runs fully without it and displays a clear setup notice when absent.
- `WHISPER_MODEL` *(default: `base`)*: `faster-whisper` model size (`tiny`, `base`, `small`, `medium`).
- `PYTHON_BIN` *(default: `python3`)*: Python executable path with `faster-whisper` installed.
- `DATA_DIR` *(default: `./data`)*: Persistent SQLite database, uploaded MP4 videos, and extracted 16 kHz WAV audio directory.

---

## Known Limitations & Language Policy
1. **Indian Sign Language (ISL) v1 Scope**: Version 1 supports ISL metadata only (Version 2 roadmap: ASL and BSL). SignBridge never substitutes ASL for ISL and never synthesizes invented sign animations. Until certified human-recorded ISL motion assets are attached to registry entries, the 3D avatar displays a neutral idle stance clearly labeled as a prototype and reports *"ISL interpretation for this content is not yet available."*
2. **`faster-whisper` Runtime Requirement**: In sandboxed containers without Python `pip` / `faster-whisper` installed, FFmpeg mono 16 kHz WAV extraction executes cleanly and persists audio, after which transcription transitions honestly to `Failed` with exact setup instructions rather than fabricating transcript segments.
3. **Authentication Mode**: Built-in email/password authentication uses local SQLite + salted `scrypt` hashing + in-memory Bearer tokens for local/hackathon evaluation. Replace with an institutional OIDC/SSO or Firebase Auth provider for production multi-tenant deployment.
4. **Browser SpeechSynthesis**: Audio narration and AAC speech rely on the user's browser Web Speech API (`window.speechSynthesis`), whose available voices vary by operating system and browser.
# SignBridge
# SignBridge
