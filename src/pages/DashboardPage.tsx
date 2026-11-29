import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Play,
  Sliders,
  Upload,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import type { AppRoute } from '../components/Layout';
import type { ActivityLog, Lecture } from '../types';
import { countActiveModes, getActiveModeLabels } from '../utils/accessibilityUtils';
import { formatTimestamp } from '../utils/transcriptUtils';

interface DashboardPageProps {
  onNavigate: (route: AppRoute, lectureId?: string) => void;
}

function renderStatusText(lecture: Lecture): { label: string; colorClass: string } {
  if (lecture.captionSource === 'sample') {
    return { label: 'Sample captions ready', colorClass: 'text-amber-700' };
  }
  switch (lecture.transcriptionStatus) {
    case 'completed':
      return { label: 'Whisper transcribed', colorClass: 'text-emerald-700' };
    case 'processing':
      return { label: 'Processing audio', colorClass: 'text-[#9DB5FF]' };
    case 'queued':
      return { label: 'Queued', colorClass: 'text-[#9DB5FF]' };
    case 'failed':
      return { label: 'Transcription failed', colorClass: 'text-red-700' };
    default:
      return { label: 'Not transcribed yet', colorClass: 'sb-text-muted' };
  }
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { user, modes, toggleMode, settings, updateSettings, announce } = useApp();
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [lecRes, actRes] = await Promise.all([api.listLectures(), api.getActivity()]);
        if (!active) return;
        setLectures(lecRes.lectures);
        setActivities(actRes.activities);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const totalLectures = lectures.length;
  const transcribedLectures = lectures.filter(
    (l) => l.transcriptionStatus === 'completed' && !l.isSample
  ).length;
  const captionReadyCount = lectures.filter(
    (l) => l.transcriptionStatus === 'completed'
  ).length;
  const recentLectures = lectures.slice(0, 5);
  const activeModeCount = countActiveModes(modes);
  const activeModeLabels = getActiveModeLabels(modes);

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            {user ? `Welcome back, ${user.name}` : 'SignBridge Classroom Dashboard'}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="sb-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto min-h-11"
        >
          <Upload className="w-4 h-4" aria-hidden />
          Upload Lecture
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-red-500/25 bg-red-500/10 text-sm text-red-300 flex items-center gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Metrics Row */}
      <section aria-label="Classroom lecture summary metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sb-surface border sb-border rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium sb-text-muted">Total Lectures</div>
          <div className="font-display font-bold text-3xl font-mono-tabular">
            {loading ? '—' : totalLectures}
          </div>
        </div>

        <div className="sb-surface border sb-border rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium sb-text-muted">Whisper Transcribed</div>
          <div className="font-display font-bold text-3xl font-mono-tabular">
            {loading ? '—' : transcribedLectures}
          </div>
        </div>

        <div className="sb-surface border sb-border rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium sb-text-muted">Active Accessibility Modes</div>
          <div className="font-display font-bold text-3xl font-mono-tabular">{activeModeCount}</div>
        </div>

        <div className="sb-surface border sb-border rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium sb-text-muted">Audio Narration Rate</div>
          <div className="font-display font-bold text-3xl font-mono-tabular">
            {settings.speechRate.toFixed(1)}x
          </div>
        </div>
      </section>

      {/* Main 2-Column Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Lectures */}
        <section
          aria-label="Recent lectures"
          className="lg:col-span-8 sb-surface border sb-border rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b sb-border flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-base">Recent Lectures</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-xs font-semibold text-[#9DB5FF] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              View All
              <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </button>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 rounded-lg bg-white/[0.06] animate-pulse" />
              ))}
            </div>
          ) : recentLectures.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <BookOpen className="w-8 h-8 mx-auto sb-text-muted" aria-hidden />
              <p className="text-sm font-medium">No lectures uploaded yet</p>
              <p className="text-xs sb-text-muted">
                Upload an MP4 lecture recording to extract audio and generate synchronized captions.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="sb-btn-primary px-4 py-2 rounded-lg text-sm font-semibold"
              >
                Upload First Lecture
              </button>
            </div>
          ) : (
            <div className="divide-y sb-border">
              {recentLectures.map((lecture) => {
                const statusInfo = renderStatusText(lecture);
                return (
                  <div
                    key={lecture.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-medium text-sm truncate">{lecture.title}</div>
                      <div className="flex flex-wrap items-center gap-2 text-xs sb-text-muted">
                        <span>{lecture.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {formatTimestamp(lecture.durationSeconds)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${statusInfo.colorClass}`}>
                          {statusInfo.label}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('lecture', lecture.id)}
                      className="px-3.5 py-2 rounded-lg border sb-border text-xs font-semibold hover:bg-[#648BFF]/15 hover:border-[#648BFF]/40 hover:text-[#9DB5FF] inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto min-h-9"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden />
                      Open Workspace
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Accessibility Settings + Getting Started */}
        <div className="lg:col-span-4 space-y-6">
          <section
            aria-label="Quick accessibility settings"
            className="sb-surface border sb-border rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-base">Quick Accessibility Modes</h2>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-xs font-semibold text-[#9DB5FF] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Sliders className="w-3.5 h-3.5" aria-hidden />
                All Settings
              </button>
            </div>

            <div className="space-y-2">
              {(
                [
                  { key: 'standard', label: 'Standard Captions & Transcript' },
                  { key: 'isl', label: 'Indian Sign Language (ISL) Panel' },
                  { key: 'blind', label: 'Blind & Low-Vision Narration' },
                  { key: 'aac', label: 'AAC Communication Board' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg border sb-border cursor-pointer hover:bg-white/[0.04]"
                >
                  <span className="text-xs font-medium">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={modes[item.key]}
                    onChange={() => toggleMode(item.key)}
                    className="w-4 h-4 accent-blue-700 rounded"
                  />
                </label>
              ))}
            </div>

            <div className="pt-3 border-t sb-border flex items-center justify-between gap-2">
              <span className="text-xs font-medium">High Contrast Mode</span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.highContrast}
                onClick={() => {
                  const next = !settings.highContrast;
                  updateSettings({ highContrast: next });
                  announce(`High contrast mode ${next ? 'enabled' : 'disabled'}.`);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                  settings.highContrast
                    ? 'bg-amber-400 text-black border-white'
                    : 'sb-border hover:bg-white/[0.06]'
                }`}
              >
                {settings.highContrast ? 'On' : 'Off'}
              </button>
            </div>
          </section>

          {/* Getting Started Section */}
          <section
            aria-label="Getting started guide"
            className="sb-surface border sb-border rounded-xl p-5 space-y-3"
          >
            <h2 className="font-display font-semibold text-base">Getting Started</h2>
            <ol className="space-y-2.5 text-xs sb-text-secondary">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#648BFF] shrink-0 mt-0.5" aria-hidden />
                <span>
                  Open a <strong>Sample Lecture</strong> to test synchronized captions, ISL
                  avatar, narration, and AAC together.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#648BFF] shrink-0 mt-0.5" aria-hidden />
                <span>
                  Go to <strong>Upload Lecture</strong> to upload an MP4 video and run FFmpeg
                  16 kHz audio extraction + faster-whisper transcription.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#648BFF] shrink-0 mt-0.5" aria-hidden />
                <span>
                  Customize text scaling, reduced motion, and speech rate in{' '}
                  <strong>Accessibility Settings</strong>.
                </span>
              </li>
            </ol>
          </section>
        </div>
      </div>

      {/* Recent Activity Section */}
      <section aria-label="Recent activity" className="sb-surface border sb-border rounded-xl p-5 space-y-3">
        <h2 className="font-display font-semibold text-base">Recent Classroom Activity</h2>
        {activities.length === 0 ? (
          <p className="text-xs sb-text-muted">
            No activity recorded yet. Upload a lecture or run transcription to see live activity
            logs here.
          </p>
        ) : (
          <div className="divide-y sb-border">
            {activities.slice(0, 6).map((act) => (
              <div
                key={act.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold">{act.action}</span>
                </div>
                <span className="font-mono-tabular sb-text-muted inline-flex items-center gap-1 shrink-0">
                  <Clock className="w-3 h-3" aria-hidden />
                  {new Date(act.createdAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
