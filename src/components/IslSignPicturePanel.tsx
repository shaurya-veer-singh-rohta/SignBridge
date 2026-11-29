import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Hand } from 'lucide-react';
import type { TranscriptSegment } from '../types';
import { apiUrl, staticIslSignImageUrl } from '../api/client';

interface IslSignPicturePanelProps {
  activeSegment: TranscriptSegment | null;
  currentTime: number;
  isPlaying: boolean;
}

interface LetterSlot {
  wordIndex: number;
  letterIndex: number;
  word: string;
  letter: string;
}

function extractCaptionWords(text: string): string[] {
  return text
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z1-9]/g, ''))
    .filter((w) => w.length > 0);
}

export function IslSignPicturePanel({
  activeSegment,
  currentTime,
  isPlaying,
}: IslSignPicturePanelProps) {
  const words = useMemo(
    () => (activeSegment ? extractCaptionWords(activeSegment.text) : []),
    [activeSegment]
  );

  // Flatten all words in the active transcript segment into an ordered letter-by-letter timeline
  const timeline = useMemo<LetterSlot[]>(() => {
    const slots: LetterSlot[] = [];
    words.forEach((word, wIdx) => {
      const letters = word
        .toUpperCase()
        .split('')
        .filter((ch) => (ch >= 'A' && ch <= 'Z') || (ch >= '1' && ch <= '9'));
      letters.forEach((ch, lIdx) => {
        slots.push({
          wordIndex: wIdx,
          letterIndex: lIdx,
          word,
          letter: ch,
        });
      });
    });
    return slots;
  }, [words]);

  const [manualSlotIdx, setManualSlotIdx] = useState(0);

  // Reset manual index when segment changes
  useEffect(() => {
    setManualSlotIdx(0);
  }, [activeSegment?.id]);

  // Synchronize letter slot with video playback time across each word in the transcript segment
  const syncedSlotIdx = useMemo(() => {
    if (!activeSegment || timeline.length === 0) return 0;
    const span = activeSegment.end - activeSegment.start;
    if (span <= 0) return 0;
    const progress = Math.max(
      0,
      Math.min(0.9999, (currentTime - activeSegment.start) / span)
    );
    return Math.floor(progress * timeline.length);
  }, [activeSegment, currentTime, timeline.length]);

  useEffect(() => {
    if (isPlaying) {
      setManualSlotIdx(syncedSlotIdx);
    }
  }, [isPlaying, syncedSlotIdx]);

  const activeIndex = isPlaying
    ? syncedSlotIdx
    : Math.min(manualSlotIdx, Math.max(0, timeline.length - 1));

  const currentSlot = timeline[activeIndex] ?? null;

  const jumpToWord = (wordIdx: number) => {
    const found = timeline.findIndex((s) => s.wordIndex === wordIdx);
    if (found >= 0) {
      setManualSlotIdx(found);
    }
  };

  return (
    <section
      aria-label="Indian Sign Language letter-by-letter hand sign panel"
      className="sb-surface border sb-border rounded-xl overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b sb-border flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-sm flex items-center gap-2">
            <Hand className="w-4 h-4 text-[#648BFF]" aria-hidden />
            ISL Hand Sign (Letter by Letter)
          </h3>
          <p className="text-xs sb-text-muted">
            Synced word-by-word with the lecture transcript
          </p>
        </div>
        {currentSlot && (
          <span className="font-mono-tabular text-[11px] font-semibold px-2 py-1 rounded sb-surface-muted border sb-border">
            Word {currentSlot.wordIndex + 1}/{words.length}
          </span>
        )}
      </div>

      <div className="p-4 space-y-4">
        {currentSlot ? (
          <>
            {/* Active Word Indicator with Current Letter Highlighted */}
            <div className="p-3 rounded-lg sb-surface-muted border sb-border text-center space-y-1">
              <div className="text-[11px] uppercase tracking-wider sb-text-muted font-semibold">
                Current Word
              </div>
              <div className="font-display font-bold text-xl tracking-widest flex flex-wrap items-center justify-center gap-1">
                {currentSlot.word
                  .toUpperCase()
                  .split('')
                  .map((ch, idx) => {
                    const isCurrent = idx === currentSlot.letterIndex;
                    return (
                      <span
                        key={`${ch}-${idx}`}
                        className={`px-1.5 py-0.5 rounded ${
                          isCurrent
                            ? 'bg-[#648BFF] text-white'
                            : 'sb-text-secondary'
                        }`}
                      >
                        {ch}
                      </span>
                    );
                  })}
              </div>
            </div>

            {/* Single Individual Hand Sign Picture for the Current Letter */}
            <div className="flex flex-col items-center space-y-2">
              <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-xl border sb-border bg-[#08090C] overflow-hidden flex items-center justify-center shadow-sm">
                <img
                  src={apiUrl(`/api/isl/sign-image/${currentSlot.letter}`)}
                  onError={(e) => {
                    const fallback = staticIslSignImageUrl(currentSlot.letter, 'dataset_isl');
                    if (e.currentTarget.src !== window.location.origin + fallback && !e.currentTarget.src.endsWith(fallback)) {
                      e.currentTarget.src = fallback;
                    }
                  }}
                  alt={`ISL hand sign for letter ${currentSlot.letter.toUpperCase()} in word ${currentSlot.word}`}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex items-center justify-between w-full max-w-xs pt-1">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => setManualSlotIdx(Math.max(0, activeIndex - 1))}
                  aria-label="Previous letter sign"
                  className="p-2 rounded-lg border sb-border hover:bg-white/[0.06] disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden />
                </button>

                <div className="text-center">
                  <span className="font-display font-bold text-2xl text-[#9DB5FF]">
                    {currentSlot.letter.toUpperCase()}
                  </span>
                  <div className="text-[11px] font-mono-tabular sb-text-muted">
                    Letter {currentSlot.letterIndex + 1} of {currentSlot.word.length}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={activeIndex >= timeline.length - 1}
                  onClick={() =>
                    setManualSlotIdx(Math.min(timeline.length - 1, activeIndex + 1))
                  }
                  aria-label="Next letter sign"
                  className="p-2 rounded-lg border sb-border hover:bg-white/[0.06] disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden />
                </button>
              </div>
            </div>

            {/* Words in Current Transcript Segment */}
            <div className="pt-3 border-t sb-border space-y-1.5">
              <div className="text-xs font-medium sb-text-muted">
                Transcript words (active word highlighted):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {words.map((word, idx) => {
                  const isActive = idx === currentSlot.wordIndex;
                  return (
                    <button
                      key={`${word}-${idx}`}
                      type="button"
                      onClick={() => jumpToWord(idx)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                        isActive
                          ? 'bg-[#648BFF] text-white border-[#648BFF]'
                          : 'sb-surface sb-border sb-text-secondary hover:bg-white/[0.06]'
                      }`}
                    >
                      {word}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <div className="p-6 rounded-lg sb-surface-muted border sb-border text-xs sb-text-secondary text-center">
            Press Play or click any timestamped line in the transcript to display each word&apos;s
            ISL hand sign picture letter by letter.
          </div>
        )}
      </div>
    </section>
  );
}
