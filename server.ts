import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDIO_DIR,
  UPLOADS_DIR,
  db,
  hashPassword,
  hashSessionToken,
  logActivity,
  resolveSafePath,
  serializeLecture,
  verifyPassword,
  type DbActivity,
  type DbLecture,
  type DbSegment,
  type DbUser,
} from './server/db.ts';
import {
  detectCapabilities,
  enqueueTranscriptionJob,
  ensureSampleLecturesSeeded,
  probeMediaDuration,
  validateVideoWithFfprobe,
} from './server/media.ts';
import { ISL_LANGUAGE_POLICY, ISL_SEQUENCE_REGISTRY } from './server/islRegistry.ts';
import {
  generateStudyAssistance,
  isGeminiConfigured,
  type GeminiTask,
} from './server/gemini.ts';
import { gestureWorker } from './server/gestureWorker.ts';

const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024; // 250 MB

const app = express();
app.use(express.json({ limit: '4mb' }));

// Attach authenticated user from Authorization: Bearer <token> when provided
interface AuthRequest extends express.Request {
  user?: Omit<DbUser, 'password_hash'>;
}

function getAuthenticatedUser(req: express.Request): Omit<DbUser, 'password_hash'> | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const tokenHash = hashSessionToken(token);
  const now = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.institution, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, now) as Omit<DbUser, 'password_hash'> | undefined;

  return row ?? null;
}

app.use((req: AuthRequest, _res, next) => {
  const user = getAuthenticatedUser(req);
  if (user) req.user = user;
  next();
});

// Configure multer safely with server-generated UUID filenames
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, _file, cb) => {
    cb(null, `${crypto.randomUUID()}.mp4`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const validMime =
      file.mimetype === 'video/mp4' ||
      file.mimetype === 'application/octet-stream' ||
      file.mimetype === 'video/quicktime';
    if (ext !== '.mp4' || !validMime) {
      cb(new Error('Only MP4 video files (.mp4) are accepted.'));
      return;
    }
    cb(null, true);
  },
});

function formatUserResponse(u: Omit<DbUser, 'password_hash'>) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    institution: u.institution,
    createdAt: u.created_at,
  };
}

// ============================================================================
// Health & System Capabilities
// ============================================================================
app.get('/api/health', async (_req, res) => {
  const caps = await detectCapabilities();
  res.json({
    status: 'ok',
    service: 'signbridge-api',
    timestamp: new Date().toISOString(),
    capabilities: {
      database: 'sqlite',
      ffmpegAvailable: caps.ffmpegAvailable,
      ffprobeAvailable: caps.ffprobeAvailable,
      pythonAvailable: caps.pythonAvailable,
      fasterWhisperAvailable: caps.fasterWhisperAvailable,
      geminiConfigured: isGeminiConfigured(),
    },
  });
});

// ============================================================================
// Local Development Authentication Routes
// ============================================================================
app.post('/api/auth/signup', (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const password = String(req.body?.password ?? '');
  const roleRaw = String(req.body?.role ?? 'student').trim();
  const institution = String(req.body?.institution ?? '').trim().slice(0, 120);

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const allowedRoles = ['student', 'educator', 'accessibility_coordinator'];
  const role = allowedRoles.includes(roleRaw)
    ? (roleRaw as 'student' | 'educator' | 'accessibility_coordinator')
    : 'student';

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, institution, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(userId, name, email, passwordHash, role, institution, now);

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`
  ).run(hashSessionToken(token), userId, now, expiresAt);

  logActivity('Account created', `${name} (${role.replace('_', ' ')}) signed up in local dev mode`);

  res.status(201).json({
    token,
    authMode: 'local_development',
    user: {
      id: userId,
      name,
      email,
      role,
      institution,
      createdAt: now,
    },
  });
});

app.post('/api/auth/signin', (req, res) => {
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as DbUser | undefined;
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`
  ).run(hashSessionToken(token), user.id, now, expiresAt);

  res.json({
    token,
    authMode: 'local_development',
    user: formatUserResponse(user),
  });
});

app.post('/api/auth/signout', (req, res) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
    }
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', (req: AuthRequest, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Not signed in.' });
    return;
  }
  res.json({ authMode: 'local_development', user: formatUserResponse(req.user) });
});

app.patch('/api/auth/profile', (req: AuthRequest, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Sign in to update your profile.' });
    return;
  }
  const name = String(req.body?.name ?? req.user.name).trim();
  const institution = String(req.body?.institution ?? req.user.institution)
    .trim()
    .slice(0, 120);
  const roleRaw = String(req.body?.role ?? req.user.role).trim();
  const allowedRoles = ['student', 'educator', 'accessibility_coordinator'];
  const role = allowedRoles.includes(roleRaw) ? roleRaw : req.user.role;

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
    return;
  }

  db.prepare('UPDATE users SET name = ?, role = ?, institution = ? WHERE id = ?').run(
    name,
    role,
    institution,
    req.user.id
  );

  const updated = db
    .prepare('SELECT id, name, email, role, institution, created_at FROM users WHERE id = ?')
    .get(req.user.id) as Omit<DbUser, 'password_hash'>;

  res.json({ user: formatUserResponse(updated) });
});

// ============================================================================
// Activity Feed
// ============================================================================
app.get('/api/activity', (_req, res) => {
  const rows = db
    .prepare('SELECT id, action, details, lecture_id, created_at FROM activity_logs ORDER BY id DESC LIMIT 12')
    .all() as unknown as DbActivity[];

  res.json({
    activities: rows.map((row) => ({
      id: row.id,
      action: row.action,
      details: row.details,
      lectureId: row.lecture_id,
      createdAt: row.created_at,
    })),
  });
});

// ============================================================================
// ISL Sequence Registry (Version 1: ISL Only)
// ============================================================================
app.get('/api/isl/sequences', (_req, res) => {
  res.json({
    policy: ISL_LANGUAGE_POLICY,
    sequences: ISL_SEQUENCE_REGISTRY,
  });
});

// Serve real ISL hand sign photographs from Indian (1-9, A-Z) and dataset_ISL (a-z)
const ISL_INDIAN_DIR = path.resolve(
  process.env.ISL_DATASET_DIR || '/Users/shauryaveersinghrohta/Downloads/Indian'
);
const ISL_DATASET_LOWER_DIR = path.resolve(
  process.env.ISL_DATASET_LOWER_DIR || '/Users/shauryaveersinghrohta/Downloads/dataset_ISL'
);
const islSampleImageCache = new Map<string, string>();

app.get('/api/isl/sign-image/:letter', (req, res) => {
  const raw = String(req.params.letter || '').trim().toUpperCase();
  const source = String(req.query.source || 'indian').trim().toLowerCase();
  if (!/^[A-Z1-9]$/.test(raw)) {
    res.status(400).json({ error: 'Invalid ISL sign character (expected 1-9 or A-Z).' });
    return;
  }

  const useLowerDataset = source === 'dataset_isl' && /^[A-Z]$/.test(raw);
  const baseDir = useLowerDataset ? ISL_DATASET_LOWER_DIR : ISL_INDIAN_DIR;
  const folderName = useLowerDataset ? raw.toLowerCase() : raw;
  const cacheKey = `${useLowerDataset ? 'dataset_isl' : 'indian'}:${folderName}`;

  let imgPath = islSampleImageCache.get(cacheKey);
  if (!imgPath || !fs.existsSync(imgPath)) {
    const letterDir = path.resolve(baseDir, folderName);
    if (!letterDir.startsWith(baseDir + path.sep) || !fs.existsSync(letterDir)) {
      res.status(404).json({ error: `ISL dataset folder for '${raw}' not found.` });
      return;
    }
    const files = fs
      .readdirSync(letterDir)
      .filter((f) => !f.startsWith('.') && /\.(jpg|jpeg|png)$/i.test(f))
      .sort();
    if (!files.length) {
      res.status(404).json({ error: `No hand sign image found for '${raw}'.` });
      return;
    }
    // Select a crisp mid-set canonical sample (often clearer than index 0)
    const chosen = files[Math.min(Math.floor(files.length * 0.25), files.length - 1)];
    imgPath = path.resolve(letterDir, chosen);
    if (!imgPath.startsWith(letterDir + path.sep)) {
      res.status(400).json({ error: 'Invalid image path.' });
      return;
    }
    islSampleImageCache.set(cacheKey, imgPath);
  }

  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(imgPath);
});

// ============================================================================
// Lecture Management & Upload APIs
// ============================================================================
app.post('/api/lectures/upload', (req: AuthRequest, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      const msg =
        uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
          ? 'Video file exceeds the 250 MB upload limit.'
          : uploadErr.message || 'File upload failed.';
      res.status(400).json({ error: msg });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please select an MP4 video file to upload.' });
      return;
    }

    const storedPath = resolveSafePath(UPLOADS_DIR, file.filename);
    const titleRaw = String(req.body?.title ?? '').trim();
    const subject = String(req.body?.subject ?? 'General Studies')
      .trim()
      .slice(0, 80);
    const instructor = String(req.body?.instructor ?? req.user?.name ?? 'Classroom Instructor')
      .trim()
      .slice(0, 80);
    const description = String(req.body?.description ?? '')
      .trim()
      .slice(0, 600);

    const title =
      titleRaw ||
      path
        .basename(file.originalname, path.extname(file.originalname))
        .replace(/[_-]+/g, ' ')
        .trim()
        .slice(0, 120) ||
      'Untitled Lecture';

    try {
      const caps = await detectCapabilities();
      let durationSeconds = 0;

      if (caps.ffprobeAvailable) {
        const probe = await validateVideoWithFfprobe(storedPath);
        if (!probe.valid) {
          fs.rmSync(storedPath, { force: true });
          res.status(400).json({ error: probe.error || 'Invalid MP4 video file.' });
          return;
        }
        durationSeconds = probe.durationSeconds;
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO lectures (
          id, title, subject, instructor, description,
          original_filename, stored_filename, audio_filename,
          file_size_bytes, duration_seconds, is_sample,
          caption_source, transcription_status, transcription_error,
          audio_extracted, whisper_model, uploaded_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, 'none', 'not_started', NULL, 0, NULL, ?, ?, ?)`
      ).run(
        id,
        title,
        subject || 'General Studies',
        instructor || 'Classroom Instructor',
        description,
        file.originalname,
        file.filename,
        file.size,
        durationSeconds,
        req.user?.email ?? 'Local Workspace User',
        now,
        now
      );

      logActivity('Lecture uploaded', `Uploaded "${title}" (${file.originalname})`, id);

      const created = db
        .prepare('SELECT * FROM lectures WHERE id = ?')
        .get(id) as unknown as DbLecture;
      res.status(201).json({ lecture: serializeLecture(created, 0) });
    } catch (err) {
      fs.rmSync(storedPath, { force: true });
      const msg = err instanceof Error ? err.message : 'Failed to store uploaded lecture.';
      res.status(500).json({ error: msg });
    }
  });
});

app.get('/api/lectures', (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM lectures ORDER BY is_sample ASC, created_at DESC')
    .all() as unknown as DbLecture[];

  res.json({
    lectures: rows.map((row) => serializeLecture(row)),
  });
});

app.get('/api/lectures/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM lectures WHERE id = ?')
    .get(req.params.id) as DbLecture | undefined;

  if (!row) {
    res.status(404).json({ error: 'Lecture not found.' });
    return;
  }

  res.json({ lecture: serializeLecture(row) });
});

app.delete('/api/lectures/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM lectures WHERE id = ?')
    .get(req.params.id) as DbLecture | undefined;

  if (!row) {
    res.status(404).json({ error: 'Lecture not found.' });
    return;
  }

  try {
    const videoPath = resolveSafePath(UPLOADS_DIR, row.stored_filename);
    if (fs.existsSync(videoPath)) {
      fs.rmSync(videoPath, { force: true });
    }
    if (row.audio_filename) {
      const audioPath = resolveSafePath(AUDIO_DIR, row.audio_filename);
      if (fs.existsSync(audioPath)) {
        fs.rmSync(audioPath, { force: true });
      }
    }
  } catch (err) {
    console.warn('Error removing lecture files on delete:', err);
  }

  db.prepare('DELETE FROM lectures WHERE id = ?').run(row.id);
  logActivity('Lecture deleted', `Removed "${row.title}" and associated media files`);

  res.json({ ok: true, deletedId: row.id });
});

// ============================================================================
// Video Streaming (HTTP 206 Partial Content Range Support)
// ============================================================================
app.get('/api/lectures/:id/video', (req, res) => {
  const row = db
    .prepare('SELECT stored_filename FROM lectures WHERE id = ?')
    .get(req.params.id) as { stored_filename: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Lecture not found.' });
    return;
  }

  let videoPath: string;
  try {
    videoPath = resolveSafePath(UPLOADS_DIR, row.stored_filename);
  } catch {
    res.status(400).json({ error: 'Invalid media reference.' });
    return;
  }

  if (!fs.existsSync(videoPath)) {
    res.status(404).json({ error: 'Video file not found on storage.' });
    return;
  }

  const stat = fs.statSync(videoPath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const start = Number.parseInt(match[1], 10);
    const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;

    if (start >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': 'video/mp4',
      'Cache-Control': 'private, max-age=3600',
    });
    fs.createReadStream(videoPath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
    });
    fs.createReadStream(videoPath).pipe(res);
  }
});

// ============================================================================
// Speech Recognition & Transcription APIs
// ============================================================================
app.post('/api/lectures/:id/transcribe', (req, res) => {
  const row = db
    .prepare('SELECT id FROM lectures WHERE id = ?')
    .get(req.params.id) as { id: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Lecture not found.' });
    return;
  }

  const result = enqueueTranscriptionJob(row.id);
  if (!result.accepted) {
    res.status(409).json({ error: result.message });
    return;
  }

  res.status(202).json({
    lectureId: row.id,
    status: 'queued',
    message: result.message,
  });
});

app.get('/api/lectures/:id/transcription/status', async (req, res) => {
  const row = db
    .prepare('SELECT * FROM lectures WHERE id = ?')
    .get(req.params.id) as DbLecture | undefined;

  if (!row) {
    res.status(404).json({ error: 'Lecture not found.' });
    return;
  }

  const segCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM transcript_segments WHERE lecture_id = ?')
    .get(row.id) as { cnt: number };

  let audioDurationSeconds: number | null = null;
  if (row.audio_extracted === 1 && row.audio_filename) {
    try {
      const audioPath = resolveSafePath(AUDIO_DIR, row.audio_filename);
      if (fs.existsSync(audioPath)) {
        audioDurationSeconds = await probeMediaDuration(audioPath);
      }
    } catch {
      audioDurationSeconds = null;
    }
  }

  res.json({
    lectureId: row.id,
    status: row.transcription_status,
    captionSource: row.caption_source,
    audioExtracted: row.audio_extracted === 1,
    audioDurationSeconds,
    whisperModel: row.whisper_model,
    error: row.transcription_error,
    segmentCount: Number(segCountRow?.cnt ?? 0),
    updatedAt: row.updated_at,
  });
});

app.get('/api/lectures/:id/transcription', (req, res) => {
  const row = db
    .prepare('SELECT * FROM lectures WHERE id = ?')
    .get(req.params.id) as DbLecture | undefined;

  if (!row) {
    res.status(404).json({ error: 'Lecture not found.' });
    return;
  }

  const segments = db
    .prepare(
      `SELECT id, start_time, end_time, text
       FROM transcript_segments
       WHERE lecture_id = ?
       ORDER BY segment_index ASC`
    )
    .all(row.id) as unknown as DbSegment[];

  res.json({
    lectureId: row.id,
    status: row.transcription_status,
    captionSource: row.caption_source,
    isSample: row.is_sample === 1,
    whisperModel: row.whisper_model,
    segments: segments.map((s) => ({
      id: s.id,
      start: s.start_time,
      end: s.end_time,
      text: s.text,
    })),
  });
});

// ============================================================================
// Optional Gemini Educational Assistance (Transcript-Grounded Only)
// ============================================================================
app.post('/api/lectures/:id/ai-assist', async (req, res) => {
  const row = db
    .prepare('SELECT * FROM lectures WHERE id = ?')
    .get(req.params.id) as DbLecture | undefined;

  if (!row) {
    res.status(404).json({ error: 'Lecture not found.' });
    return;
  }

  const taskRaw = String(req.body?.task ?? '').trim();
  const validTasks: GeminiTask[] = [
    'summarize',
    'explain',
    'key_points',
    'revision_questions',
    'lecture_notes',
  ];

  if (!validTasks.includes(taskRaw as GeminiTask)) {
    res.status(400).json({ error: 'Invalid study assistance task requested.' });
    return;
  }

  const segments = db
    .prepare(
      `SELECT text FROM transcript_segments WHERE lecture_id = ? ORDER BY segment_index ASC`
    )
    .all(row.id) as Array<{ text: string }>;

  const transcriptText = segments
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(' ');

  if (!transcriptText) {
    res.status(400).json({
      error:
        'No transcript text is available for this lecture yet. Run speech transcription first before requesting Gemini study assistance.',
    });
    return;
  }

  const concept =
    typeof req.body?.concept === 'string' ? req.body.concept.trim().slice(0, 140) : undefined;

  try {
    const result = await generateStudyAssistance({
      task: taskRaw as GeminiTask,
      lectureTitle: row.title,
      transcriptText,
      concept,
    });

    logActivity('Gemini study aid generated', `Generated ${taskRaw.replace('_', ' ')} for "${row.title}"`, row.id);

    res.json({
      task: taskRaw,
      model: result.model,
      captionSource: row.caption_source,
      content: result.content,
      generatedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'statusCode' in err
        ? Number((err as { statusCode?: number }).statusCode) || 502
        : 502;
    const message =
      err instanceof Error ? err.message : 'Unable to reach Gemini API for educational assistance.';
    res.status(statusCode).json({ error: message });
  }
});

// ============================================================================
// Real-Time ISL Hand Gesture Recognition API (Integrated from gesture_recognition/)
// ============================================================================
app.get('/api/gesture/info', async (_req, res) => {
  const info = await gestureWorker.getInfo();
  res.status(info.ready ? 200 : 503).json(info);
});

app.post('/api/gesture/predict', async (req, res) => {
  const image = typeof req.body?.image === 'string' ? req.body.image : '';
  if (!image) {
    res.status(400).json({ error: 'Missing webcam image payload.' });
    return;
  }
  try {
    const result = await gestureWorker.predict(image, Boolean(req.body?.preview));
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gesture inference failed.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================================
// Frontend Serving (Vite Dev Middleware or Production Static Dist)
// ============================================================================
async function startServer() {
  await ensureSampleLecturesSeeded();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SignBridge server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SignBridge server:', err);
  process.exit(1);
});
