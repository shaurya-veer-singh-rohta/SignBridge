import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDIO_DIR,
  UPLOADS_DIR,
  db,
  logActivity,
  resolveSafePath,
  type DbLecture,
} from './db.ts';

const execFileAsync = promisify(execFile);

export interface RuntimeCapabilities {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  pythonAvailable: boolean;
  fasterWhisperAvailable: boolean;
}

let cachedCapabilities: RuntimeCapabilities | null = null;

async function checkBinary(bin: string, args: string[]): Promise<boolean> {
  try {
    await execFileAsync(bin, args, { timeout: 5000, shell: false });
    return true;
  } catch {
    return false;
  }
}

export async function detectCapabilities(forceRefresh = false): Promise<RuntimeCapabilities> {
  if (cachedCapabilities && !forceRefresh) {
    return cachedCapabilities;
  }
  const pythonBin = process.env.PYTHON_BIN || 'python3';
  const [ffmpegAvailable, ffprobeAvailable, pythonAvailable, fasterWhisperAvailable] =
    await Promise.all([
      checkBinary('ffmpeg', ['-version']),
      checkBinary('ffprobe', ['-version']),
      checkBinary(pythonBin, ['--version']),
      checkBinary(pythonBin, ['-c', 'import faster_whisper']),
    ]);

  cachedCapabilities = {
    ffmpegAvailable,
    ffprobeAvailable,
    pythonAvailable,
    fasterWhisperAvailable,
  };
  return cachedCapabilities;
}

export async function probeMediaDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { timeout: 15000, shell: false }
    );
    const parsed = Number.parseFloat(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 10) / 10 : 0;
  } catch {
    return 0;
  }
}

export async function validateVideoWithFfprobe(filePath: string): Promise<{
  valid: boolean;
  durationSeconds: number;
  hasAudio: boolean;
  error?: string;
}> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration:stream=codec_type',
        '-of',
        'json',
        filePath,
      ],
      { timeout: 15000, shell: false }
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string }>;
    };
    const streams = parsed.streams ?? [];
    const hasVideo = streams.some((s) => s.codec_type === 'video');
    const hasAudio = streams.some((s) => s.codec_type === 'audio');
    const duration = Number.parseFloat(parsed.format?.duration ?? '0');

    if (!hasVideo) {
      return {
        valid: false,
        durationSeconds: 0,
        hasAudio,
        error: 'Uploaded file does not contain a valid video stream.',
      };
    }

    return {
      valid: true,
      durationSeconds: Number.isFinite(duration) && duration > 0 ? Math.round(duration * 10) / 10 : 0,
      hasAudio,
    };
  } catch {
    return {
      valid: false,
      durationSeconds: 0,
      hasAudio: false,
      error: 'Unable to inspect video file. Please upload a valid MP4 video.',
    };
  }
}

export async function extractMono16kAudio(
  videoPath: string,
  outputWavPath: string
): Promise<{ durationSeconds: number; sizeBytes: number }> {
  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-i',
      videoPath,
      '-vn',
      '-acodec',
      'pcm_s16le',
      '-ar',
      '16000',
      '-ac',
      '1',
      outputWavPath,
    ],
    { timeout: 180000, shell: false }
  );

  const stat = fs.statSync(outputWavPath);
  const durationSeconds = await probeMediaDuration(outputWavPath);
  return { durationSeconds, sizeBytes: stat.size };
}

interface WhisperWorkerOutput {
  ok: boolean;
  model?: string;
  segments?: Array<{ start: number; end: number; text: string }>;
  error?: string;
  setupRequired?: boolean;
}

const activeJobs = new Set<string>();

export function enqueueTranscriptionJob(lectureId: string): { accepted: boolean; message: string } {
  if (activeJobs.has(lectureId)) {
    return { accepted: false, message: 'Transcription is already queued or running for this lecture.' };
  }

  const lecture = db
    .prepare('SELECT * FROM lectures WHERE id = ?')
    .get(lectureId) as DbLecture | undefined;

  if (!lecture) {
    return { accepted: false, message: 'Lecture not found.' };
  }

  activeJobs.add(lectureId);
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE lectures
     SET transcription_status = 'queued',
         transcription_error = NULL,
         updated_at = ?
     WHERE id = ?`
  ).run(now, lectureId);

  logActivity('Transcription queued', `Queued speech recognition for "${lecture.title}"`, lectureId);

  // Run asynchronously in background without blocking HTTP responses
  setImmediate(() => {
    void runTranscriptionPipeline(lectureId).finally(() => {
      activeJobs.delete(lectureId);
    });
  });

  return { accepted: true, message: 'Transcription job queued.' };
}

async function runTranscriptionPipeline(lectureId: string): Promise<void> {
  const lecture = db
    .prepare('SELECT * FROM lectures WHERE id = ?')
    .get(lectureId) as DbLecture | undefined;
  if (!lecture) return;

  const setProcessingAt = new Date().toISOString();
  db.prepare(
    `UPDATE lectures
     SET transcription_status = 'processing',
         transcription_error = NULL,
         updated_at = ?
     WHERE id = ?`
  ).run(setProcessingAt, lectureId);

  try {
    const videoPath = resolveSafePath(UPLOADS_DIR, lecture.stored_filename);
    if (!fs.existsSync(videoPath)) {
      throw new Error('Stored lecture video file could not be found on disk.');
    }

    const audioFilename = `${lectureId}.wav`;
    const audioPath = resolveSafePath(AUDIO_DIR, audioFilename);

    // Step 1: Real FFmpeg mono 16 kHz audio extraction
    const caps = await detectCapabilities();
    if (!caps.ffmpegAvailable) {
      throw new Error(
        'FFmpeg is not installed on the backend server. Install FFmpeg to enable audio extraction.'
      );
    }

    await extractMono16kAudio(videoPath, audioPath);

    db.prepare(
      `UPDATE lectures
       SET audio_filename = ?,
           audio_extracted = 1,
           updated_at = ?
       WHERE id = ?`
    ).run(audioFilename, new Date().toISOString(), lectureId);

    logActivity(
      'Audio extracted',
      `Extracted mono 16 kHz WAV audio for "${lecture.title}" via FFmpeg`,
      lectureId
    );

    // Step 2: Run real faster-whisper via Python worker (never faked)
    const pythonBin = process.env.PYTHON_BIN || 'python3';
    const whisperModel = process.env.WHISPER_MODEL || 'base';
    const workerScript = path.resolve(process.cwd(), 'backend', 'transcribe_worker.py');

    if (!fs.existsSync(workerScript)) {
      throw new Error(
        'Transcription worker script (backend/transcribe_worker.py) was not found.'
      );
    }

    let stdout = '';
    try {
      const result = await execFileAsync(
        pythonBin,
        [workerScript, audioPath, '--model', whisperModel],
        { timeout: 600000, maxBuffer: 20 * 1024 * 1024, shell: false }
      );
      stdout = result.stdout;
    } catch (err: unknown) {
      const execErr = err as { stdout?: string; stderr?: string; message?: string };
      if (execErr.stdout) {
        stdout = execErr.stdout;
      } else {
        throw new Error(
          `FFmpeg extracted mono 16 kHz audio successfully, but faster-whisper could not run in this environment. Install Python dependencies with "pip install -r backend/requirements.txt" and retry. (${execErr.stderr?.trim() || execErr.message || 'Unknown worker error'})`
        );
      }
    }

    let parsed: WhisperWorkerOutput;
    try {
      parsed = JSON.parse(stdout.trim()) as WhisperWorkerOutput;
    } catch {
      throw new Error(
        'FFmpeg extracted audio successfully, but the faster-whisper worker returned an unreadable response.'
      );
    }

    if (!parsed.ok || !Array.isArray(parsed.segments)) {
      throw new Error(
        parsed.error ||
          'FFmpeg extracted mono 16 kHz audio successfully, but faster-whisper is not installed in this runtime environment. Install requirements via "pip install -r backend/requirements.txt" or run the standalone FastAPI backend.'
      );
    }

    // Step 3: Persist real faster-whisper transcript segments in SQLite
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM transcript_segments WHERE lecture_id = ?').run(lectureId);
      const insertStmt = db.prepare(
        `INSERT INTO transcript_segments (lecture_id, segment_index, start_time, end_time, text)
         VALUES (?, ?, ?, ?, ?)`
      );
      parsed.segments.forEach((seg, index) => {
        insertStmt.run(
          lectureId,
          index,
          Number(seg.start) || 0,
          Number(seg.end) || 0,
          String(seg.text || '').trim()
        );
      });

      db.prepare(
        `UPDATE lectures
         SET transcription_status = 'completed',
             transcription_error = NULL,
             caption_source = 'whisper',
             is_sample = 0,
             whisper_model = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(parsed.model || whisperModel, new Date().toISOString(), lectureId);
      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }

    logActivity(
      'Transcription completed',
      `Generated ${parsed.segments.length} timestamped Whisper caption segments for "${lecture.title}"`,
      lectureId
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'Unexpected error during audio extraction or speech recognition.';

    db.prepare(
      `UPDATE lectures
       SET transcription_status = 'failed',
           transcription_error = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(message, new Date().toISOString(), lectureId);

    logActivity('Transcription failed', `${lecture.title}: ${message.slice(0, 140)}`, lectureId);
  }
}

interface SampleLectureSpec {
  id: string;
  title: string;
  subject: string;
  instructor: string;
  description: string;
  filename: string;
  bgHex: string;
  accentHex: string;
  spokenText: string;
  segments: Array<{ start: number; end: number; text: string }>;
}

const SAMPLE_LECTURES: SampleLectureSpec[] = [
  {
    id: 'sample-biology-photosynthesis',
    title: 'Introduction to Photosynthesis and Plant Energy',
    subject: 'Biology · Grade 10',
    instructor: 'Dr. Meera Deshmukh',
    description:
      'Sample demonstration lecture explaining how plants convert sunlight, water, and carbon dioxide into glucose and oxygen. Captions on this demo lecture are clearly labeled as sample captions.',
    filename: 'sample-biology-photosynthesis.mp4',
    bgHex: '0x0f172a',
    accentHex: '0x1d4ed8',
    spokenText:
      'Welcome to today classroom biology lecture on photosynthesis. Photosynthesis is the process plants use to convert light energy into chemical energy. Inside plant leaves, chlorophyll absorbs sunlight and combines water with carbon dioxide. This reaction produces glucose for plant growth and releases oxygen into the air. Please review these key stages and use the caption or question tools if you need anything repeated.',
    segments: [
      {
        start: 0.0,
        end: 4.5,
        text: 'Welcome to today’s classroom biology lecture on photosynthesis.',
      },
      {
        start: 4.5,
        end: 10.2,
        text: 'Photosynthesis is the process plants use to convert light energy into chemical energy.',
      },
      {
        start: 10.2,
        end: 16.0,
        text: 'Inside plant leaves, chlorophyll absorbs sunlight and combines water with carbon dioxide.',
      },
      {
        start: 16.0,
        end: 21.8,
        text: 'This reaction produces glucose for plant growth and releases oxygen into the air.',
      },
      {
        start: 21.8,
        end: 27.5,
        text: 'Please review these key stages and use the caption or question tools if you need anything repeated.',
      },
    ],
  },
  {
    id: 'sample-cs-algorithms',
    title: 'Foundations of Algorithms and Step-by-Step Thinking',
    subject: 'Computer Science · Introductory',
    instructor: 'Prof. Arvind Nair',
    description:
      'Sample demonstration lecture introducing algorithmic thinking, clear inputs and outputs, and why step-by-step decomposition helps solve classroom computing problems. Includes clearly labeled sample captions.',
    filename: 'sample-cs-algorithms.mp4',
    bgHex: '0x111827',
    accentHex: '0x1e40af',
    spokenText:
      'Hello class, today we are learning the foundations of algorithms. An algorithm is a clear, step by step procedure for solving a well defined problem. Every reliable algorithm begins with specific inputs and finishes with a predictable output. For example, sorting student exam scores from highest to lowest follows repeatable comparison steps. Ask a question anytime if you would like to walk through another example together.',
    segments: [
      {
        start: 0.0,
        end: 4.2,
        text: 'Hello class, today we are learning the foundations of algorithms.',
      },
      {
        start: 4.2,
        end: 9.8,
        text: 'An algorithm is a clear, step-by-step procedure for solving a well-defined problem.',
      },
      {
        start: 9.8,
        end: 15.6,
        text: 'Every reliable algorithm begins with specific inputs and finishes with a predictable output.',
      },
      {
        start: 15.6,
        end: 22.0,
        text: 'For example, sorting student exam scores from highest to lowest follows repeatable comparison steps.',
      },
      {
        start: 22.0,
        end: 27.5,
        text: 'Ask a question anytime if you would like to walk through another example together.',
      },
    ],
  },
];

function escapeDrawtext(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

async function generateDemoMp4(spec: SampleLectureSpec, outputPath: string): Promise<number> {
  const fontBold = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
  const fontRegular = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
  const hasFont = fs.existsSync(fontBold) && fs.existsSync(fontRegular);

  const safeTitle = escapeDrawtext(spec.title);
  const safeSubject = escapeDrawtext(`${spec.subject}  |  ${spec.instructor}`);
  const safeBanner = escapeDrawtext('SignBridge Sample Lecture — Classroom Accessibility Demo');
  const safeHint = escapeDrawtext('Synchronized captions, ISL avatar panel, narration, and AAC tools');

  const drawFilter = hasFont
    ? [
        `drawbox=x=0:y=0:w=1280:h=86:color=${spec.accentHex}:t=fill`,
        `drawtext=fontfile=${fontBold}:text='${safeBanner}':fontcolor=white:fontsize=24:x=56:y=30`,
        `drawtext=fontfile=${fontBold}:text='${safeTitle}':fontcolor=white:fontsize=40:x=56:y=220`,
        `drawtext=fontfile=${fontRegular}:text='${safeSubject}':fontcolor=0x93c5fd:fontsize=26:x=56:y=290`,
        `drawbox=x=56:y=356:w=1168:h=2:color=0x334155:t=fill`,
        `drawtext=fontfile=${fontRegular}:text='${safeHint}':fontcolor=0xcbd5e1:fontsize=24:x=56:y=400`,
        `drawtext=fontfile=${fontRegular}:text='Elapsed\\: %{pts\\:hms}':fontcolor=0x94a3b8:fontsize=22:x=56:y=640`,
      ].join(',')
    : `drawbox=x=0:y=0:w=1280:h=86:color=${spec.accentHex}:t=fill`;

  // Generate real playable MP4 with flite spoken audio track (fallback to gentle tone if flite unavailable)
  const fliteText = spec.spokenText.replace(/['":\\]/g, ' ');
  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=${spec.bgHex}:s=1280x720:r=24:d=28`,
        '-f',
        'lavfi',
        '-i',
        `flite=text='${fliteText}':voice=slt`,
        '-vf',
        drawFilter,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-ar',
        '22050',
        '-ac',
        '1',
        '-shortest',
        '-movflags',
        '+faststart',
        outputPath,
      ],
      { timeout: 60000, shell: false }
    );
  } catch {
    // Fallback to clean silent/gentle audio MP4 if flite filter fails
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=${spec.bgHex}:s=1280x720:r=24:d=28`,
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=16000:cl=mono',
        '-t',
        '28',
        '-vf',
        drawFilter,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        outputPath,
      ],
      { timeout: 60000, shell: false }
    );
  }

  return await probeMediaDuration(outputPath);
}

export async function ensureSampleLecturesSeeded(): Promise<void> {
  const caps = await detectCapabilities();
  const now = new Date().toISOString();

  for (const spec of SAMPLE_LECTURES) {
    const existing = db
      .prepare('SELECT id, stored_filename FROM lectures WHERE id = ?')
      .get(spec.id) as { id: string; stored_filename: string } | undefined;

    const targetPath = resolveSafePath(UPLOADS_DIR, spec.filename);
    let duration = 27.5;

    if (!fs.existsSync(targetPath) && caps.ffmpegAvailable) {
      try {
        const probed = await generateDemoMp4(spec, targetPath);
        if (probed > 0) duration = probed;
      } catch (err) {
        console.warn(`Could not synthesize demo video ${spec.filename}:`, err);
      }
    } else if (fs.existsSync(targetPath) && caps.ffprobeAvailable) {
      const probed = await probeMediaDuration(targetPath);
      if (probed > 0) duration = probed;
    }

    const fileSize = fs.existsSync(targetPath) ? fs.statSync(targetPath).size : 0;

    if (!existing) {
      db.exec('BEGIN');
      try {
        db.prepare(
          `INSERT INTO lectures (
            id, title, subject, instructor, description,
            original_filename, stored_filename, audio_filename,
            file_size_bytes, duration_seconds, is_sample,
            caption_source, transcription_status, transcription_error,
            audio_extracted, whisper_model, uploaded_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 1, 'sample', 'completed', NULL, 0, NULL, 'SignBridge Demo Library', ?, ?)`
        ).run(
          spec.id,
          spec.title,
          spec.subject,
          spec.instructor,
          spec.description,
          spec.filename,
          spec.filename,
          fileSize,
          duration,
          now,
          now
        );

        const segStmt = db.prepare(
          `INSERT INTO transcript_segments (lecture_id, segment_index, start_time, end_time, text)
           VALUES (?, ?, ?, ?, ?)`
        );
        spec.segments.forEach((seg, idx) => {
          const end = Math.min(seg.end, duration);
          segStmt.run(spec.id, idx, seg.start, end > seg.start ? end : seg.end, seg.text);
        });
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    } else if (fileSize > 0) {
      db.prepare('UPDATE lectures SET file_size_bytes = ?, duration_seconds = ? WHERE id = ?').run(
        fileSize,
        duration,
        spec.id
      );
    }
  }
}
