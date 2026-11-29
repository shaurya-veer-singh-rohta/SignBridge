import React from 'react';
import { CheckCircle2, Hand, ShieldCheck, Users } from 'lucide-react';
import type { AppRoute } from '../components/Layout';

interface AboutPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="space-y-2">
        <p className="text-xs font-semibold text-[#648BFF]">About SignBridge</p>
        <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
          One Classroom. Every Voice. Every Learner.
        </h1>
        <p className="text-sm sm:text-base sb-text-secondary leading-relaxed max-w-3xl">
          SignBridge was built to show how a single educational lecture recording can support deaf
          and hard-of-hearing students, blind and low-vision students, students with speech
          difficulties, and educators within one unified classroom platform.
        </p>
      </div>

      {/* The Problem We Address */}
      <section className="sb-surface border sb-border rounded-xl p-6 space-y-3">
        <h2 className="font-display font-semibold text-lg flex items-center gap-2">
          <Users className="w-5 h-5 text-[#648BFF]" aria-hidden />
          The Classroom Accessibility Gap
        </h2>
        <p className="text-sm sb-text-secondary leading-relaxed">
          In many schools and universities, recorded lectures are distributed as plain video files.
          Students who need captions, searchable transcripts, audio narration, Indian Sign Language
          support, or AAC speech participation often rely on disconnected tools—or have no
          accessible alternative at all.
        </p>
        <p className="text-sm sb-text-secondary leading-relaxed">
          SignBridge brings these accessibility layers together in a single workspace where modes
          are composable rather than mutually exclusive: a student can combine synchronized captions
          with the ISL presentation panel, or pair Blind audio narration with the AAC communication
          board.
        </p>
      </section>

      {/* Core Outcomes */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          {
            title: 'Inclusive Classroom Participation',
            detail:
              'Large, keyboard-accessible AAC phrase buttons and custom text-to-speech help students with speech difficulties ask questions and respond during lessons.',
          },
          {
            title: 'Better Access to Lecture Content',
            detail:
              'FFmpeg mono 16 kHz audio extraction and faster-whisper speech recognition turn classroom recordings into timestamped, searchable, downloadable transcripts.',
          },
          {
            title: 'Multiple Experiences in One Platform',
            detail:
              'Standard captions, ISL presentation, Blind/Low-Vision narration, and AAC communication can be enabled simultaneously and customized per learner.',
          },
          {
            title: 'Reduced Communication Barriers',
            detail:
              'Optional transcript-grounded Gemini study aids (summaries, plain-language explanations, key points, revision questions) assist learners reviewing dense material.',
          },
        ].map((item) => (
          <div key={item.title} className="sb-surface border sb-border rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 font-display font-semibold text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden />
              <span>{item.title}</span>
            </div>
            <p className="text-xs sb-text-secondary leading-relaxed">{item.detail}</p>
          </div>
        ))}
      </section>

      {/* Linguistic Integrity Policy for ISL */}
      <section className="sb-surface border sb-border rounded-xl p-6 space-y-3">
        <h2 className="font-display font-semibold text-lg flex items-center gap-2">
          <Hand className="w-5 h-5 text-[#648BFF]" aria-hidden />
          Indian Sign Language (ISL) Linguistic Integrity Policy
        </h2>
        <p className="text-sm sb-text-secondary leading-relaxed">
          Sign languages are complete natural languages with distinct grammar, spatial syntax, and
          regional vocabulary—not word-by-word English encodings. SignBridge enforces strict
          engineering boundaries:
        </p>
        <ul className="space-y-2 text-sm sb-text-secondary list-disc pl-5">
          <li>
            <strong>Version 1 supports Indian Sign Language (ISL) only.</strong> Future Version 2
            expansion is scoped to ASL and BSL as separate language registries.
          </li>
          <li>
            <strong>Never substitutes ASL gestures as ISL</strong> and never generates invented
            synthetic gestures from English words or LLM output.
          </li>
          <li>
            <strong>Transparent availability:</strong> When no human-validated ISL animation asset
            is attached to a concept, SignBridge clearly labels the 3D neutral avatar as a prototype
            and states &ldquo;ISL interpretation for this content is not yet available.&rdquo;
          </li>
        </ul>
      </section>

      {/* Engineering Transparency */}
      <section className="sb-surface border sb-border rounded-xl p-6 space-y-4">
        <h2 className="font-display font-semibold text-lg flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#648BFF]" aria-hidden />
          Architecture &amp; Honest Capabilities
        </h2>
        <p className="text-sm sb-text-secondary leading-relaxed">
          SignBridge never fabricates transcription results or AI responses. Uploaded MP4 lectures
          and SQLite metadata persist locally, FFmpeg performs real 16 kHz mono audio extraction,
          faster-whisper runs without PyTorch when installed on the backend, and optional Gemini
          study assistance degrades gracefully when no server API key is configured.
        </p>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="sb-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold min-h-11"
          >
            Go to Dashboard
          </button>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="px-5 py-2.5 rounded-lg border sb-border text-sm font-semibold hover:bg-white/[0.06] min-h-11"
          >
            Upload a Lecture
          </button>
        </div>
      </section>
    </div>
  );
}
