import React, { useState } from 'react';
import { AlertCircle, BookOpen, Check, Copy, FileText, HelpCircle, Lightbulb, ListChecks } from 'lucide-react';
import { api } from '../api/client';
import type { CaptionSource, GeminiAssistResponse, GeminiAssistTask } from '../types';

interface GeminiAssistPanelProps {
  lectureId: string;
  hasTranscript: boolean;
  captionSource: CaptionSource;
  geminiConfigured: boolean;
}

const TASKS: Array<{
  task: GeminiAssistTask;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}> = [
  {
    task: 'summarize',
    label: 'Summarize Lecture',
    description: 'Concise 3–4 sentence accessible overview',
    icon: FileText,
  },
  {
    task: 'explain',
    label: 'Explain Concept Simply',
    description: 'Plain-language breakdown of a challenging topic',
    icon: Lightbulb,
  },
  {
    task: 'key_points',
    label: 'Key Learning Points',
    description: 'Structured bullet takeaways from the transcript',
    icon: ListChecks,
  },
  {
    task: 'revision_questions',
    label: 'Revision Questions',
    description: 'Practice questions with brief answer keys',
    icon: HelpCircle,
  },
  {
    task: 'lecture_notes',
    label: 'Short Lecture Notes',
    description: 'Clean study notes grounded in transcript text',
    icon: BookOpen,
  },
];

export function GeminiAssistPanel({
  lectureId,
  hasTranscript,
  captionSource,
  geminiConfigured,
}: GeminiAssistPanelProps) {
  const [conceptInput, setConceptInput] = useState('');
  const [loadingTask, setLoadingTask] = useState<GeminiAssistTask | null>(null);
  const [result, setResult] = useState<GeminiAssistResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const runTask = async (task: GeminiAssistTask) => {
    setError(null);
    setLoadingTask(task);
    try {
      const response = await api.requestAiAssist(lectureId, {
        task,
        concept: task === 'explain' ? conceptInput : undefined,
      });
      setResult(response);
    } catch (err) {
      setResult(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach Gemini educational assistance service.'
      );
    } finally {
      setLoadingTask(null);
    }
  };

  const handleCopy = async () => {
    if (!result?.content) return;
    try {
      await navigator.clipboard.writeText(result.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  return (
    <section
      aria-label="Gemini Educational Study Assistant"
      className="sb-surface border sb-border rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div>
        <h3 className="font-display font-semibold text-base">
          Gemini Study Assistant (Optional)
        </h3>
        <p className="text-xs sb-text-muted mt-0.5">
          Generates accessible summaries, plain-language explanations, notes, and revision
          questions strictly from this lecture&apos;s transcript. Never invents ISL signs.
        </p>
      </div>

      {!geminiConfigured && (
        <div
          className="p-3.5 rounded-lg border sb-border text-xs space-y-1"
          style={{ backgroundColor: 'var(--sb-warning-soft)' }}
        >
          <p className="font-semibold text-amber-900">
            Gemini API key is not configured on the server
          </p>
          <p className="text-amber-800">
            SignBridge works fully without Gemini. To enable optional AI study aids, configure{' '}
            <span className="font-mono-tabular">GEMINI_API_KEY</span> in your server environment
            (or Settings &gt; Secrets). SignBridge never fabricates AI output when the API is
            unavailable.
          </p>
        </div>
      )}

      {!hasTranscript && (
        <div className="p-3 rounded-lg sb-surface-muted border sb-border text-xs sb-text-secondary">
          Run speech transcription on this lecture first so Gemini has verified transcript text to
          summarize or explain.
        </div>
      )}

      {/* Optional concept field for Explain Concept */}
      <div className="space-y-1.5">
        <label htmlFor="gemini-concept-input" className="block text-xs font-medium">
          Optional concept to explain in simpler terms
        </label>
        <input
          id="gemini-concept-input"
          type="text"
          value={conceptInput}
          onChange={(e) => setConceptInput(e.target.value)}
          placeholder="e.g., chlorophyll, sorting steps, light energy..."
          maxLength={140}
          className="w-full px-3 py-2 rounded-lg border sb-border sb-surface text-sm min-h-10"
        />
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {TASKS.map((item) => {
          const Icon = item.icon;
          const isRunning = loadingTask === item.task;
          return (
            <button
              key={item.task}
              type="button"
              disabled={!hasTranscript || loadingTask !== null}
              onClick={() => void runTask(item.task)}
              className="text-left p-3 rounded-lg border sb-border hover:border-[#648BFF]/60 hover:bg-[#648BFF]/10 transition-colors disabled:opacity-45 space-y-1"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Icon className="w-3.5 h-3.5 text-[#648BFF] shrink-0" aria-hidden />
                <span className="leading-snug">{isRunning ? 'Generating...' : item.label}</span>
              </div>
              <p className="text-[11px] sb-text-muted leading-snug">{item.description}</p>
            </button>
          );
        })}
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-red-200 text-sm flex items-start gap-2.5"
          style={{ backgroundColor: 'var(--sb-danger-soft)' }}
        >
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden />
          <div className="text-red-800 text-xs leading-relaxed">{error}</div>
        </div>
      )}

      {/* Real Generated Result */}
      {result && (
        <div className="p-4 rounded-lg sb-surface-muted border sb-border space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sb-text-muted border-b sb-border pb-2">
            <span>
              Generated by <strong className="font-mono-tabular">{result.model}</strong> · Source:{' '}
              {captionSource === 'sample' ? 'Sample demonstration captions' : 'Whisper transcript'}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 font-medium text-[#9DB5FF] hover:underline"
            >
              {copied ? <Check className="w-3.5 h-3.5" aria-hidden /> : <Copy className="w-3.5 h-3.5" aria-hidden />}
              {copied ? 'Copied' : 'Copy Notes'}
            </button>
          </div>
          <div className="text-sm leading-relaxed whitespace-pre-wrap">{result.content}</div>
        </div>
      )}
    </section>
  );
}
