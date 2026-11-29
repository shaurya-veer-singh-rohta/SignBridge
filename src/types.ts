export type TranscriptionStatus =
  | 'not_started'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed';

export type CaptionSource = 'none' | 'sample' | 'whisper';

export interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
}

export interface Lecture {
  id: string;
  title: string;
  subject: string;
  instructor: string;
  description: string;
  originalFilename: string;
  fileSizeBytes: number;
  durationSeconds: number;
  isSample: boolean;
  captionSource: CaptionSource;
  transcriptionStatus: TranscriptionStatus;
  transcriptionError: string | null;
  audioExtracted: boolean;
  whisperModel: string | null;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
  segmentCount?: number;
}

export interface TranscriptionStatusResponse {
  lectureId: string;
  status: TranscriptionStatus;
  captionSource: CaptionSource;
  audioExtracted: boolean;
  audioDurationSeconds: number | null;
  whisperModel: string | null;
  error: string | null;
  segmentCount: number;
  updatedAt: string;
}

export interface TranscriptionResponse {
  lectureId: string;
  status: TranscriptionStatus;
  captionSource: CaptionSource;
  isSample: boolean;
  whisperModel: string | null;
  segments: TranscriptSegment[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'student' | 'educator' | 'accessibility_coordinator';
  institution: string;
  createdAt: string;
}

export interface ActivityLog {
  id: number;
  action: string;
  details: string;
  lectureId: string | null;
  createdAt: string;
}

export type AccessibilityModeKey = 'standard' | 'isl' | 'blind' | 'aac';

export interface AccessibilityModes {
  standard: boolean;
  isl: boolean;
  blind: boolean;
  aac: boolean;
}

export type TextSizeOption = 'standard' | 'large' | 'xlarge';
export type CaptionSizeOption = 'sm' | 'md' | 'lg' | 'xl';

export interface AccessibilitySettings {
  textSize: TextSizeOption;
  highContrast: boolean;
  speechRate: number;
  autoNarration: boolean;
  captionSize: CaptionSizeOption;
  highContrastCaptions: boolean;
  reducedMotion: boolean;
  keyboardShortcutsEnabled: boolean;
}

export interface IslSequence {
  sequenceId: string;
  language: 'ISL';
  concept: string;
  keywords: string[];
  islContentRef: string;
  animationAssetRef: string | null;
  validationStatus: 'verified' | 'pending_review';
  source: string;
  reviewedBy: string;
  notes: string;
}

export type GeminiAssistTask =
  | 'summarize'
  | 'explain'
  | 'key_points'
  | 'revision_questions'
  | 'lecture_notes';

export interface GeminiAssistResponse {
  task: GeminiAssistTask;
  model: string;
  captionSource: CaptionSource;
  content: string;
  generatedAt: string;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
  capabilities: {
    database: string;
    ffmpegAvailable: boolean;
    ffprobeAvailable: boolean;
    pythonAvailable: boolean;
    fasterWhisperAvailable: boolean;
    geminiConfigured: boolean;
  };
}
