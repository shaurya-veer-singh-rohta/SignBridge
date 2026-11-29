import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Camera,
  Captions,
  CheckCircle2,
  Hand,
  Layers,
  Menu,
  MessageSquare,
  Play,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { AppRoute } from '../components/Layout';
import { useApp } from '../context/AppContext';

interface LandingPageProps {
  onNavigate: (route: AppRoute, param?: string) => void;
}

type PreviewMode = 'standard' | 'isl' | 'blind' | 'aac';

const PREVIEW_MODE_DATA: Record<
  PreviewMode,
  {
    label: string;
    badge: string;
    headline: string;
    description: string;
    captionLine: string;
    highlightTokens: string[];
    statusItems: Array<{ label: string; value: string }>;
  }
> = {
  standard: {
    label: 'Standard Captions',
    badge: 'faster-whisper Sync',
    headline: 'Synchronized multi-line lecture captions',
    description:
      'Time-aligned classroom transcripts highlight every spoken phrase in real time with click-to-seek navigation.',
    captionLine:
      'Chlorophyll molecules absorb light energy inside the thylakoid membrane to initiate ATP synthesis.',
    highlightTokens: ['00:42', 'EN-IN', '99.2% sync'],
    statusItems: [
      { label: 'Transcript Engine', value: 'Local faster-whisper' },
      { label: 'Audio Pipeline', value: 'FFmpeg 16 kHz Mono' },
      { label: 'Line Sync', value: 'Active @ 00:42.4' },
    ],
  },
  isl: {
    label: 'ISL Avatar',
    badge: 'Indian Sign Language',
    headline: 'Word-by-word & letter-by-letter ISL presentation',
    description: '',
    captionLine: 'Currently signing: C • H • L • O • R • O • P • H • Y • L • L',
    highlightTokens: ['Indian ISL', 'dataset_ISL', '35 Classes'],
    statusItems: [
      { label: 'Active Word', value: 'CHLOROPHYLL' },
      { label: 'Gesture Model', value: '99.67% Test Acc' },
      { label: 'Live Camera', value: 'Hand-only MediaPipe' },
    ],
  },
  blind: {
    label: 'Blind Narration',
    badge: 'Audio-First Mode',
    headline: 'Spoken lecture narration & keyboard navigation',
    description:
      'Delivers clear Web Speech synthesis narration, high-contrast surfaces, scalable typography, and full keyboard control.',
    captionLine:
      'Audio cue: Section 2 begins — explaining how light reactions split water molecules into oxygen.',
    highlightTokens: ['1.0x Rate', 'ARIA Live', 'High Contrast'],
    statusItems: [
      { label: 'Speech Synthesis', value: 'Active Channel' },
      { label: 'Focus Rings', value: 'WCAG AA+ Ready' },
      { label: 'Typography', value: 'Scalable up to 20px' },
    ],
  },
  aac: {
    label: 'AAC Communication',
    badge: 'Expressive Voice',
    headline: 'One-tap classroom responses & spoken phrases',
    description:
      'Empowers non-verbal learners to ask questions, request clarification, and participate aloud in classroom discussions.',
    captionLine: 'Selected phrase: "Could you please repeat the last step slowly?"',
    highlightTokens: ['Quick Phrases', 'Custom Input', 'Voice Output'],
    statusItems: [
      { label: 'Quick Board', value: 'Classroom Presets' },
      { label: 'Voice Output', value: 'Instant Speech' },
      { label: 'Custom Reply', value: 'Ready for Input' },
    ],
  },
};

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { user, settings } = useApp();
  const [activeMode, setActiveMode] = useState<PreviewMode>('isl');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const preview = PREVIEW_MODE_DATA[activeMode];
  const motionInitial = settings.reducedMotion ? false : { opacity: 0, y: 18 };
  const motionAnimate = { opacity: 1, y: 0 };

  return (
    <div className="min-h-screen bg-[#08090C] text-[#F5F5F7] overflow-x-hidden">
      {/* Floating Editorial Topbar (melon.studio-inspired lightweight chrome) */}
      <header className="sticky top-0 z-50 bg-[#08090C]/75 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="flex items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#648BFF] rounded-lg"
            aria-label="SignBridge Home"
          >
            <img
              src={`${import.meta.env.BASE_URL}signbridge-logo.jpg`}
              alt="SignBridge"
              className="h-8 sm:h-9 w-auto object-contain rounded-md"
            />
          </button>

          <nav aria-label="Homepage navigation" className="hidden md:flex items-center gap-7 text-sm">
            <a
              href="#features"
              className="text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
            >
              features
            </a>
            <a
              href="#how-it-works"
              className="text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
            >
              workflow
            </a>
            <a
              href="#impact"
              className="text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
            >
              impact
            </a>
            <button
              type="button"
              onClick={() => onNavigate('gesture')}
              className="text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
            >
              live isl camera
            </button>
            <button
              type="button"
              onClick={() => onNavigate('text-to-sign')}
              className="text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
            >
              text to sign
            </button>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="px-4 py-2 rounded-xl text-sm font-medium sb-btn-primary inline-flex items-center gap-2"
              >
                Open Dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('auth')}
                  className="px-3.5 py-2 rounded-xl text-sm font-medium text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.04] transition-colors"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="px-4 py-2 rounded-xl text-sm font-medium sb-btn-primary inline-flex items-center gap-2"
                >
                  Get Started
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.06]"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/10 bg-[#101116] px-4 py-4 space-y-3">
            <div className="flex flex-col space-y-2 text-sm">
              <a
                href="#features"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 text-[#A1A1AA] hover:text-[#F5F5F7]"
              >
                Features
              </a>
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 text-[#A1A1AA] hover:text-[#F5F5F7]"
              >
                How It Works
              </a>
              <a
                href="#impact"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 text-[#A1A1AA] hover:text-[#F5F5F7]"
              >
                Impact
              </a>
              <button
                type="button"
                onClick={() => onNavigate('gesture')}
                className="py-1.5 text-left text-[#A1A1AA] hover:text-[#F5F5F7]"
              >
                Live ISL Camera
              </button>
              <button
                type="button"
                onClick={() => onNavigate('text-to-sign')}
                className="py-1.5 text-left text-[#A1A1AA] hover:text-[#F5F5F7]"
              >
                Text to Hand Sign
              </button>
            </div>
            <div className="pt-3 border-t border-white/10 flex gap-2">
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="flex-1 py-2 rounded-xl text-sm font-medium sb-btn-secondary"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="flex-1 py-2 rounded-xl text-sm font-medium sb-btn-primary"
              >
                Get Started
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section — Fluid Shader-Inspired Gradient + Editorial Bottom Telemetry */}
      <section className="relative pt-16 pb-16 lg:pt-24 lg:pb-24 overflow-hidden">
        {/* Atmospheric fluid gradient */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_85%_60%_at_25%_10%,rgba(100,139,255,0.24),transparent_58%),radial-gradient(ellipse_75%_55%_at_80%_20%,rgba(152,117,255,0.22),transparent_60%),linear-gradient(180deg,rgba(8,9,12,0)_60%,#08090C_100%)]"
        />
        {/* Subtle tactile grain overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.035] mix-blend-overlay"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.8) 1px, transparent 0)',
            backgroundSize: '3px 3px',
          }}
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
          <motion.div
            initial={motionInitial}
            animate={motionAnimate}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-10"
          >
            {/* Top live telemetry bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
              <div className="inline-flex items-center gap-2.5 text-xs font-mono-tabular text-[#A1A1AA]">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#648BFF] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#648BFF]" />
                </span>
                <span className="text-[#F5F5F7]">LIVE ACCESSIBILITY ENGINE</span>
              </div>
              <div className="text-xs font-mono-tabular text-[#A1A1AA]">
                WHISPER + MEDIAPIPE + WEB SPEECH
              </div>
            </div>

            {/* Monumental Editorial Headline */}
            <h1 className="font-display text-4xl sm:text-6xl lg:text-[76px] font-semibold tracking-tight leading-[1.01] text-[#F5F5F7] max-w-5xl">
              One Classroom.
              <br />
              Every Voice.{' '}
              <span className="sb-gradient-text">Every Learner.</span>
            </h1>

            {/* Bottom CTA Bar */}
            <div className="pt-2">
              <div className="flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard')}
                    className="px-6 py-3 rounded-xl text-sm sm:text-base font-medium sb-btn-primary inline-flex items-center gap-2"
                  >
                    Get Started
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('gesture')}
                    className="px-5 py-3 rounded-xl text-sm sm:text-base font-medium sb-btn-secondary inline-flex items-center gap-2"
                  >
                    <Camera className="w-4 h-4 text-[#648BFF]" />
                    Live ISL Camera
                  </button>

                  <a
                    href="#features"
                    className="px-5 py-3 rounded-xl text-sm sm:text-base font-medium sb-btn-secondary inline-flex items-center gap-2"
                  >
                    Explore Features
                  </a>

                  {!user && (
                    <button
                      type="button"
                      onClick={() => onNavigate('auth')}
                      className="px-4 py-3 rounded-xl text-sm sm:text-base font-medium text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
                    >
                      Sign In
                    </button>
                  )}
              </div>
            </div>
          </motion.div>

          {/* Product Studio Frame (Asymmetric Offset Showcase) */}
          <motion.div
            initial={settings.reducedMotion ? false : { opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="mt-16"
          >
            <div className="rounded-2xl bg-[#101116] border border-white/10 shadow-[0_28px_90px_rgba(0,0,0,0.75)] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#15171E]/80">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="ml-3 text-xs font-mono-tabular text-[#A1A1AA]">
                    signbridge.studio
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-md bg-[#648BFF]/15 text-[#9DB5FF] border border-[#648BFF]/25 text-xs font-mono-tabular">
                  SYNCED
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
                <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between bg-[#08090C]/70">
                  <div className="flex items-center justify-between gap-4 mb-6">
                    <div>
                      <p className="text-xs font-mono-tabular uppercase tracking-wider text-[#648BFF]">
                        Active Lecture Stream
                      </p>
                      <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F5F5F7] mt-1">
                        Cellular Biology: Photosynthesis &amp; Light Reactions
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('lecture', 'sample-biology-photosynthesis')}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium sb-btn-primary inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Launch Player
                    </button>
                  </div>

                  <div className="rounded-xl bg-[#15171E] border border-white/10 p-5 space-y-4">
                    <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                      <span className="inline-flex items-center gap-1.5 text-[#F5F5F7]">
                        <Captions className="w-3.5 h-3.5 text-[#648BFF]" />
                        Live Synchronized Caption
                      </span>
                      <span className="font-mono-tabular">00:42 / 06:18</span>
                    </div>
                    <p className="text-base sm:text-lg text-[#F5F5F7] leading-relaxed font-medium">
                      &ldquo;Inside the chloroplast, light energy excites electrons along the
                      thylakoid membrane to drive ATP synthesis.&rdquo;
                    </p>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#648BFF] to-[#9875FF]" />
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 p-6 sm:p-8 space-y-3 bg-[#101116]">
                  <p className="text-xs font-mono-tabular uppercase tracking-wider text-[#A1A1AA] mb-2">
                    Active Accessibility Channels
                  </p>

                  <button
                    type="button"
                    onClick={() => onNavigate('text-to-sign')}
                    className="w-full text-left p-4 rounded-xl bg-[#15171E] hover:bg-[#1C1F29] border border-white/10 transition-colors flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#F5F5F7] flex items-center gap-2">
                        <Hand className="w-4 h-4 text-[#648BFF]" />
                        Indian Sign Language Window
                      </p>
                      <p className="text-xs text-[#A1A1AA] mt-1">
                        Word-by-word &amp; letter-by-letter ISL hand signs + Text-to-Sign
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#A1A1AA] shrink-0 mt-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('gesture')}
                    className="w-full text-left p-4 rounded-xl bg-[#15171E] hover:bg-[#1C1F29] border border-white/10 transition-colors flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#F5F5F7] flex items-center gap-2">
                        <Camera className="w-4 h-4 text-[#9875FF]" />
                        Live ISL Hand Gesture Recognition
                      </p>
                      <p className="text-xs text-[#A1A1AA] mt-1">
                        35-class trained model (1–9, A–Z) with strict hand-only detection
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#A1A1AA] shrink-0 mt-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('lecture', 'sample-biology-photosynthesis')}
                    className="w-full text-left p-4 rounded-xl bg-[#15171E] hover:bg-[#1C1F29] border border-white/10 transition-colors flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#F5F5F7] flex items-center gap-2">
                        <Volume2 className="w-4 h-4 text-emerald-400" />
                        Blind Narration &amp; AAC Board
                      </p>
                      <p className="text-xs text-[#A1A1AA] mt-1">
                        Spoken audio cues and one-tap classroom communication phrases
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#A1A1AA] shrink-0 mt-0.5" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Interactive Workspace Preview */}
      <section className="py-20 lg:py-28 border-t border-white/10 bg-[#101116]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <p className="text-xs font-mono-tabular uppercase tracking-widest text-[#648BFF]">
                Interactive Workspace Preview
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F5F7] mt-2">
                One lecture stream, four synchronized accessibility modes.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('lecture', 'sample-biology-photosynthesis')}
              className="px-4 py-2.5 rounded-xl text-sm font-medium sb-btn-secondary inline-flex items-center gap-2 self-start lg:self-auto"
            >
              Open Full Lecture Workspace
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="rounded-2xl bg-[#15171E] border border-white/10 overflow-hidden shadow-2xl">
            <div
              role="tablist"
              aria-label="Accessibility workspace modes"
              className="grid grid-cols-2 lg:grid-cols-4 border-b border-white/10 bg-[#101116]"
            >
              {(Object.keys(PREVIEW_MODE_DATA) as PreviewMode[]).map((modeKey) => {
                const isActive = activeMode === modeKey;
                const item = PREVIEW_MODE_DATA[modeKey];
                return (
                  <button
                    key={modeKey}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveMode(modeKey)}
                    className={`px-5 py-4 text-left transition-colors border-b-2 ${
                      isActive
                        ? 'border-[#648BFF] bg-[#15171E] text-[#F5F5F7]'
                        : 'border-transparent text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.02]'
                    }`}
                  >
                    <span className="block text-[11px] font-mono-tabular uppercase tracking-wider text-[#648BFF]">
                      {item.badge}
                    </span>
                    <span className="block text-sm font-semibold mt-0.5">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div className="flex flex-wrap gap-2">
                  {preview.highlightTokens.map((token) => (
                    <span
                      key={token}
                      className="px-2.5 py-1 rounded-md bg-white/[0.05] border border-white/10 text-xs font-mono-tabular text-[#A1A1AA]"
                    >
                      {token}
                    </span>
                  ))}
                </div>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F5F7]">
                  {preview.headline}
                </h3>
                {preview.description && (
                  <p className="text-[#A1A1AA] text-base leading-relaxed">{preview.description}</p>
                )}
                <div className="p-4 rounded-xl bg-[#08090C] border border-white/10 font-mono-tabular text-sm text-[#F5F5F7]">
                  {preview.captionLine}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-3">
                {preview.statusItems.map((status) => (
                  <div
                    key={status.label}
                    className="p-4 rounded-xl bg-[#101116] border border-white/10 flex items-center justify-between gap-4"
                  >
                    <span className="text-xs font-mono-tabular uppercase tracking-wider text-[#A1A1AA]">
                      {status.label}
                    </span>
                    <span className="text-sm font-medium text-[#F5F5F7] font-mono-tabular">
                      {status.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Accessibility Features — 2-Column Editorial Asymmetry & Hairline Rows */}
      <section id="features" className="py-20 lg:py-28 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
            <p className="text-xs font-mono-tabular uppercase tracking-widest text-[#9875FF]">
              Accessibility Architecture
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F5F7]">
              Built for every learner in the room.
            </h2>
          </div>

          <div className="lg:col-span-8 divide-y divide-white/10 border-y border-white/10">
            {/* 01 ISL Interpretation */}
            <div className="py-8 flex flex-col sm:flex-row gap-6 justify-between items-start">
              <div className="space-y-3 max-w-xl">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular text-xs text-[#648BFF]">01 / ISL</span>
                  <Hand className="w-4 h-4 text-[#648BFF]" />
                </div>
                <h3 className="font-display text-2xl font-semibold text-[#F5F5F7]">
                  ISL Interpretation
                </h3>
                <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                  Synchronized Indian Sign Language hand-sign presentation synced to lecture
                  captions, alongside a dedicated Text-to-Hand-Sign converter (with voice dictation)
                  and a live webcam ISL gesture recognizer trained on 55,000+ dataset images.
                </p>
              </div>
              <div className="flex flex-wrap sm:flex-col gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('gesture')}
                  className="px-4 py-2 rounded-xl text-xs font-medium sb-btn-primary inline-flex items-center gap-1.5"
                >
                  Live ISL Camera
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('text-to-sign')}
                  className="px-4 py-2 rounded-xl text-xs font-medium sb-btn-secondary"
                >
                  Text to Hand Sign
                </button>
              </div>
            </div>

            {/* 02 Smart Captions */}
            <div className="py-8 flex flex-col sm:flex-row gap-6 justify-between items-start">
              <div className="space-y-3 max-w-xl">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular text-xs text-[#9875FF]">02 / CAPTIONS</span>
                  <Captions className="w-4 h-4 text-[#9875FF]" />
                </div>
                <h3 className="font-display text-2xl font-semibold text-[#F5F5F7]">
                  Smart Captions
                </h3>
                <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                  Automated speech-to-text transcription powered by local{' '}
                  <code className="text-xs px-1.5 py-0.5 rounded bg-white/[0.06] text-[#F5F5F7]">
                    faster-whisper
                  </code>{' '}
                  and FFmpeg audio extraction. Click any transcript line to jump directly to that
                  exact moment in the lecture.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="px-4 py-2 rounded-xl text-xs font-medium sb-btn-secondary inline-flex items-center gap-1.5 shrink-0"
              >
                Browse Lectures
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 03 Blind & Low-Vision Support */}
            <div className="py-8 flex flex-col sm:flex-row gap-6 justify-between items-start">
              <div className="space-y-3 max-w-xl">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular text-xs text-emerald-400">03 / NARRATION</span>
                  <AudioLines className="w-4 h-4 text-emerald-400" />
                </div>
                <h3 className="font-display text-2xl font-semibold text-[#F5F5F7]">
                  Blind &amp; Low-Vision Support
                </h3>
                <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                  Real-time spoken audio narration for lecture segments, semantic landmarks,
                  keyboard-first navigation, scalable typography up to 20px, and a dedicated
                  WCAG-compliant High Contrast mode.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="px-4 py-2 rounded-xl text-xs font-medium sb-btn-secondary inline-flex items-center gap-1.5 shrink-0"
              >
                Accessibility Settings
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 04 AAC Communication */}
            <div className="py-8 flex flex-col sm:flex-row gap-6 justify-between items-start">
              <div className="space-y-3 max-w-xl">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular text-xs text-amber-300">04 / AAC</span>
                  <MessageSquare className="w-4 h-4 text-amber-300" />
                </div>
                <h3 className="font-display text-2xl font-semibold text-[#F5F5F7]">
                  AAC Communication
                </h3>
                <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                  Augmentative and Alternative Communication board built directly into the lecture
                  workspace. Learners can trigger one-tap classroom questions or type custom
                  messages to speak aloud with arbitrated speech channels.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('lecture', 'sample-biology-photosynthesis')}
                className="px-4 py-2 rounded-xl text-xs font-medium sb-btn-secondary inline-flex items-center gap-1.5 shrink-0"
              >
                Try AAC Board
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* How SignBridge Works */}
      <section id="how-it-works" className="py-20 lg:py-28 border-t border-white/10 bg-[#101116]/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl mb-14">
            <p className="text-xs font-mono-tabular uppercase tracking-widest text-[#648BFF]">
              How SignBridge Works
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F5F7] mt-2">
              From raw classroom media to universal access.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                step: '01',
                title: 'Upload or Stream Lecture',
                description:
                  'Educators upload recorded classroom video or audio, or launch the Live ISL Camera and Text-to-Hand-Sign tools directly.',
                icon: Upload,
              },
              {
                step: '02',
                title: 'AI Transcription & Alignment',
                description:
                  'FFmpeg extracts clean 16 kHz mono audio while local faster-whisper generates timestamped caption segments and ISL word streams.',
                icon: Sparkles,
              },
              {
                step: '03',
                title: 'Multi-Modal Classroom Delivery',
                description:
                  'Students choose any combination of synchronized captions, Indian Sign Language signs, blind narration, and AAC communication.',
                icon: Layers,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="p-7 rounded-2xl bg-[#15171E] border border-white/10 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-6">
                      <span className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-md bg-[#648BFF]/15 text-[#9DB5FF] border border-[#648BFF]/25">
                        STEP {item.step}
                      </span>
                      <Icon className="w-5 h-5 text-[#A1A1AA]" />
                    </div>
                    <h3 className="font-display text-xl font-semibold text-[#F5F5F7]">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[#A1A1AA] mt-3 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Inclusive Classroom Impact */}
      <section id="impact" className="py-20 lg:py-28 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
          <div className="rounded-3xl bg-gradient-to-br from-[#192240] via-[#15171E] to-[#231942] border border-white/15 p-8 sm:p-12 lg:p-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <p className="text-xs font-mono-tabular uppercase tracking-widest text-[#9DB5FF]">
                Inclusive Classroom Impact
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F5F7]">
                Designed so no student sits on the sidelines of a lecture.
              </h2>

              <ul className="space-y-3 pt-2">
                {[
                  'Authentic Indian Sign Language (ISL) dataset images across 35 classes (1–9, A–Z)',
                  'Strict hand-only MediaPipe detection prevents face false-positives',
                  'Privacy-respecting local transcription and SQLite persistence',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-3 text-sm text-[#F5F5F7]">
                    <CheckCircle2 className="w-4 h-4 text-[#648BFF] shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="px-5 py-2.5 rounded-xl text-sm font-medium sb-btn-primary inline-flex items-center gap-2"
                >
                  Enter SignBridge Workspace
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="px-5 py-2.5 rounded-xl text-sm font-medium sb-btn-secondary"
                >
                  Read Mission &amp; Architecture
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-4">
              {[
                { value: '4', label: 'Synchronized Accessibility Modes' },
                { value: '35', label: 'Trained ISL Sign Classes' },
                { value: '99.67%', label: 'Held-out ISL Test Accuracy' },
                { value: '100%', label: 'Keyboard & Screen-Reader Ready' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-5 rounded-2xl bg-[#08090C]/75 border border-white/10"
                >
                  <p className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F5F7] font-mono-tabular">
                    {stat.value}
                  </p>
                  <p className="text-xs text-[#A1A1AA] mt-2 leading-snug">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Structured 3-Column Footer */}
      <footer className="border-t border-white/10 bg-[#08090C] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 space-y-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-3">
              <img
                src={`${import.meta.env.BASE_URL}signbridge-logo.jpg`}
                alt="SignBridge"
                className="h-9 w-auto object-contain rounded-md"
              />
              <p className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#648BFF]" />
                One Classroom. Every Voice. Every Learner.
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-mono-tabular uppercase tracking-wider text-[#F5F5F7]">
                Workspace
              </p>
              <div className="flex flex-col space-y-2 text-[#A1A1AA]">
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="text-left hover:text-[#F5F5F7] transition-colors"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('gesture')}
                  className="text-left hover:text-[#F5F5F7] transition-colors"
                >
                  Live ISL Camera
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('text-to-sign')}
                  className="text-left hover:text-[#F5F5F7] transition-colors"
                >
                  Text to Hand Sign
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('library')}
                  className="text-left hover:text-[#F5F5F7] transition-colors"
                >
                  Lecture Library
                </button>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-mono-tabular uppercase tracking-wider text-[#F5F5F7]">
                Platform &amp; Access
              </p>
              <div className="flex flex-col space-y-2 text-[#A1A1AA]">
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="text-left hover:text-[#F5F5F7] transition-colors"
                >
                  Upload Lecture
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="text-left hover:text-[#F5F5F7] transition-colors"
                >
                  Accessibility Settings
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="text-left hover:text-[#F5F5F7] transition-colors"
                >
                  About &amp; Impact
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('auth')}
                  className="text-left hover:text-[#F5F5F7] transition-colors"
                >
                  Sign In
                </button>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
