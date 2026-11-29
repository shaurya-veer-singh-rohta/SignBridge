import React from 'react';
import { RotateCcw, Volume2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CaptionSizeOption, TextSizeOption } from '../types';

const SHORTCUTS = [
  { key: 'Space / K', action: 'Play or pause lecture video' },
  { key: 'J / Left Arrow', action: 'Rewind video by 5 seconds' },
  { key: 'L / Right Arrow', action: 'Forward video by 5 seconds' },
  { key: 'M', action: 'Mute or unmute lecture audio' },
  { key: 'F', action: 'Toggle fullscreen video player' },
  { key: 'Tab', action: 'Move focus across all controls with visible focus rings' },
];

export function SettingsPage() {
  const { settings, updateSettings, resetSettings, speakText, announce } = useApp();

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            Accessibility Settings
          </h1>
        </div>

        <button
          type="button"
          onClick={resetSettings}
          className="px-4 py-2 rounded-lg border sb-border text-xs font-semibold hover:bg-white/[0.06] inline-flex items-center gap-1.5 self-start sm:self-auto min-h-10"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden />
          Reset to Defaults
        </button>
      </div>

      {/* Visual & Display Preferences */}
      <section className="sb-surface border sb-border rounded-xl p-6 space-y-5">
        <h2 className="font-display font-semibold text-base">Display &amp; Typography</h2>

        <div className="space-y-2">
          <div className="text-sm font-medium">Interface Text Size</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: 'standard', label: 'Standard (16px)' },
                { value: 'large', label: 'Large (18px)' },
                { value: 'xlarge', label: 'Extra Large (20px)' },
              ] as Array<{ value: TextSizeOption; label: string }>
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={settings.textSize === opt.value}
                onClick={() => {
                  updateSettings({ textSize: opt.value });
                  announce(`Text size set to ${opt.label}.`);
                }}
                className={`px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors min-h-11 ${
                  settings.textSize === opt.value
                    ? 'bg-[#648BFF] text-white border-[#648BFF]'
                    : 'sb-surface sb-border sb-text-secondary hover:bg-white/[0.06]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t sb-border">
          <div>
            <div className="text-sm font-medium">High Contrast Mode</div>
            <p className="text-xs sb-text-muted">
              Switches to pure black background, white borders, and vivid yellow focus accents for
              low-vision legibility.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.highContrast}
            onClick={() => {
              const next = !settings.highContrast;
              updateSettings({ highContrast: next });
              announce(`High contrast mode ${next ? 'enabled' : 'disabled'}.`);
            }}
            className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
              settings.highContrast ? 'bg-[#648BFF]' : 'bg-white/20'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                settings.highContrast ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t sb-border">
          <div>
            <div className="text-sm font-medium">Reduced Motion</div>
            <p className="text-xs sb-text-muted">
              Pauses idle 3D avatar movement and UI transitions. Also respects OS
              prefers-reduced-motion.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.reducedMotion}
            onClick={() => {
              const next = !settings.reducedMotion;
              updateSettings({ reducedMotion: next });
              announce(`Reduced motion ${next ? 'enabled' : 'disabled'}.`);
            }}
            className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
              settings.reducedMotion ? 'bg-[#648BFF]' : 'bg-white/20'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                settings.reducedMotion ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Captions & Audio Narration Preferences */}
      <section className="sb-surface border sb-border rounded-xl p-6 space-y-5">
        <h2 className="font-display font-semibold text-base">Captions &amp; Audio Narration</h2>

        <div className="space-y-2">
          <div className="text-sm font-medium">Caption Text Size</div>
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                { value: 'sm', label: 'Small' },
                { value: 'md', label: 'Medium' },
                { value: 'lg', label: 'Large' },
                { value: 'xl', label: 'Extra Large' },
              ] as Array<{ value: CaptionSizeOption; label: string }>
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={settings.captionSize === opt.value}
                onClick={() => updateSettings({ captionSize: opt.value })}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold min-h-10 ${
                  settings.captionSize === opt.value
                    ? 'bg-[#648BFF] text-white border-[#648BFF]'
                    : 'sb-surface sb-border sb-text-secondary hover:bg-white/[0.06]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t sb-border">
          <div>
            <div className="text-sm font-medium">High-Contrast Caption Strip</div>
            <p className="text-xs sb-text-muted">
              Display synchronized captions in high-contrast yellow text on solid black background.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.highContrastCaptions}
            onClick={() =>
              updateSettings({ highContrastCaptions: !settings.highContrastCaptions })
            }
            className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
              settings.highContrastCaptions ? 'bg-[#648BFF]' : 'bg-white/20'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                settings.highContrastCaptions ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="space-y-2 pt-3 border-t sb-border">
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="settings-speech-rate" className="font-medium">
              Text-to-Speech Narration Rate
            </label>
            <span className="font-mono-tabular font-semibold">{settings.speechRate.toFixed(1)}x</span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              id="settings-speech-rate"
              type="range"
              min={0.6}
              max={2.0}
              step={0.1}
              value={settings.speechRate}
              onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })}
              className="flex-1 accent-blue-700"
            />
            <button
              type="button"
              onClick={() =>
                speakText(
                  'SignBridge speech rate preview. One classroom, every voice, every learner.',
                  'narration',
                  { isAutoTriggered: false }
                )
              }
              className="px-3.5 py-2 rounded-lg border sb-border text-xs font-semibold hover:bg-white/[0.06] inline-flex items-center gap-1.5 whitespace-nowrap min-h-10"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden />
              Test Voice
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t sb-border">
          <div>
            <div className="text-sm font-medium">Auto-Narrate Captions in Blind Mode</div>
            <p className="text-xs sb-text-muted">
              Automatically read each new synchronized caption aloud while playing a lecture in
              Blind / Low-Vision mode.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoNarration}
            onClick={() => updateSettings({ autoNarration: !settings.autoNarration })}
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
      </section>

      {/* Keyboard Shortcuts */}
      <section className="sb-surface border sb-border rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-semibold text-base">Keyboard Shortcuts</h2>
            <p className="text-xs sb-text-muted">
              Navigate lecture playback without a mouse inside the workspace.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.keyboardShortcutsEnabled}
            onClick={() =>
              updateSettings({ keyboardShortcutsEnabled: !settings.keyboardShortcutsEnabled })
            }
            className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
              settings.keyboardShortcutsEnabled ? 'bg-[#648BFF]' : 'bg-white/20'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white transition-transform ${
                settings.keyboardShortcutsEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <dl className="divide-y sb-border text-xs">
          {SHORTCUTS.map((item) => (
            <div key={item.key} className="py-2.5 flex items-center justify-between gap-4">
              <dt className="font-mono-tabular font-semibold px-2 py-1 rounded sb-surface-muted border sb-border">
                {item.key}
              </dt>
              <dd className="sb-text-secondary text-right">{item.action}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
