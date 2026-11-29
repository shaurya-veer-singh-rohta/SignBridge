import type {
  AccessibilityModeKey,
  AccessibilityModes,
  AccessibilitySettings,
} from '../types';

export const DEFAULT_ACCESSIBILITY_MODES: AccessibilityModes = {
  standard: true,
  isl: true,
  blind: false,
  aac: false,
};

export const DEFAULT_ACCESSIBILITY_SETTINGS: AccessibilitySettings = {
  textSize: 'standard',
  highContrast: false,
  speechRate: 1.0,
  autoNarration: false,
  captionSize: 'md',
  highContrastCaptions: false,
  reducedMotion: false,
  keyboardShortcutsEnabled: true,
};

/**
 * Toggles an accessibility mode without disabling other active modes.
 * Users can combine Standard + ISL + Blind/Low-Vision + AAC simultaneously.
 * Guarantees at least one mode remains active (falls back to Standard if user tries to turn off all).
 */
export function toggleAccessibilityMode(
  current: AccessibilityModes,
  mode: AccessibilityModeKey
): AccessibilityModes {
  const next: AccessibilityModes = {
    ...current,
    [mode]: !current[mode],
  };
  const anyActive = next.standard || next.isl || next.blind || next.aac;
  if (!anyActive) {
    return { ...next, standard: true };
  }
  return next;
}

export function countActiveModes(modes: AccessibilityModes): number {
  return [modes.standard, modes.isl, modes.blind, modes.aac].filter(Boolean).length;
}

export function getActiveModeLabels(modes: AccessibilityModes): string[] {
  const labels: string[] = [];
  if (modes.standard) labels.push('Standard');
  if (modes.isl) labels.push('ISL');
  if (modes.blind) labels.push('Blind / Low Vision');
  if (modes.aac) labels.push('AAC');
  return labels;
}

export type SpeechChannel = 'narration' | 'aac';

export interface SpeechArbitrationDecision {
  allowSpeak: boolean;
  cancelCurrent: boolean;
  reason: string;
}

/**
 * Coordinates Browser SpeechSynthesis between Blind/Low-Vision narration and AAC speech.
 * - AAC (student trying to speak in class) is user-initiated and politely pauses/replaces
 *   background caption narration if requested, or plays cleanly when idle.
 * - Automatic caption narration NEVER interrupts an active AAC student utterance.
 */
export function decideSpeechArbitration(params: {
  activeChannel: SpeechChannel | null;
  incomingChannel: SpeechChannel;
  isAutoTriggered: boolean;
}): SpeechArbitrationDecision {
  const { activeChannel, incomingChannel, isAutoTriggered } = params;

  if (!activeChannel) {
    return { allowSpeak: true, cancelCurrent: false, reason: 'idle' };
  }

  if (activeChannel === 'aac' && incomingChannel === 'narration') {
    if (isAutoTriggered) {
      return {
        allowSpeak: false,
        cancelCurrent: false,
        reason: 'Preserving active AAC student speech; automatic narration skipped.',
      };
    }
    return {
      allowSpeak: false,
      cancelCurrent: false,
      reason: 'AAC speech is currently speaking. Stop AAC speech first before starting narration.',
    };
  }

  if (activeChannel === 'narration' && incomingChannel === 'aac') {
    return {
      allowSpeak: true,
      cancelCurrent: true,
      reason: 'Prioritizing student AAC communication over background narration.',
    };
  }

  // Same channel: explicit user request cancels previous on same channel; auto-narration replaces stale caption
  return {
    allowSpeak: true,
    cancelCurrent: true,
    reason: 'Updating utterance on active channel.',
  };
}

export function sanitizeSettings(raw: unknown): AccessibilitySettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ACCESSIBILITY_SETTINGS };
  const obj = raw as Partial<AccessibilitySettings>;
  const validTextSizes = ['standard', 'large', 'xlarge'] as const;
  const validCaptionSizes = ['sm', 'md', 'lg', 'xl'] as const;

  const speechRateNum = Number(obj.speechRate);
  const speechRate =
    Number.isFinite(speechRateNum) && speechRateNum >= 0.5 && speechRateNum <= 2.0
      ? Math.round(speechRateNum * 10) / 10
      : DEFAULT_ACCESSIBILITY_SETTINGS.speechRate;

  return {
    textSize: validTextSizes.includes(obj.textSize as (typeof validTextSizes)[number])
      ? (obj.textSize as AccessibilitySettings['textSize'])
      : DEFAULT_ACCESSIBILITY_SETTINGS.textSize,
    highContrast: Boolean(obj.highContrast),
    speechRate,
    autoNarration: Boolean(obj.autoNarration),
    captionSize: validCaptionSizes.includes(obj.captionSize as (typeof validCaptionSizes)[number])
      ? (obj.captionSize as AccessibilitySettings['captionSize'])
      : DEFAULT_ACCESSIBILITY_SETTINGS.captionSize,
    highContrastCaptions: Boolean(obj.highContrastCaptions),
    reducedMotion: Boolean(obj.reducedMotion),
    keyboardShortcutsEnabled:
      obj.keyboardShortcutsEnabled === undefined ? true : Boolean(obj.keyboardShortcutsEnabled),
  };
}
