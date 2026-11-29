import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, setAuthToken } from '../api/client';
import type {
  AccessibilityModeKey,
  AccessibilityModes,
  AccessibilitySettings,
  HealthResponse,
  User,
} from '../types';
import {
  DEFAULT_ACCESSIBILITY_MODES,
  DEFAULT_ACCESSIBILITY_SETTINGS,
  decideSpeechArbitration,
  sanitizeSettings,
  toggleAccessibilityMode,
  type SpeechChannel,
} from '../utils/accessibilityUtils';

const SETTINGS_STORAGE_KEY = 'signbridge_accessibility_settings_v1';
const MODES_STORAGE_KEY = 'signbridge_accessibility_modes_v1';

interface SpeechState {
  supported: boolean;
  speaking: boolean;
  paused: boolean;
  activeChannel: SpeechChannel | null;
  lastMessage: string;
  statusNotice: string;
}

interface AppContextValue {
  user: User | null;
  setSession: (user: User | null, token: string | null) => void;
  signOut: () => Promise<void>;
  health: HealthResponse | null;
  refreshHealth: () => Promise<void>;
  modes: AccessibilityModes;
  toggleMode: (mode: AccessibilityModeKey) => void;
  setModes: React.Dispatch<React.SetStateAction<AccessibilityModes>>;
  settings: AccessibilitySettings;
  updateSettings: (patch: Partial<AccessibilitySettings>) => void;
  resetSettings: () => void;
  announcement: string;
  announce: (message: string) => void;
  speech: SpeechState;
  speakText: (
    text: string,
    channel: SpeechChannel,
    options?: { isAutoTriggered?: boolean; rateOverride?: number }
  ) => boolean;
  pauseSpeech: () => void;
  resumeSpeech: () => void;
  stopSpeech: (channel?: SpeechChannel) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadStoredSettings(): AccessibilitySettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ACCESSIBILITY_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_ACCESSIBILITY_SETTINGS };
  }
}

function loadStoredModes(): AccessibilityModes {
  try {
    const raw = window.localStorage.getItem(MODES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ACCESSIBILITY_MODES };
    const parsed = JSON.parse(raw) as Partial<AccessibilityModes>;
    const merged: AccessibilityModes = {
      standard: parsed.standard ?? true,
      isl: parsed.isl ?? true,
      blind: parsed.blind ?? false,
      aac: parsed.aac ?? false,
    };
    if (!merged.standard && !merged.isl && !merged.blind && !merged.aac) {
      merged.standard = true;
    }
    return merged;
  } catch {
    return { ...DEFAULT_ACCESSIBILITY_MODES };
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [modes, setModes] = useState<AccessibilityModes>(loadStoredModes);
  const [settings, setSettings] = useState<AccessibilitySettings>(loadStoredSettings);
  const [announcement, setAnnouncement] = useState('');

  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

  const activeChannelRef = useRef<SpeechChannel | null>(null);
  const [speech, setSpeech] = useState<SpeechState>({
    supported: speechSupported,
    speaking: false,
    paused: false,
    activeChannel: null,
    lastMessage: '',
    statusNotice: '',
  });

  const announce = useCallback((message: string) => {
    setAnnouncement('');
    window.setTimeout(() => {
      setAnnouncement(message);
    }, 30);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await api.getHealth();
      setHealth(data);
    } catch {
      // Handled gracefully by components reading health
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  // Persist accessibility settings & reflect onto <html> data attributes
  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
    const root = document.documentElement;
    root.dataset.textSize = settings.textSize;
    root.dataset.highContrast = String(settings.highContrast);
    root.dataset.reducedMotion = String(settings.reducedMotion);
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MODES_STORAGE_KEY, JSON.stringify(modes));
    } catch {
      // Ignore storage quota errors
    }
  }, [modes]);

  const setSession = useCallback((nextUser: User | null, token: string | null) => {
    setAuthToken(token);
    setUser(nextUser);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.signOut();
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    announce('Signed out of SignBridge local session.');
  }, [announce]);

  const toggleMode = useCallback(
    (mode: AccessibilityModeKey) => {
      setModes((prev) => {
        const next = toggleAccessibilityMode(prev, mode);
        const labelMap: Record<AccessibilityModeKey, string> = {
          standard: 'Standard mode',
          isl: 'Indian Sign Language panel',
          blind: 'Blind and Low-Vision narration mode',
          aac: 'AAC communication panel',
        };
        announce(`${labelMap[mode]} ${next[mode] ? 'enabled' : 'disabled'}.`);
        return next;
      });
    },
    [announce]
  );

  const updateSettings = useCallback((patch: Partial<AccessibilitySettings>) => {
    setSettings((prev) => sanitizeSettings({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_ACCESSIBILITY_SETTINGS });
    announce('Accessibility settings reset to defaults.');
  }, [announce]);

  const stopSpeech = useCallback(
    (channel?: SpeechChannel) => {
      if (!speechSupported) return;
      if (channel && activeChannelRef.current && activeChannelRef.current !== channel) {
        return;
      }
      window.speechSynthesis.cancel();
      activeChannelRef.current = null;
      setSpeech((prev) => ({
        ...prev,
        speaking: false,
        paused: false,
        activeChannel: null,
        statusNotice: 'Speech stopped.',
      }));
    },
    [speechSupported]
  );

  const speakText = useCallback(
    (
      text: string,
      channel: SpeechChannel,
      options?: { isAutoTriggered?: boolean; rateOverride?: number }
    ): boolean => {
      const clean = text.trim();
      if (!clean) return false;

      if (!speechSupported) {
        setSpeech((prev) => ({
          ...prev,
          statusNotice: 'Browser SpeechSynthesis is unavailable in this browser.',
        }));
        return false;
      }

      const decision = decideSpeechArbitration({
        activeChannel: activeChannelRef.current,
        incomingChannel: channel,
        isAutoTriggered: Boolean(options?.isAutoTriggered),
      });

      if (!decision.allowSpeak) {
        setSpeech((prev) => ({ ...prev, statusNotice: decision.reason }));
        return false;
      }

      if (decision.cancelCurrent) {
        window.speechSynthesis.cancel();
      }

      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = 'en-IN';
      utterance.rate = options?.rateOverride ?? settings.speechRate;

      utterance.onstart = () => {
        activeChannelRef.current = channel;
        setSpeech({
          supported: true,
          speaking: true,
          paused: false,
          activeChannel: channel,
          lastMessage: clean,
          statusNotice:
            channel === 'aac'
              ? `Speaking AAC message: "${clean}"`
              : 'Reading lecture content aloud.',
        });
      };

      utterance.onend = () => {
        if (activeChannelRef.current === channel) {
          activeChannelRef.current = null;
          setSpeech((prev) => ({
            ...prev,
            speaking: false,
            paused: false,
            activeChannel: null,
            statusNotice: 'Finished speaking.',
          }));
        }
      };

      utterance.onerror = () => {
        if (activeChannelRef.current === channel) {
          activeChannelRef.current = null;
          setSpeech((prev) => ({
            ...prev,
            speaking: false,
            paused: false,
            activeChannel: null,
            statusNotice: 'Speech synthesis could not complete in this browser environment.',
          }));
        }
      };

      activeChannelRef.current = channel;
      setSpeech((prev) => ({
        ...prev,
        speaking: true,
        paused: false,
        activeChannel: channel,
        lastMessage: clean,
        statusNotice:
          channel === 'aac'
            ? `Speaking AAC message: "${clean}"`
            : 'Reading lecture content aloud.',
      }));

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        activeChannelRef.current = null;
        return false;
      }
      return true;
    },
    [settings.speechRate, speechSupported]
  );

  const pauseSpeech = useCallback(() => {
    if (!speechSupported) return;
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      setSpeech((prev) => ({ ...prev, paused: true, statusNotice: 'Narration paused.' }));
    }
  }, [speechSupported]);

  const resumeSpeech = useCallback(() => {
    if (!speechSupported) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setSpeech((prev) => ({ ...prev, paused: false, statusNotice: 'Narration resumed.' }));
    }
  }, [speechSupported]);

  // Cancel speech cleanly on unmount
  useEffect(() => {
    return () => {
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speechSupported]);

  return (
    <AppContext.Provider
      value={{
        user,
        setSession,
        signOut,
        health,
        refreshHealth,
        modes,
        toggleMode,
        setModes,
        settings,
        updateSettings,
        resetSettings,
        announcement,
        announce,
        speech,
        speakText,
        pauseSpeech,
        resumeSpeech,
        stopSpeech,
      }}
    >
      {children}
      {/* Screen-reader live announcement region */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
