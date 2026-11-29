import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Play,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import type { AppRoute } from '../components/Layout';
import type { Lecture } from '../types';
import { formatFileSize, formatTimestamp } from '../utils/transcriptUtils';

interface LibraryPageProps {
  onNavigate: (route: AppRoute, lectureId?: string) => void;
}

type FilterStatus = 'all' | 'captioned' | 'not_started' | 'failed';

export function LibraryPage({ onNavigate }: LibraryPageProps) {
  const { announce } = useApp();
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [deleteTarget, setDeleteTarget] = useState<Lecture | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchLectures = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listLectures();
      setLectures(res.lectures);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lecture library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLectures();
  }, [fetchLectures]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lectures.filter((lec) => {
      if (filter === 'captioned' && lec.transcriptionStatus !== 'completed') return false;
      if (filter === 'not_started' && lec.transcriptionStatus !== 'not_started') return false;
      if (filter === 'failed' && lec.transcriptionStatus !== 'failed') return false;

      if (!q) return true;
      return (
        lec.title.toLowerCase().includes(q) ||
        lec.subject.toLowerCase().includes(q) ||
        lec.instructor.toLowerCase().includes(q)
      );
    });
  }, [filter, lectures, query]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteLecture(deleteTarget.id);
      setLectures((prev) => prev.filter((l) => l.id !== deleteTarget.id));
      announce(`Deleted lecture ${deleteTarget.title} and associated media.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete lecture.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            Lecture Library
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

      {/* Search + Segmented Status Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 sb-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden
          />
          <input
            type="search"
            aria-label="Search lectures by title, subject, or instructor"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, subject, or instructor..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
          />
        </div>

        <div
          role="group"
          aria-label="Filter lectures by transcription status"
          className="flex items-center gap-1 p-1 rounded-lg sb-surface-muted border sb-border overflow-x-auto"
        >
          {(
            [
              { id: 'all', label: 'All Lectures' },
              { id: 'captioned', label: 'Captioned' },
              { id: 'not_started', label: 'Not Started' },
              { id: 'failed', label: 'Failed' },
            ] as Array<{ id: FilterStatus; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap min-h-9 ${
                filter === tab.id
                  ? 'sb-surface shadow-sm text-[#F5F5F7]'
                  : 'sb-text-secondary hover:text-[#F5F5F7]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-500/10 border border-red-500/25 text-sm text-red-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      {/* Lecture Table / List */}
      <div className="sb-surface border sb-border rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 rounded-lg bg-white/[0.06] animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <BookOpen className="w-8 h-8 mx-auto sb-text-muted" aria-hidden />
            <p className="text-sm font-semibold">No matching lectures found</p>
            <p className="text-xs sb-text-muted">
              {query || filter !== 'all'
                ? 'Try clearing your search query or status filter.'
                : 'Upload an MP4 lecture video to get started.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b sb-border text-xs font-semibold sb-text-muted">
                  <th className="py-3.5 px-5">Lecture</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Uploaded</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Duration</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Transcription Status</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y sb-border text-sm">
                {filtered.map((lec) => {
                  const statusLabel =
                    lec.captionSource === 'sample'
                      ? 'Sample captions (demo)'
                      : lec.transcriptionStatus === 'completed'
                        ? 'Completed (Whisper)'
                        : lec.transcriptionStatus === 'processing'
                          ? 'Processing'
                          : lec.transcriptionStatus === 'queued'
                            ? 'Queued'
                            : lec.transcriptionStatus === 'failed'
                              ? 'Failed'
                              : 'Not started';

                  const statusColor =
                    lec.captionSource === 'sample'
                      ? 'text-amber-700'
                      : lec.transcriptionStatus === 'completed'
                        ? 'text-emerald-700'
                        : lec.transcriptionStatus === 'failed'
                          ? 'text-red-700'
                          : lec.transcriptionStatus === 'processing' ||
                              lec.transcriptionStatus === 'queued'
                            ? 'text-[#9DB5FF]'
                            : 'sb-text-muted';

                  return (
                    <tr key={lec.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-4 px-5 max-w-md">
                        <div className="font-semibold text-sm">{lec.title}</div>
                        <div className="text-xs sb-text-muted mt-0.5">
                          {lec.subject} · {lec.instructor} · {formatFileSize(lec.fileSizeBytes)}
                        </div>
                      </td>
                      <td className="py-4 px-4 text-xs sb-text-secondary font-mono-tabular whitespace-nowrap">
                        {new Date(lec.createdAt).toLocaleDateString([], {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                      <td className="py-4 px-4 text-right text-xs font-mono-tabular whitespace-nowrap">
                        {formatTimestamp(lec.durationSeconds)}
                      </td>
                      <td className="py-4 px-4 text-xs font-semibold whitespace-nowrap">
                        <span className={statusColor}>{statusLabel}</span>
                      </td>
                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onNavigate('lecture', lec.id)}
                            className="px-3 py-1.5 rounded-lg border sb-border text-xs font-semibold hover:bg-[#648BFF]/15 hover:border-[#648BFF]/40 hover:text-[#9DB5FF] inline-flex items-center gap-1.5 min-h-9"
                          >
                            <Play className="w-3.5 h-3.5" aria-hidden />
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(lec)}
                            aria-label={`Delete lecture ${lec.title}`}
                            className="p-2 rounded-lg border sb-border text-red-300 hover:bg-red-500/15 hover:border-red-500/40 min-h-9 min-w-9 inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Accessible Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <div className="sb-surface border sb-border rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <h2 id="delete-dialog-title" className="font-display font-bold text-lg">
              Delete Lecture Permanently?
            </h2>
            <p className="text-sm sb-text-secondary leading-relaxed">
              Deleting <strong>{deleteTarget.title}</strong> will permanently remove its stored MP4
              video file, any extracted 16 kHz audio file, and its saved transcript segments from
              SQLite.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border sb-border text-sm font-medium hover:bg-white/[0.06] min-h-10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold disabled:opacity-50 min-h-10"
              >
                {deleting ? 'Deleting...' : 'Delete Lecture'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
