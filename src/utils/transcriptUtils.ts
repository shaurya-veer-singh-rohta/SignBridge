import type { IslSequence, TranscriptSegment } from '../types';

export const MAX_UPLOAD_BYTES = 250 * 1024 * 1024; // 250 MB

export function formatTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(secs)}`;
  }
  return `${pad(minutes)}:${pad(secs)}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function findActiveSegment(
  segments: TranscriptSegment[],
  currentTime: number
): TranscriptSegment | null {
  if (!segments.length || !Number.isFinite(currentTime) || currentTime < 0) {
    return null;
  }
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (currentTime >= seg.start && currentTime < seg.end) {
      return seg;
    }
  }
  // If exactly at the end of the final segment, highlight it briefly
  const last = segments[segments.length - 1];
  if (last && currentTime >= last.start && currentTime <= last.end + 0.25) {
    return last;
  }
  return null;
}

export function filterTranscriptSegments(
  segments: TranscriptSegment[],
  query: string
): TranscriptSegment[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return segments;
  return segments.filter((seg) => seg.text.toLowerCase().includes(normalized));
}

export function formatTranscriptTxt(
  lectureTitle: string,
  captionSource: 'none' | 'sample' | 'whisper',
  segments: TranscriptSegment[]
): string {
  const sourceLabel =
    captionSource === 'whisper'
      ? 'Source: faster-whisper speech transcription'
      : captionSource === 'sample'
        ? 'Source: Sample demonstration captions (clearly labeled demo data)'
        : 'Source: None';

  const header = [
    `SignBridge Lecture Transcript`,
    `Title: ${lectureTitle}`,
    sourceLabel,
    `------------------------------------------------------------`,
    '',
  ].join('\n');

  const body = segments
    .map((seg) => `[${formatTimestamp(seg.start)} - ${formatTimestamp(seg.end)}] ${seg.text}`)
    .join('\n');

  return `${header}${body}\n`;
}

export function validateVideoFileMeta(file: {
  name: string;
  size: number;
  type: string;
}): { valid: boolean; error?: string } {
  const lowerName = file.name.trim().toLowerCase();
  if (!lowerName.endsWith('.mp4')) {
    return { valid: false, error: 'Only MP4 video files (.mp4) are supported.' };
  }
  if (file.type && file.type !== 'video/mp4' && file.type !== 'application/octet-stream') {
    return { valid: false, error: `Unsupported media type (${file.type}). Please upload an MP4 video.` };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'Selected video file is empty.' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: 'File exceeds the 250 MB size limit.' };
  }
  return { valid: true };
}

export interface IslMatchResult {
  matchedSequence: IslSequence | null;
  hasVerifiedAnimation: boolean;
  statusMessage: string;
}

/**
 * Strictly matches caption text against the ISL v1 registry.
 * Never claims a verified ISL translation unless:
 * 1. language === 'ISL'
 * 2. validationStatus === 'verified'
 * 3. animationAssetRef is a non-empty verified human-authored asset reference.
 */
export function matchValidatedIslSequence(
  captionText: string,
  sequences: IslSequence[]
): IslMatchResult {
  const unavailable = 'ISL interpretation for this content is not yet available.';
  const normalized = captionText.trim().toLowerCase();
  if (!normalized) {
    return {
      matchedSequence: null,
      hasVerifiedAnimation: false,
      statusMessage: unavailable,
    };
  }

  const islOnly = sequences.filter((s) => s.language === 'ISL');
  const found =
    islOnly.find((seq) =>
      seq.keywords.some((kw) => normalized.includes(kw.toLowerCase()))
    ) ?? null;

  if (!found) {
    return {
      matchedSequence: null,
      hasVerifiedAnimation: false,
      statusMessage: unavailable,
    };
  }

  const isPlayableVerified =
    found.validationStatus === 'verified' && Boolean(found.animationAssetRef?.trim());

  if (!isPlayableVerified) {
    return {
      matchedSequence: found,
      hasVerifiedAnimation: false,
      statusMessage: unavailable,
    };
  }

  return {
    matchedSequence: found,
    hasVerifiedAnimation: true,
    statusMessage: `Verified ISL sequence: ${found.concept}`,
  };
}
