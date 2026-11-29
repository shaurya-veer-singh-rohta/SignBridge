import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface DbUser {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: 'student' | 'educator' | 'accessibility_coordinator';
  institution: string;
  created_at: string;
}

export interface DbLecture {
  id: string;
  title: string;
  subject: string;
  instructor: string;
  description: string;
  original_filename: string;
  stored_filename: string;
  audio_filename: string | null;
  file_size_bytes: number;
  duration_seconds: number;
  is_sample: number;
  caption_source: 'none' | 'sample' | 'whisper';
  transcription_status: 'not_started' | 'queued' | 'processing' | 'completed' | 'failed';
  transcription_error: string | null;
  audio_extracted: number;
  whisper_model: string | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbSegment {
  id: number;
  lecture_id: string;
  segment_index: number;
  start_time: number;
  end_time: number;
  text: string;
}

export interface DbActivity {
  id: number;
  action: string;
  details: string;
  lecture_id: string | null;
  created_at: string;
}

const rootDir = process.cwd();
export const DATA_DIR = path.resolve(rootDir, process.env.DATA_DIR || 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const AUDIO_DIR = path.resolve(DATA_DIR, 'audio');
export const DB_PATH = path.resolve(DATA_DIR, 'signbridge.db');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(AUDIO_DIR, { recursive: true });

export function resolveSafePath(baseDir: string, filename: string): string {
  const cleanName = path.basename(filename);
  if (!cleanName || cleanName !== filename || cleanName.includes('..')) {
    throw new Error('Invalid file path');
  }
  const resolved = path.resolve(baseDir, cleanName);
  const normalizedBase = path.resolve(baseDir);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error('Path escapes allowed storage directory');
  }
  return resolved;
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',
    institution TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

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

  CREATE INDEX IF NOT EXISTS idx_segments_lecture_id ON transcript_segments(lecture_id, segment_index);

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    details TEXT NOT NULL,
    lecture_id TEXT,
    created_at TEXT NOT NULL
  );
`);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function logActivity(action: string, details: string, lectureId: string | null = null): void {
  const stmt = db.prepare(
    'INSERT INTO activity_logs (action, details, lecture_id, created_at) VALUES (?, ?, ?, ?)'
  );
  stmt.run(action, details, lectureId, new Date().toISOString());
}

export function serializeLecture(row: DbLecture, segmentCount?: number) {
  const count =
    segmentCount !== undefined
      ? segmentCount
      : Number(
          (
            db
              .prepare('SELECT COUNT(*) as cnt FROM transcript_segments WHERE lecture_id = ?')
              .get(row.id) as { cnt: number } | undefined
          )?.cnt ?? 0
        );

  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    instructor: row.instructor,
    description: row.description,
    originalFilename: row.original_filename,
    fileSizeBytes: row.file_size_bytes,
    durationSeconds: row.duration_seconds,
    isSample: row.is_sample === 1,
    captionSource: row.caption_source,
    transcriptionStatus: row.transcription_status,
    transcriptionError: row.transcription_error,
    audioExtracted: row.audio_extracted === 1,
    whisperModel: row.whisper_model,
    uploadedBy: row.uploaded_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    segmentCount: count,
  };
}
