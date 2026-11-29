import React from 'react';
import { Contrast, Pause, Play, Square, Volume2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { TranscriptSegment } from '../types';

interface BlindNarrationPanelProps {
  activeCaptionText: string;
  segments: TranscriptSegment[];
}

export function BlindNarrationPanel({
  activeCaptionText,
  segments,
}: BlindNarrationPanelProps) {
  const {
    settings,
    updateSettings,
    speech,
    speakText,
    pauseSpeech,
    resumeSpeech,
    stopSpeech,
    announce,
  } = useApp();

  const isNarrating = speech.speaking && speech.activeChannel === 'narration';

  const handleReadCurrentCaption = () => {
    if (!activeCaptionText.trim()) {
      announce('No active caption at the current playback time.');
      return;
    }
    speakText(activeCaptionText, 'narration', { isAutoTriggered: false });
  };

  const handleReadFullTranscript = () => {
    if (!segments.length) {
      announce('No transcript segments are available to read aloud.');
      return;
    }
    const combined = segments.map((s) => s.text).join(' ');
    speakText(combined, 'narration', { isAutoTriggered: false });
  };

  return (
    <section
      aria-label="Blind and Low-Vision Audio Narration Controls"
      className="sb-surface border sb-border rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-base flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-[#648BFF]" aria-hidden />
            Blind &amp; Low-Vision Narration
          </h3>
          <p className="text-xs sb-text-muted mt-0.5">
            Read synchronized captions or full lecture transcripts aloud without interrupting AAC
            communication.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !settings.highContrast;
            updateSettings({ highContrast: next });
            announce(`High contrast mode ${next ? 'enabled' : 'disabled'}.`);
          }}
          aria-pressed={settings.highContrast}
          className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap min-h-10 ${
            settings.highContrast
              ? 'bg-amber-400 text-black border-white'
              : 'sb-border hover:bg-white/[0.06]'
          }`}
        >
          <Contrast className="w-4 h-4" aria-hidden />
          {settings.highContrast ? 'High Contrast: On' : 'High Contrast: Off'}
        </button>
      </div>

      {/* Primary Narration Actions */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleReadCurrentCaption}
          disabled={!activeCaptionText.trim()}
          className="sb-btn-primary px-4 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-45 whitespace-nowrap min-h-11"
        >
          Read Current Caption
        </button>

        <button
          type="button"
          onClick={handleReadFullTranscript}
          disabled={!segments.length}
          className="px-4 py-2.5 rounded-lg border sb-border text-sm font-semibold hover:bg-white/[0.06] disabled:opacity-45 whitespace-nowrap min-h-11"
        >
          Read Full Transcript
        </button>

        {isNarrating && !speech.paused && (
          <button
            type="button"
            onClick={pauseSpeech}
            className="px-3.5 py-2.5 rounded-lg border sb-border text-sm font-medium hover:bg-white/[0.06] flex items-center gap-1.5 min-h-11"
          >
            <Pause className="w-4 h-4" aria-hidden />
            Pause
          </button>
        )}

        {isNarrating && speech.paused && (
          <button
            type="button"
            onClick={resumeSpeech}
            className="px-3.5 py-2.5 rounded-lg border sb-border text-sm font-medium hover:bg-white/[0.06] flex items-center gap-1.5 min-h-11"
          >
            <Play className="w-4 h-4" aria-hidden />
            Resume
          </button>
        )}

        <button
          type="button"
          onClick={() => stopSpeech('narration')}
          disabled={!isNarrating}
          className="px-3.5 py-2.5 rounded-lg border sb-border text-sm font-medium hover:bg-white/[0.06] disabled:opacity-45 flex items-center gap-1.5 min-h-11"
        >
          <Square className="w-4 h-4" aria-hidden />
          Stop Narration
        </button>
      </div>

      {/* Speech Rate + Auto-Narrate Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t sb-border">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="narration-speech-rate" className="font-medium">
              Narration Speech Rate
            </label>
            <span className="font-mono-tabular font-semibold">{settings.speechRate.toFixed(1)}x</span>
          </div>
          <input
            id="narration-speech-rate"
            type="range"
            min={0.6}
            max={2.0}
            step={0.1}
            value={settings.speechRate}
            onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })}
            className="w-full accent-blue-700"
          />
        </div>

        <div className="flex items-center justify-between gap-3 p-3 rounded-lg sb-surface-muted border sb-border">
          <div>
            <div className="text-xs font-semibold">Auto-Narrate Captions</div>
            <div className="text-xs sb-text-muted">
              Speak each synchronized caption during playback
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoNarration}
            onClick={() => {
              const next = !settings.autoNarration;
              updateSettings({ autoNarration: next });
              announce(`Automatic caption narration ${next ? 'enabled' : 'disabled'}.`);
            }}
            className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
              settings.autoNarration ? 'bg-[#648BFF]' : 'bg-white/20'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                settings.autoNarration ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {speech.statusNotice && (
        <p className="text-xs sb-text-muted" role="status" aria-live="polite">
          {speech.statusNotice}
        </p>
      )}
    </section>
  );
}
