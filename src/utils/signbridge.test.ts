import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterTranscriptSegments,
  findActiveSegment,
  formatFileSize,
  formatTimestamp,
  formatTranscriptTxt,
  matchValidatedIslSequence,
  validateVideoFileMeta,
} from './transcriptUtils';
import {
  DEFAULT_ACCESSIBILITY_MODES,
  countActiveModes,
  decideSpeechArbitration,
  sanitizeSettings,
  toggleAccessibilityMode,
} from './accessibilityUtils';
import type { IslSequence, TranscriptSegment } from '../types';

const SAMPLE_SEGMENTS: TranscriptSegment[] = [
  { id: 1, start: 0, end: 4.5, text: 'Welcome to biology class on photosynthesis.' },
  { id: 2, start: 4.5, end: 10.0, text: 'Chlorophyll absorbs sunlight inside plant leaves.' },
  { id: 3, start: 10.0, end: 15.5, text: 'Plants produce glucose and release oxygen.' },
];

test('findActiveSegment synchronizes captions accurately with video timestamps', () => {
  assert.equal(findActiveSegment(SAMPLE_SEGMENTS, 0)?.id, 1);
  assert.equal(findActiveSegment(SAMPLE_SEGMENTS, 4.49)?.id, 1);
  assert.equal(findActiveSegment(SAMPLE_SEGMENTS, 4.5)?.id, 2);
  assert.equal(findActiveSegment(SAMPLE_SEGMENTS, 12.1)?.id, 3);
  assert.equal(findActiveSegment(SAMPLE_SEGMENTS, 25.0), null);
});

test('filterTranscriptSegments performs case-insensitive search', () => {
  const hits = filterTranscriptSegments(SAMPLE_SEGMENTS, 'CHLOROPHYLL');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 2);
  assert.equal(filterTranscriptSegments(SAMPLE_SEGMENTS, '').length, 3);
});

test('formatTimestamp and formatFileSize format values consistently', () => {
  assert.equal(formatTimestamp(0), '00:00');
  assert.equal(formatTimestamp(65), '01:05');
  assert.equal(formatTimestamp(3661), '01:01:01');
  assert.equal(formatFileSize(1024 * 1024 * 2.5), '2.5 MB');
});

test('formatTranscriptTxt labels sample vs Whisper sources clearly', () => {
  const sampleTxt = formatTranscriptTxt('Bio 101', 'sample', SAMPLE_SEGMENTS);
  assert.match(sampleTxt, /Sample demonstration captions/);
  assert.match(sampleTxt, /\[00:04 - 00:10\] Chlorophyll/);

  const whisperTxt = formatTranscriptTxt('Bio 101', 'whisper', SAMPLE_SEGMENTS);
  assert.match(whisperTxt, /faster-whisper speech transcription/);
});

test('validateVideoFileMeta enforces MP4 format and 250MB limit', () => {
  assert.equal(
    validateVideoFileMeta({ name: 'lecture.mp4', size: 1024 * 1024, type: 'video/mp4' }).valid,
    true
  );
  assert.equal(
    validateVideoFileMeta({ name: 'slides.pdf', size: 5000, type: 'application/pdf' }).valid,
    false
  );
  assert.equal(
    validateVideoFileMeta({ name: 'empty.mp4', size: 0, type: 'video/mp4' }).valid,
    false
  );
  assert.equal(
    validateVideoFileMeta({ name: 'huge.mp4', size: 300 * 1024 * 1024, type: 'video/mp4' }).valid,
    false
  );
});

test('matchValidatedIslSequence never presents unverified ISL entries as live translations', () => {
  const pendingSeq: IslSequence[] = [
    {
      sequenceId: 'ISL-EDU-0003',
      language: 'ISL',
      concept: 'Photosynthesis',
      keywords: ['photosynthesis'],
      islContentRef: 'ISLRTC-STEM-BIO-014',
      animationAssetRef: null,
      validationStatus: 'pending_review',
      source: 'ISLRTC Reference',
      reviewedBy: 'Pending',
      notes: 'Prototype only',
    },
  ];

  const pendingResult = matchValidatedIslSequence('Today we study photosynthesis', pendingSeq);
  assert.equal(pendingResult.hasVerifiedAnimation, false);
  assert.equal(
    pendingResult.statusMessage,
    'ISL interpretation for this content is not yet available.'
  );

  const verifiedSeq: IslSequence[] = [
    {
      ...pendingSeq[0],
      validationStatus: 'verified',
      animationAssetRef: 'isl/verified/bio_photosynthesis_v1.glb',
    },
  ];
  const verifiedResult = matchValidatedIslSequence('Today we study photosynthesis', verifiedSeq);
  assert.equal(verifiedResult.hasVerifiedAnimation, true);
  assert.match(verifiedResult.statusMessage, /Verified ISL sequence/);
});

test('toggleAccessibilityMode supports combining all four modes simultaneously', () => {
  let modes = { ...DEFAULT_ACCESSIBILITY_MODES }; // standard + isl
  modes = toggleAccessibilityMode(modes, 'blind');
  modes = toggleAccessibilityMode(modes, 'aac');
  assert.equal(countActiveModes(modes), 4);
  assert.deepEqual(modes, { standard: true, isl: true, blind: true, aac: true });

  // Turning off all modes falls back safely to Standard
  modes = toggleAccessibilityMode(modes, 'isl');
  modes = toggleAccessibilityMode(modes, 'blind');
  modes = toggleAccessibilityMode(modes, 'aac');
  modes = toggleAccessibilityMode(modes, 'standard');
  assert.equal(modes.standard, true);
});

test('decideSpeechArbitration prevents automatic narration from interrupting AAC student speech', () => {
  const autoDuringAac = decideSpeechArbitration({
    activeChannel: 'aac',
    incomingChannel: 'narration',
    isAutoTriggered: true,
  });
  assert.equal(autoDuringAac.allowSpeak, false);
  assert.equal(autoDuringAac.cancelCurrent, false);

  const aacDuringNarration = decideSpeechArbitration({
    activeChannel: 'narration',
    incomingChannel: 'aac',
    isAutoTriggered: false,
  });
  assert.equal(aacDuringNarration.allowSpeak, true);
  assert.equal(aacDuringNarration.cancelCurrent, true);
});

test('sanitizeSettings clamps invalid values to safe accessibility defaults', () => {
  const cleaned = sanitizeSettings({
    textSize: 'giant',
    speechRate: 99,
    highContrast: true,
    reducedMotion: true,
  });
  assert.equal(cleaned.textSize, 'standard');
  assert.equal(cleaned.speechRate, 1.0);
  assert.equal(cleaned.highContrast, true);
  assert.equal(cleaned.reducedMotion, true);
});
