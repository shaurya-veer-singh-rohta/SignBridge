import React, { useState } from 'react';
import { MessageSquare, Square, Trash2, Volume2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

const PRESET_PHRASES = [
  'I have a question.',
  'Please repeat that.',
  'I understand.',
  'I need help.',
  'Yes.',
  'No.',
  'Please slow down.',
  'Thank you.',
];

export function AacPanel() {
  const { speech, speakText, stopSpeech, announce } = useApp();
  const [customMessage, setCustomMessage] = useState('');
  const [recentMessages, setRecentMessages] = useState<string[]>([]);

  const handleSpeakPhrase = (phrase: string) => {
    const clean = phrase.trim();
    if (!clean) return;
    const ok = speakText(clean, 'aac', { isAutoTriggered: false });
    if (ok) {
      setRecentMessages((prev) => [clean, ...prev.filter((p) => p !== clean)].slice(0, 4));
      announce(`AAC spoke: ${clean}`);
    }
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customMessage.trim()) return;
    handleSpeakPhrase(customMessage);
  };

  return (
    <section
      aria-label="AAC Communication Panel"
      className="sb-surface border sb-border rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-base flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#648BFF]" aria-hidden />
            AAC Communication Board
          </h3>
          <p className="text-xs sb-text-muted mt-0.5">
            Select a classroom phrase or type a custom message to speak aloud using browser
            text-to-speech.
          </p>
        </div>
        <button
          type="button"
          onClick={() => stopSpeech('aac')}
          disabled={!speech.speaking || speech.activeChannel !== 'aac'}
          className="px-3 py-2 rounded-lg border sb-border text-xs font-semibold flex items-center gap-1.5 hover:bg-white/[0.06] disabled:opacity-45 whitespace-nowrap shrink-0 min-h-10"
        >
          <Square className="w-3.5 h-3.5" aria-hidden />
          Stop Speech
        </button>
      </div>

      {/* Preset Phrase Grid — Large, keyboard-accessible buttons */}
      <div
        role="group"
        aria-label="Quick classroom AAC phrases"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
      >
        {PRESET_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => handleSpeakPhrase(phrase)}
            className="text-left px-4 py-3.5 rounded-lg border sb-border sb-surface hover:border-[#648BFF]/60 hover:bg-[#648BFF]/10 transition-colors font-medium text-sm flex items-center justify-between gap-2 min-h-13"
          >
            <span>{phrase}</span>
            <Volume2 className="w-4 h-4 text-[#648BFF] shrink-0" aria-hidden />
          </button>
        ))}
      </div>

      {/* Custom Message Composer */}
      <form onSubmit={handleCustomSubmit} className="space-y-2.5 pt-2 border-t sb-border">
        <label htmlFor="aac-custom-input" className="block text-sm font-medium">
          Custom Classroom Message
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="aac-custom-input"
            type="text"
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            placeholder="Type a question or response to speak aloud..."
            maxLength={300}
            className="flex-1 px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={!customMessage.trim()}
              className="sb-btn-primary px-4 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-45 whitespace-nowrap min-h-11"
            >
              <Volume2 className="w-4 h-4" aria-hidden />
              Speak Message
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomMessage('');
                announce('Cleared custom AAC message.');
              }}
              disabled={!customMessage}
              aria-label="Clear custom message"
              className="px-3.5 py-2.5 rounded-lg border sb-border text-sm font-medium hover:bg-slate-100 disabled:opacity-45 flex items-center gap-1.5 whitespace-nowrap min-h-11"
            >
              <Trash2 className="w-4 h-4" aria-hidden />
              Clear
            </button>
          </div>
        </div>
      </form>

      {/* Speech Feedback & Recent Utterances */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sb-text-muted pt-1">
        <span>
          {speech.activeChannel === 'aac' && speech.speaking
            ? speech.statusNotice
            : speech.supported
              ? 'Ready to speak via browser SpeechSynthesis.'
              : 'Browser SpeechSynthesis is not supported in this browser.'}
        </span>
        {recentMessages.length > 0 && (
          <span>Last spoken: &ldquo;{recentMessages[0]}&rdquo;</span>
        )}
      </div>
    </section>
  );
}
