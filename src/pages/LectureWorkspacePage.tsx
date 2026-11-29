import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Captions,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Hand,
  Headphones,
  Loader2,
  Maximize,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { AacPanel } from '../components/AacPanel';
import { BlindNarrationPanel } from '../components/BlindNarrationPanel';
import { GeminiAssistPanel } from '../components/GeminiAssistPanel';
import { IslSignPicturePanel } from '../components/IslSignPicturePanel';
import type { AppRoute } from '../components/Layout';
import type {
  AccessibilityModeKey,
  CaptionSizeOption,
  IslSequence,
  Lecture,
  TranscriptSegment,
  TranscriptionStatusResponse,
} from '../types';
import {
  filterTranscriptSegments,
  findActiveSegment,
  formatTimestamp,
  formatTranscriptTxt,
} from '../utils/transcriptUtils';

interface LectureWorkspacePageProps {
  lectureId: string;
  onNavigate: (route: AppRoute, lectureId?: string) => void;
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

const CAPTION_SIZE_CLASSES: Record<CaptionSizeOption, string> = {
  sm: 'text-sm leading-relaxed',
  md: 'text-base leading-relaxed',
  lg: 'text-lg leading-relaxed',
  xl: 'text-xl sm:text-2xl leading-snug',
};

function statusBadgeMeta(status: string, captionSource: string): {
  label: string;
  className: string;
} {
  if (captionSource === 'sample' && status === 'completed') {
    return { label: 'Sample Captions (Demo)', className: 'text-amber-800' };
  }
  switch (status) {
    case 'completed':
      return { label: 'Completed (Whisper)', className: 'text-emerald-700' };
    case 'queued':
      return { label: 'Queued', className: 'text-[#9DB5FF]' };
    case 'processing':
      return { label: 'Processing', className: 'text-[#9DB5FF]' };
    case 'failed':
      return { label: 'Failed', className: 'text-red-700' };
    default:
      return { label: 'Not started', className: 'sb-text-muted' };
  }
}

export function LectureWorkspacePage({ lectureId, onNavigate }: LectureWorkspacePageProps) {
  const {
    health,
    modes,
    toggleMode,
    settings,
    updateSettings,
    speakText,
    announce,
  } = useApp();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const lastAutoSpokenSegmentIdRef = useRef<number | null>(null);

  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [captionSource, setCaptionSource] = useState<'none' | 'sample' | 'whisper'>('none');
  const [txStatus, setTxStatus] = useState<TranscriptionStatusResponse | null>(null);
  const [islSequences, setIslSequences] = useState<IslSequence[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [triggering, setTriggering] = useState(false);

  // Video player state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [localVideoOverrideUrl, setLocalVideoOverrideUrl] = useState<string | null>(null);
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Transcript UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  const loadLectureData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [lecRes, txRes, statusRes, islRes] = await Promise.all([
        api.getLecture(lectureId),
        api.getTranscription(lectureId),
        api.getTranscriptionStatus(lectureId),
        api.getIslSequences(),
      ]);
      setLecture(lecRes.lecture);
      setSegments(txRes.segments);
      setCaptionSource(txRes.captionSource);
      setTxStatus(statusRes);
      setIslSequences(islRes.sequences);
      if (lecRes.lecture.durationSeconds > 0) {
        setDuration(lecRes.lecture.durationSeconds);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load lecture.');
    } finally {
      setLoading(false);
    }
  }, [lectureId]);

  useEffect(() => {
    void loadLectureData();
  }, [loadLectureData]);

  // Poll transcription status while queued or processing
  useEffect(() => {
    if (!txStatus || (txStatus.status !== 'queued' && txStatus.status !== 'processing')) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const nextStatus = await api.getTranscriptionStatus(lectureId);
        setTxStatus(nextStatus);
        if (nextStatus.status === 'completed') {
          const tx = await api.getTranscription(lectureId);
          setSegments(tx.segments);
          setCaptionSource(tx.captionSource);
          announce('Lecture transcription completed.');
        } else if (nextStatus.status === 'failed') {
          announce('Lecture transcription failed. Check status details.');
        }
      } catch {
        // Keep polling gracefully on transient errors
      }
    }, 1500);

    return () => window.clearInterval(timer);
  }, [lectureId, txStatus, announce]);

  const activeSegment = useMemo(
    () => findActiveSegment(segments, currentTime),
    [segments, currentTime]
  );

  const filteredSegments = useMemo(
    () => filterTranscriptSegments(segments, searchQuery),
    [segments, searchQuery]
  );

  // Auto-narrate new active captions when Blind mode + autoNarration are enabled
  useEffect(() => {
    if (!modes.blind || !settings.autoNarration || !isPlaying || !activeSegment) {
      return;
    }
    if (lastAutoSpokenSegmentIdRef.current !== activeSegment.id) {
      lastAutoSpokenSegmentIdRef.current = activeSegment.id;
      speakText(activeSegment.text, 'narration', { isAutoTriggered: true });
    }
  }, [activeSegment, isPlaying, modes.blind, settings.autoNarration, speakText]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {
        // Handled by browser autoplay rules
      });
    } else {
      video.pause();
    }
  }, []);

  const seekTo = useCallback(
    (timeSeconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      const clamped = Math.max(0, Math.min(timeSeconds, duration || video.duration || timeSeconds));
      video.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration]
  );

  const handleToggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const handleVolumeChange = (nextVol: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = nextVol;
    video.muted = nextVol === 0;
    setVolume(nextVol);
    setMuted(nextVol === 0);
  };

  const handleRateChange = (rate: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = rate;
    setPlaybackRate(rate);
  };

  const handleFullscreen = () => {
    const el = videoContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen?.().catch(() => {});
    }
  };

  // Accessible keyboard shortcuts (when not typing inside an input/textarea)
  useEffect(() => {
    if (!settings.keyboardShortcutsEnabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'j' || e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(currentTime - 5);
      } else if (e.key.toLowerCase() === 'l' || e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentTime + 5);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleFullscreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTime, handleToggleMute, seekTo, settings.keyboardShortcutsEnabled, togglePlay]);

  const handleTriggerTranscription = async () => {
    setTriggering(true);
    try {
      await api.triggerTranscription(lectureId);
      const nextStatus = await api.getTranscriptionStatus(lectureId);
      setTxStatus(nextStatus);
      announce('Started FFmpeg audio extraction and faster-whisper transcription.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start transcription.');
    } finally {
      setTriggering(false);
    }
  };

  const handleCopyTranscript = async () => {
    if (!lecture || !segments.length) return;
    const text = formatTranscriptTxt(lecture.title, captionSource, segments);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTranscript(true);
      announce('Copied lecture transcript to clipboard.');
      window.setTimeout(() => setCopiedTranscript(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadTxt = () => {
    if (!lecture || !segments.length) return;
    const content = formatTranscriptTxt(lecture.title, captionSource, segments);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${lecture.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-transcript.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    announce('Downloaded transcript as TXT file.');
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 rounded-lg bg-white/[0.06] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-96 rounded-xl bg-white/[0.06] animate-pulse" />
          <div className="lg:col-span-4 h-96 rounded-xl bg-white/[0.06] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !lecture) {
    return (
      <div className="max-w-xl mx-auto sb-surface border sb-border rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden />
          <div>
            <h1 className="font-display font-semibold text-lg">Unable to Open Lecture</h1>
            <p className="text-sm sb-text-secondary mt-1">
              {error || 'The requested lecture could not be found.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="sb-btn-primary px-4 py-2 rounded-lg text-sm font-semibold"
        >
          Back to Lecture Library
        </button>
      </div>
    );
  }

  const currentStatus = txStatus?.status ?? lecture.transcriptionStatus;
  const statusInfo = statusBadgeMeta(currentStatus, captionSource);

  const modeButtons: Array<{
    key: AccessibilityModeKey;
    label: string;
    icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  }> = [
    { key: 'standard', label: 'Standard', icon: Captions },
    { key: 'isl', label: 'ISL', icon: Hand },
    { key: 'blind', label: 'Blind / Low Vision', icon: Headphones },
    { key: 'aac', label: 'AAC', icon: MessageSquare },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header + Non-Exclusive Accessibility Mode Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b sb-border">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sb-text-muted">
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="inline-flex items-center gap-1 hover:text-[#9DB5FF] hover:underline whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden />
              Lecture Library
            </button>
            <span aria-hidden="true">/</span>
            <span className="whitespace-nowrap">{lecture.subject}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{lecture.instructor}</span>
          </div>
          <h1 className="font-display font-bold text-xl sm:text-2xl tracking-tight leading-snug">
            {lecture.title}
          </h1>
        </div>

        {/* Multi-Mode Combinable Toggle Controls */}
        <div className="space-y-1">
          <div className="text-[11px] font-medium sb-text-muted">
            Accessibility Modes (combine any or all together)
          </div>
          <div
            role="group"
            aria-label="Accessibility modes"
            className="flex flex-wrap items-center gap-2"
          >
            {modeButtons.map((btn) => {
              const Icon = btn.icon;
              const active = modes[btn.key];
              return (
                <button
                  key={btn.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleMode(btn.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap min-h-9 ${
                    active
                      ? 'bg-[#648BFF] text-white border-[#648BFF]'
                      : 'sb-surface sb-border sb-text-secondary hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>{btn.label}</span>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Primary Column: Video Player + Synchronized Captions + Blind/AAC/Gemini Panels */}
        <div className="lg:col-span-8 space-y-5">
          {/* Video Player Card */}
          <div
            ref={videoContainerRef}
            className="sb-surface border sb-border rounded-xl overflow-hidden"
          >
            <div className="relative bg-slate-950 aspect-video flex items-center justify-center">
              <video
                ref={videoRef}
                src={localVideoOverrideUrl ?? api.getVideoUrl(lecture.id)}
                preload="metadata"
                onClick={togglePlay}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onError={() => setVideoLoadFailed(true)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => {
                  setVideoLoadFailed(false);
                  if (Number.isFinite(e.currentTarget.duration)) {
                    setDuration(e.currentTarget.duration);
                  }
                }}
                className="w-full h-full object-contain cursor-pointer"
              />
              {videoLoadFailed && !localVideoOverrideUrl && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#08090C]/90 p-6 text-center">
                  <p className="text-sm text-[#A1A1AA] max-w-md">
                    Video stream is unavailable on static hosting. Select a local MP4 file to play it here.
                  </p>
                  <label className="sb-btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer">
                    Choose Local MP4
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setLocalVideoOverrideUrl(URL.createObjectURL(file));
                          setVideoLoadFailed(false);
                        }
                      }}
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Custom Accessible Video Control Bar */}
            <div className="p-3.5 sm:p-4 border-t sb-border space-y-3">
              {/* Seek Bar */}
              <div className="flex items-center gap-3">
                <span className="font-mono-tabular text-xs sb-text-muted w-12">
                  {formatTimestamp(currentTime)}
                </span>
                <input
                  type="range"
                  aria-label="Seek lecture timeline"
                  min={0}
                  max={duration > 0 ? duration : 1}
                  step={0.1}
                  value={Math.min(currentTime, duration > 0 ? duration : 1)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  className="flex-1 accent-blue-700 cursor-pointer"
                />
                <span className="font-mono-tabular text-xs sb-text-muted w-12 text-right">
                  {formatTimestamp(duration)}
                </span>
              </div>

              {/* Playback Buttons Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause lecture video' : 'Play lecture video'}
                    className="sb-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 min-h-10"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-4 h-4" aria-hidden />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" aria-hidden />
                        Play
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? 'Unmute video audio' : 'Mute video audio'}
                    className="p-2 rounded-lg border sb-border hover:bg-white/[0.06] min-h-10 min-w-10 flex items-center justify-center"
                  >
                    {muted ? (
                      <VolumeX className="w-4 h-4" aria-hidden />
                    ) : (
                      <Volume2 className="w-4 h-4" aria-hidden />
                    )}
                  </button>

                  <input
                    type="range"
                    aria-label="Video volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className="w-20 sm:w-24 accent-blue-700"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="playback-speed-select" className="sr-only">
                    Playback speed
                  </label>
                  <select
                    id="playback-speed-select"
                    value={playbackRate}
                    onChange={(e) => handleRateChange(Number(e.target.value))}
                    className="px-2.5 py-2 rounded-lg border sb-border sb-surface text-xs font-mono-tabular min-h-10"
                  >
                    {PLAYBACK_RATES.map((rate) => (
                      <option key={rate} value={rate}>
                        {rate}x speed
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleFullscreen}
                    aria-label="Toggle fullscreen video"
                    className="p-2 rounded-lg border sb-border hover:bg-white/[0.06] min-h-10 min-w-10 flex items-center justify-center"
                  >
                    <Maximize className="w-4 h-4" aria-hidden />
                  </button>
                </div>
              </div>
            </div>

            {/* Synchronized Live Captions Bar */}
            {modes.standard && (
              <div
                aria-label="Synchronized lecture captions"
                aria-live="polite"
                className={`p-4 sm:p-5 border-t sb-border space-y-3 ${
                  settings.highContrastCaptions
                    ? 'bg-black text-yellow-300 border-white'
                    : 'sb-surface-muted'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">Live Captions</span>
                    <span aria-hidden="true">·</span>
                    <span className={settings.highContrastCaptions ? 'text-yellow-200' : 'sb-text-muted'}>
                      {captionSource === 'sample'
                        ? 'Sample demonstration captions'
                        : captionSource === 'whisper'
                          ? `faster-whisper (${lecture.whisperModel || 'base'})`
                          : 'No transcript generated yet'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center border rounded-md overflow-hidden sb-border">
                      {(['sm', 'md', 'lg', 'xl'] as CaptionSizeOption[]).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => updateSettings({ captionSize: sz })}
                          aria-label={`Set caption font size to ${sz}`}
                          aria-pressed={settings.captionSize === sz}
                          className={`px-2 py-1 text-[11px] font-semibold uppercase ${
                            settings.captionSize === sz
                              ? 'bg-[#648BFF] text-white'
                              : settings.highContrastCaptions
                                ? 'bg-neutral-900 text-white hover:bg-neutral-800'
                                : 'sb-surface sb-text-secondary hover:bg-white/[0.06]'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({ highContrastCaptions: !settings.highContrastCaptions })
                      }
                      aria-pressed={settings.highContrastCaptions}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                        settings.highContrastCaptions
                          ? 'bg-yellow-400 text-black border-white'
                          : 'sb-surface sb-border sb-text-secondary hover:bg-white/[0.06]'
                      }`}
                    >
                      High-Contrast Captions
                    </button>
                  </div>
                </div>

                <div
                  className={`min-h-[3.5rem] flex items-center font-medium ${
                    CAPTION_SIZE_CLASSES[settings.captionSize]
                  }`}
                  data-testid="active-caption-display"
                >
                  {activeSegment ? (
                    <span>{activeSegment.text}</span>
                  ) : segments.length > 0 ? (
                    <span className={settings.highContrastCaptions ? 'text-neutral-300' : 'sb-text-muted'}>
                      Press Play or click any timestamped segment in the transcript to display synchronized captions.
                    </span>
                  ) : (
                    <span className={settings.highContrastCaptions ? 'text-neutral-300' : 'sb-text-muted'}>
                      No captions available yet. Trigger Whisper transcription on the right to process audio.
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Blind & Low-Vision Panel (Active when modes.blind === true) */}
          {modes.blind && (
            <BlindNarrationPanel
              activeCaptionText={activeSegment?.text ?? ''}
              segments={segments}
            />
          )}

          {/* AAC Communication Panel (Active when modes.aac === true) */}
          {modes.aac && <AacPanel />}

          {/* Optional Gemini Study Assistant */}
          <GeminiAssistPanel
            lectureId={lecture.id}
            hasTranscript={segments.length > 0}
            captionSource={captionSource}
            geminiConfigured={Boolean(health?.capabilities.geminiConfigured)}
          />
        </div>

        {/* Right Column: ISL Avatar Panel + Transcription Pipeline + Searchable Transcript */}
        <div className="lg:col-span-4 space-y-5">
          {/* ISL Real Hand Sign Pictures Panel (Active when modes.isl === true) */}
          {modes.isl && (
            <IslSignPicturePanel
              activeSegment={activeSegment}
              currentTime={currentTime}
              isPlaying={isPlaying}
            />
          )}

          {/* Speech Recognition / Transcription Status Card */}
          <section
            aria-label="Speech recognition and transcription pipeline"
            className="sb-surface border sb-border rounded-xl p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-sm">
                  Whisper Transcription Pipeline
                </h2>
                <p className="text-xs sb-text-muted mt-0.5">
                  FFmpeg mono 16 kHz audio extraction + faster-whisper
                </p>
              </div>
              <span className={`text-xs font-semibold ${statusInfo.className}`}>
                {statusInfo.label}
              </span>
            </div>

            <dl className="text-xs space-y-1.5 pt-2 border-t sb-border">
              <div className="flex justify-between gap-2">
                <dt className="sb-text-muted">Audio Extraction (16 kHz mono)</dt>
                <dd className="font-medium">
                  {txStatus?.audioExtracted ? 'Extracted (WAV saved)' : 'Not extracted yet'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="sb-text-muted">Transcript Segments</dt>
                <dd className="font-mono-tabular font-medium">{segments.length}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="sb-text-muted">Caption Source</dt>
                <dd className="font-medium">
                  {captionSource === 'sample'
                    ? 'Sample demo captions'
                    : captionSource === 'whisper'
                      ? 'faster-whisper'
                      : 'None'}
                </dd>
              </div>
            </dl>

            {(currentStatus === 'queued' || currentStatus === 'processing') && (
              <div
                role="status"
                aria-live="polite"
                className="p-3 rounded-lg bg-[#648BFF]/10 border border-[#648BFF]/25 text-xs text-[#9DB5FF] flex items-center gap-2"
              >
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                <span>
                  {currentStatus === 'queued'
                    ? 'Job queued in background worker...'
                    : 'Running FFmpeg audio extraction and faster-whisper...'}
                </span>
              </div>
            )}

            {currentStatus === 'failed' && txStatus?.error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 space-y-1.5"
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  Transcription Setup / Runtime Notice
                </div>
                <p className="leading-relaxed">{txStatus.error}</p>
              </div>
            )}

            {currentStatus === 'completed' && captionSource === 'whisper' && (
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
                <span>Real Whisper transcript persisted in SQLite.</span>
              </div>
            )}

            <button
              type="button"
              disabled={triggering || currentStatus === 'queued' || currentStatus === 'processing'}
              onClick={() => void handleTriggerTranscription()}
              className="w-full px-4 py-2.5 rounded-lg border sb-border text-xs font-semibold hover:bg-white/[0.06] disabled:opacity-45 inline-flex items-center justify-center gap-2 min-h-10"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden />
              {currentStatus === 'failed'
                ? 'Retry Whisper Transcription'
                : captionSource === 'sample'
                  ? 'Run Real FFmpeg + Whisper Pipeline'
                  : currentStatus === 'completed'
                    ? 'Re-run Whisper Transcription'
                    : 'Start Whisper Transcription'}
            </button>
          </section>

          {/* Interactive Searchable Transcript Panel */}
          <section
            aria-label="Synchronized lecture transcript"
            className="sb-surface border sb-border rounded-xl overflow-hidden flex flex-col"
          >
            <div className="p-4 border-b sb-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-semibold text-sm">Lecture Transcript</h2>
                  <p className="text-xs sb-text-muted">
                    Click any timestamp to seek the video
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!segments.length}
                    onClick={() => void handleCopyTranscript()}
                    aria-label="Copy transcript text"
                    className="p-2 rounded-lg border sb-border hover:bg-white/[0.06] disabled:opacity-40 min-h-9 min-w-9 flex items-center justify-center"
                    title="Copy transcript"
                  >
                    {copiedTranscript ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!segments.length}
                    onClick={handleDownloadTxt}
                    aria-label="Download transcript as TXT"
                    className="px-2.5 py-2 rounded-lg border sb-border hover:bg-white/[0.06] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 min-h-9 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden />
                    TXT
                  </button>
                </div>
              </div>

              {/* Search within transcript */}
              <div className="relative">
                <Search
                  className="w-4 h-4 sb-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden
                />
                <input
                  type="search"
                  aria-label="Search within transcript"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search within transcript..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border sb-border sb-surface text-xs min-h-10"
                />
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y sb-border">
              {segments.length === 0 ? (
                <div className="p-6 text-center text-xs sb-text-muted">
                  No transcript segments saved for this lecture yet.
                </div>
              ) : filteredSegments.length === 0 ? (
                <div className="p-6 text-center text-xs sb-text-muted">
                  No transcript segments match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                filteredSegments.map((seg) => {
                  const isActive = activeSegment?.id === seg.id;
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => seekTo(seg.start)}
                      className={`w-full text-left px-4 py-3 transition-colors flex items-start gap-3 ${
                        isActive
                          ? 'bg-[#648BFF]/15 text-[#F5F5F7]'
                          : 'hover:bg-white/[0.04] sb-text-secondary'
                      }`}
                    >
                      <span className="font-mono-tabular text-[11px] font-semibold text-[#9DB5FF] shrink-0 mt-0.5">
                        {formatTimestamp(seg.start)}
                      </span>
                      <span className={`text-xs leading-relaxed ${isActive ? 'font-semibold' : ''}`}>
                        {seg.text}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
