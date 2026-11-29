import type {
  ActivityLog,
  HealthResponse,
  Lecture,
  TranscriptSegment,
} from '../types';

export const STATIC_HEALTH: HealthResponse = {
  status: 'ok',
  service: 'signbridge-static',
  timestamp: new Date().toISOString(),
  capabilities: {
    database: 'static-demo',
    ffmpegAvailable: false,
    ffprobeAvailable: false,
    pythonAvailable: false,
    fasterWhisperAvailable: false,
    geminiConfigured: false,
  },
};

const NOW_ISO = '2026-11-29T00:00:00.000Z';

export const STATIC_SAMPLE_LECTURES: Lecture[] = [
  {
    id: 'sample-biology-photosynthesis',
    title: 'Introduction to Photosynthesis and Plant Energy',
    subject: 'Biology · Grade 10',
    instructor: 'Dr. Meera Deshmukh',
    description:
      'Sample demonstration lecture explaining how plants convert sunlight, water, and carbon dioxide into glucose and oxygen. Captions on this demo lecture are clearly labeled as sample captions.',
    originalFilename: 'sample-biology-photosynthesis.mp4',
    fileSizeBytes: 1240000,
    durationSeconds: 27.5,
    isSample: true,
    captionSource: 'sample',
    transcriptionStatus: 'completed',
    transcriptionError: null,
    audioExtracted: true,
    whisperModel: null,
    uploadedBy: 'SignBridge Demo',
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    segmentCount: 5,
  },
  {
    id: 'sample-cs-algorithms',
    title: 'Foundations of Algorithms and Step-by-Step Thinking',
    subject: 'Computer Science · Introductory',
    instructor: 'Prof. Arvind Nair',
    description:
      'Sample demonstration lecture introducing algorithmic thinking, clear inputs and outputs, and why step-by-step decomposition helps solve classroom computing problems. Includes clearly labeled sample captions.',
    originalFilename: 'sample-cs-algorithms.mp4',
    fileSizeBytes: 1180000,
    durationSeconds: 27.5,
    isSample: true,
    captionSource: 'sample',
    transcriptionStatus: 'completed',
    transcriptionError: null,
    audioExtracted: true,
    whisperModel: null,
    uploadedBy: 'SignBridge Demo',
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    segmentCount: 5,
  },
];

export const STATIC_TRANSCRIPTS: Record<string, TranscriptSegment[]> = {
  'sample-biology-photosynthesis': [
    {
      id: 1,
      start: 0.0,
      end: 4.5,
      text: 'Welcome to today’s classroom biology lecture on photosynthesis.',
    },
    {
      id: 2,
      start: 4.5,
      end: 10.2,
      text: 'Photosynthesis is the process plants use to convert light energy into chemical energy.',
    },
    {
      id: 3,
      start: 10.2,
      end: 16.0,
      text: 'Inside plant leaves, chlorophyll absorbs sunlight and combines water with carbon dioxide.',
    },
    {
      id: 4,
      start: 16.0,
      end: 21.8,
      text: 'This reaction produces glucose for plant growth and releases oxygen into the air.',
    },
    {
      id: 5,
      start: 21.8,
      end: 27.5,
      text: 'Please review these key stages and use the caption or question tools if you need anything repeated.',
    },
  ],
  'sample-cs-algorithms': [
    {
      id: 6,
      start: 0.0,
      end: 4.2,
      text: 'Hello class, today we are learning the foundations of algorithms.',
    },
    {
      id: 7,
      start: 4.2,
      end: 9.8,
      text: 'An algorithm is a clear, step-by-step procedure for solving a well-defined problem.',
    },
    {
      id: 8,
      start: 9.8,
      end: 15.6,
      text: 'Every reliable algorithm begins with specific inputs and finishes with a predictable output.',
    },
    {
      id: 9,
      start: 15.6,
      end: 22.0,
      text: 'For example, sorting student exam scores from highest to lowest follows repeatable comparison steps.',
    },
    {
      id: 10,
      start: 22.0,
      end: 27.5,
      text: 'Ask a question anytime if you would like to walk through another example together.',
    },
  ],
};

export const STATIC_ACTIVITY_LOGS: ActivityLog[] = [
  {
    id: 1,
    action: 'Loaded sample lectures',
    details: 'Synchronized captions, ISL hand signs, narration, and AAC ready',
    lectureId: 'sample-biology-photosynthesis',
    createdAt: NOW_ISO,
  },
];

const localUploadedLectures: Lecture[] = [];
const localVideoUrls: Record<string, string> = {};

export function addLocalUploadedLecture(formData: FormData): Lecture {
  const file = formData.get('video');
  const titleRaw = String(formData.get('title') || '').trim();
  const subject = String(formData.get('subject') || 'General Studies').trim();
  const instructor = String(formData.get('instructor') || 'Classroom Instructor').trim();
  const description = String(formData.get('description') || '').trim();

  const fileObj = file instanceof File ? file : null;
  const id = `local-${Date.now()}`;
  const now = new Date().toISOString();

  if (fileObj) {
    localVideoUrls[id] = URL.createObjectURL(fileObj);
  }

  const lecture: Lecture = {
    id,
    title: titleRaw || (fileObj ? fileObj.name.replace(/\.[^.]+$/, '') : 'Uploaded Lecture'),
    subject: subject || 'General Studies',
    instructor: instructor || 'Classroom Instructor',
    description,
    originalFilename: fileObj ? fileObj.name : 'lecture.mp4',
    fileSizeBytes: fileObj ? fileObj.size : 0,
    durationSeconds: 0,
    isSample: false,
    captionSource: 'none',
    transcriptionStatus: 'not_started',
    transcriptionError: null,
    audioExtracted: false,
    whisperModel: null,
    uploadedBy: 'Browser Session',
    createdAt: now,
    updatedAt: now,
    segmentCount: 0,
  };

  localUploadedLectures.unshift(lecture);
  return lecture;
}

export function getAllStaticLectures(): Lecture[] {
  return [...localUploadedLectures, ...STATIC_SAMPLE_LECTURES];
}

export function getStaticLecture(id: string): Lecture {
  return (
    localUploadedLectures.find((l) => l.id === id) ??
    STATIC_SAMPLE_LECTURES.find((l) => l.id === id) ??
    STATIC_SAMPLE_LECTURES[0]
  );
}

export function removeStaticLecture(id: string): void {
  const idx = localUploadedLectures.findIndex((l) => l.id === id);
  if (idx !== -1) {
    localUploadedLectures.splice(idx, 1);
  }
  if (localVideoUrls[id]) {
    URL.revokeObjectURL(localVideoUrls[id]);
    delete localVideoUrls[id];
  }
}

export function getStaticVideoUrl(id: string): string | null {
  return localVideoUrls[id] ?? null;
}
