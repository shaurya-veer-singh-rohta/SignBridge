import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Hand,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiUrl, staticIslSignImageUrl } from '../api/client';

interface WordEntry {
  wordIndex: number;
  displayWord: string;
  letters: string[];
}

interface TimelineSlot {
  wordIndex: number;
  letterIndex: number;
  displayWord: string;
  letter: string;
  durationMs: number;
}

const SAMPLE_PARAGRAPHS = [
  'Hello class, welcome to SignBridge.',
  'Please slow down and repeat the question.',
  'Photosynthesis converts sunlight into chemical energy.',
];

export function TextToSignPage() {
  const { speakText, stopSpeech, announce } = useApp();

  const [inputText, setInputText] = useState('Hello class, welcome to SignBridge.');
  const [signSource, setSignSource] = useState<'indian' | 'dataset_isl'>('indian');
  const [wordsPerSecond, setWordsPerSecond] = useState(1.0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [slotIndex, setSlotIndex] = useState(0);
  const [speakWhileSigning, setSpeakWhileSigning] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [interimVoice, setInterimVoice] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const lastSpokenWordIdxRef = useRef<number | null>(null);

  const parsedWords = useMemo<WordEntry[]>(() => {
    const rawWords = inputText.trim().split(/\s+/).filter(Boolean);
    const result: WordEntry[] = [];
    rawWords.forEach((raw) => {
      const letters = raw
        .toUpperCase()
        .split('')
        .filter((ch) => (ch >= 'A' && ch <= 'Z') || (ch >= '1' && ch <= '9'));
      if (letters.length > 0) {
        result.push({
          wordIndex: result.length,
          displayWord: raw,
          letters,
        });
      }
    });
    return result;
  }, [inputText]);

  // Build letter-by-letter timeline paced at the chosen word rate (e.g. 1 word/sec)
  const timeline = useMemo<TimelineSlot[]>(() => {
    const wordDurationMs = 1000 / Math.max(0.25, wordsPerSecond);
    const slots: TimelineSlot[] = [];
    parsedWords.forEach((w) => {
      const perLetterMs = Math.max(90, Math.round(wordDurationMs / w.letters.length));
      w.letters.forEach((ch, lIdx) => {
        slots.push({
          wordIndex: w.wordIndex,
          letterIndex: lIdx,
          displayWord: w.displayWord,
          letter: ch,
          durationMs: perLetterMs,
        });
      });
    });
    return slots;
  }, [parsedWords, wordsPerSecond]);

  // Clamp or reset slotIndex when text changes
  useEffect(() => {
    setSlotIndex(0);
    setIsPlaying(false);
    lastSpokenWordIdxRef.current = null;
  }, [inputText]);

  // Speak each word aloud via Voice Speech when its hand sign sequence begins
  useEffect(() => {
    if (!isPlaying || !speakWhileSigning) return;
    const current = timeline[slotIndex];
    if (!current) return;
    if (lastSpokenWordIdxRef.current !== current.wordIndex) {
      lastSpokenWordIdxRef.current = current.wordIndex;
      speakText(current.displayWord, 'narration', { isAutoTriggered: false });
    }
  }, [isPlaying, slotIndex, speakText, speakWhileSigning, timeline]);

  // Cleanup voice recognition on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleVoiceInput = () => {
    setVoiceError(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setInterimVoice('');
      return;
    }

    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setVoiceError(
        'Browser SpeechRecognition is not supported in this browser. Try Chrome or Safari to dictate voice.'
      );
      return;
    }

    interface SpeechRecInstance {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
      onerror: ((ev: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    }

    const rec = new SpeechRecognitionCtor() as SpeechRecInstance;
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-IN';

    rec.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += text;
        } else {
          interimChunk += text;
        }
      }
      setInterimVoice(interimChunk);
      if (finalChunk.trim()) {
        setInputText((prev) => (prev.trim() ? `${prev.trim()} ${finalChunk.trim()}` : finalChunk.trim()));
      }
    };

    rec.onerror = (ev) => {
      setVoiceError(`Voice input error: ${ev.error}`);
      setIsListening(false);
      setInterimVoice('');
    };

    rec.onend = () => {
      setIsListening(false);
      setInterimVoice('');
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setIsListening(true);
      announce('Voice speech input started. Speak into your microphone.');
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Unable to start microphone voice input.');
    }
  };

  // Advance one letter at a time at the rate of one word of the sentence
  useEffect(() => {
    if (!isPlaying || timeline.length === 0) return;

    const current = timeline[slotIndex];
    if (!current) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setTimeout(() => {
      if (slotIndex + 1 >= timeline.length) {
        setIsPlaying(false);
        announce('Finished converting text to ISL hand signs.');
      } else {
        setSlotIndex((prev) => prev + 1);
      }
    }, current.durationMs);

    return () => window.clearTimeout(timer);
  }, [announce, isPlaying, slotIndex, timeline]);

  const currentSlot = timeline[slotIndex] ?? null;
  const activeWord = currentSlot ? parsedWords[currentSlot.wordIndex] : null;

  const handleTogglePlay = () => {
    if (timeline.length === 0) return;
    if (!isPlaying && slotIndex >= timeline.length - 1) {
      setSlotIndex(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleRestart = () => {
    setSlotIndex(0);
    if (timeline.length > 0) {
      setIsPlaying(true);
    }
  };

  const jumpToWord = (wordIdx: number) => {
    const found = timeline.findIndex((s) => s.wordIndex === wordIdx);
    if (found >= 0) {
      setSlotIndex(found);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            Text to Hand Sign Language
          </h1>
        </div>

        <div className="text-xs font-mono-tabular sb-text-muted">
          {parsedWords.length} {parsedWords.length === 1 ? 'word' : 'words'} · {timeline.length}{' '}
          {timeline.length === 1 ? 'letter' : 'letters'}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Sentence / Paragraph Input & Controls */}
        <section
          aria-label="Sentence or paragraph input"
          className="lg:col-span-6 sb-surface border sb-border rounded-xl p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="text-to-sign-input" className="text-sm font-semibold">
                Enter or Speak Sentence / Paragraph
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    isListening
                      ? 'bg-red-600 text-white border-red-600'
                      : 'sb-border hover:bg-white/[0.06]'
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" aria-hidden />
                      Stop Voice
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" aria-hidden />
                      Speak to Type
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!inputText.trim()}
                  onClick={() => speakText(inputText, 'aac', { isAutoTriggered: false })}
                  className="px-3 py-1.5 rounded-lg border sb-border text-xs font-semibold hover:bg-white/[0.06] disabled:opacity-45 inline-flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden />
                  Speak Text
                </button>
              </div>
            </div>

            {interimVoice && (
              <div className="text-xs text-[#9DB5FF] font-medium">
                Listening: &ldquo;{interimVoice}&rdquo;
              </div>
            )}

            {voiceError && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                <span>{voiceError}</span>
              </div>
            )}

            <textarea
              id="text-to-sign-input"
              rows={5}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Type, paste, or use Speak to Type for any English sentence or paragraph..."
              className="w-full p-3.5 rounded-lg border sb-border sb-surface text-base leading-relaxed"
            />
          </div>

          {/* Playback & Word-Rate Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={timeline.length === 0}
              onClick={handleTogglePlay}
              className="sb-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-45 min-h-11"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-4 h-4" aria-hidden />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" aria-hidden />
                  Convert &amp; Play
                </>
              )}
            </button>

            <button
              type="button"
              disabled={timeline.length === 0}
              onClick={handleRestart}
              className="px-4 py-2.5 rounded-lg border sb-border text-sm font-semibold hover:bg-white/[0.06] disabled:opacity-45 inline-flex items-center gap-1.5 min-h-11"
            >
              <RotateCcw className="w-4 h-4" aria-hidden />
              Restart
            </button>

            <button
              type="button"
              disabled={!inputText}
              onClick={() => {
                setIsPlaying(false);
                stopSpeech();
                setInputText('');
                setSlotIndex(0);
                lastSpokenWordIdxRef.current = null;
              }}
              className="px-4 py-2.5 rounded-lg border border-red-500/30 text-red-300 text-sm font-semibold hover:bg-red-500/15 disabled:opacity-45 inline-flex items-center gap-1.5 min-h-11"
            >
              <Eraser className="w-4 h-4" aria-hidden />
              Clear
            </button>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={speakWhileSigning}
              onChange={(e) => {
                setSpeakWhileSigning(e.target.checked);
                if (!e.target.checked) stopSpeech();
              }}
              className="w-4 h-4 accent-blue-700"
            />
            Speak each word aloud while showing its hand signs
          </label>

          <div className="pt-3 border-t sb-border space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="word-rate-slider" className="font-semibold">
                Conversion Pace (Rate of Words)
              </label>
              <span className="font-mono-tabular font-semibold text-[#9DB5FF]">
                {wordsPerSecond.toFixed(2)} {wordsPerSecond === 1 ? 'word' : 'words'} / sec
              </span>
            </div>
            <input
              id="word-rate-slider"
              type="range"
              min={0.5}
              max={2.0}
              step={0.25}
              value={wordsPerSecond}
              onChange={(e) => setWordsPerSecond(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          {/* Sample Sentences */}
          <div className="pt-3 border-t sb-border space-y-2">
            <div className="text-xs font-medium sb-text-muted">Quick Sample Sentences</div>
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_PARAGRAPHS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setInputText(sample)}
                  className="text-left px-3 py-1.5 rounded-md border sb-border sb-surface-muted text-xs hover:border-[#648BFF]/60 hover:bg-[#648BFF]/15"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {/* Word-by-Word Sentence Progress */}
          {parsedWords.length > 0 && (
            <div className="pt-3 border-t sb-border space-y-2">
              <div className="text-xs font-medium sb-text-muted">
                Sentence Words (click any word to jump):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {parsedWords.map((w) => {
                  const isCurrent = currentSlot?.wordIndex === w.wordIndex;
                  return (
                    <button
                      key={w.wordIndex}
                      type="button"
                      onClick={() => jumpToWord(w.wordIndex)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                        isCurrent
                          ? 'bg-[#648BFF] text-white border-[#648BFF]'
                          : 'sb-surface sb-border sb-text-secondary hover:bg-white/[0.06]'
                      }`}
                    >
                      {w.displayWord}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Right: Dedicated One-Letter-at-a-Time Hand Sign Window */}
        <section
          aria-label="Hand sign language display window"
          className="lg:col-span-6 sb-surface border sb-border rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-3.5 border-b sb-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Hand className="w-4 h-4 text-[#648BFF]" aria-hidden />
              <h2 className="font-display font-semibold text-base">
                Hand Sign Output (One Letter at a Time)
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-0.5 rounded-lg sb-surface-muted border sb-border text-xs">
                <button
                  type="button"
                  onClick={() => setSignSource('indian')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    signSource === 'indian' ? 'sb-surface shadow-sm text-[#9DB5FF]' : 'sb-text-secondary'
                  }`}
                >
                  Indian ISL
                </button>
                <button
                  type="button"
                  onClick={() => setSignSource('dataset_isl')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    signSource === 'dataset_isl' ? 'sb-surface shadow-sm text-[#9DB5FF]' : 'sb-text-secondary'
                  }`}
                >
                  dataset_ISL
                </button>
              </div>
              {currentSlot && (
                <span className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded sb-surface-muted border sb-border">
                  Word {currentSlot.wordIndex + 1} / {parsedWords.length}
                </span>
              )}
            </div>
          </div>

          <div className="p-6 flex flex-col items-center space-y-5">
            {currentSlot && activeWord ? (
              <>
                {/* Current Word with Active Letter Highlighted */}
                <div className="w-full p-3.5 rounded-lg sb-surface-muted border sb-border text-center space-y-1">
                  <div className="text-[11px] uppercase tracking-wider sb-text-muted font-semibold">
                    Current Word
                  </div>
                  <div className="font-display font-bold text-2xl tracking-widest flex flex-wrap items-center justify-center gap-1">
                    {activeWord.letters.map((ch, idx) => {
                      const isCurrent = idx === currentSlot.letterIndex;
                      return (
                        <span
                          key={`${ch}-${idx}`}
                          className={`px-2 py-0.5 rounded ${
                            isCurrent ? 'bg-[#648BFF] text-white' : 'sb-text-secondary'
                          }`}
                        >
                          {ch.toUpperCase()}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Single Individual ISL Hand Sign Photograph */}
                <div className="w-64 h-64 sm:w-72 sm:h-72 rounded-2xl border sb-border bg-[#08090C] overflow-hidden flex items-center justify-center shadow-sm">
                  <img
                    src={apiUrl(`/api/isl/sign-image/${currentSlot.letter}?source=${signSource}`)}
                    onError={(e) => {
                      const fallback = staticIslSignImageUrl(currentSlot.letter, signSource);
                      if (!e.currentTarget.src.endsWith(fallback)) {
                        e.currentTarget.src = fallback;
                      }
                    }}
                    alt={`ISL hand sign for ${currentSlot.letter.toUpperCase()} in word ${activeWord.displayWord}`}
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Letter Stepper + Label */}
                <div className="flex items-center justify-between w-full max-w-xs">
                  <button
                    type="button"
                    disabled={slotIndex <= 0}
                    onClick={() => {
                      setIsPlaying(false);
                      setSlotIndex(Math.max(0, slotIndex - 1));
                    }}
                    aria-label="Previous hand sign letter"
                    className="p-2.5 rounded-lg border sb-border hover:bg-white/[0.06] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-5 h-5" aria-hidden />
                  </button>

                  <div className="text-center">
                    <div className="font-display font-bold text-4xl text-[#9DB5FF]">
                      {currentSlot.letter.toUpperCase()}
                    </div>
                    <div className="text-xs font-mono-tabular sb-text-muted">
                      Letter {currentSlot.letterIndex + 1} of {activeWord.letters.length}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={slotIndex >= timeline.length - 1}
                    onClick={() => {
                      setIsPlaying(false);
                      setSlotIndex(Math.min(timeline.length - 1, slotIndex + 1));
                    }}
                    aria-label="Next hand sign letter"
                    className="p-2.5 rounded-lg border sb-border hover:bg-white/[0.06] disabled:opacity-40"
                  >
                    <ChevronRight className="w-5 h-5" aria-hidden />
                  </button>
                </div>
              </>
            ) : (
              <div className="py-16 text-center space-y-2">
                <Hand className="w-10 h-10 mx-auto sb-text-muted" aria-hidden />
                <p className="text-sm font-medium">No letters to display</p>
                <p className="text-xs sb-text-muted">
                  Type a sentence or paragraph on the left to see its ISL hand signs one letter at
                  a time.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
