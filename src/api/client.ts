import type {
  ActivityLog,
  GeminiAssistResponse,
  GeminiAssistTask,
  HealthResponse,
  IslSequence,
  Lecture,
  TranscriptionResponse,
  TranscriptionStatusResponse,
  User,
} from '../types';
import {
  STATIC_ACTIVITY_LOGS,
  STATIC_HEALTH,
  STATIC_SAMPLE_LECTURES,
  STATIC_TRANSCRIPTS,
  addLocalUploadedLecture,
  getAllStaticLectures,
  getStaticLecture,
  getStaticVideoUrl,
  removeStaticLecture,
} from '../data/staticFallback';

// Keep auth token strictly in JS memory (never localStorage or sessionStorage)
let memoryAuthToken: string | null = null;

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export function staticIslSignImageUrl(
  letter: string,
  source: 'indian' | 'dataset_isl' = 'dataset_isl'
): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}isl_signs/${source}/${encodeURIComponent(letter.toUpperCase())}.jpg`;
}

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  return headers;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), {
    ...init,
    headers: buildHeaders(
      init?.headers ? (init.headers as Record<string, string>) : undefined
    ),
  });

  const text = await res.text();
  let data: unknown = null;
  let parseFailed = false;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      parseFailed = true;
      const looksLikeHtml = /^\s*<!doctype|^\s*<html/i.test(text);
      data = {
        error: looksLikeHtml
          ? `Backend API unavailable (HTTP ${res.status}).`
          : text,
      };
    }
  }

  if (!res.ok || parseFailed) {
    const errObj = data as { error?: string; detail?: string } | null;
    const message =
      errObj?.error || errObj?.detail || `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return data as T;
}

export const api = {
  async getHealth(): Promise<HealthResponse> {
    try {
      return await requestJson<HealthResponse>('/api/health');
    } catch {
      return STATIC_HEALTH;
    }
  },

  signUp(payload: {
    name: string;
    email: string;
    password: string;
    role: User['role'];
    institution: string;
  }): Promise<{ token: string; authMode: string; user: User }> {
    return requestJson('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  signIn(payload: {
    email: string;
    password: string;
  }): Promise<{ token: string; authMode: string; user: User }> {
    return requestJson('/api/auth/signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  signOut(): Promise<{ ok: boolean }> {
    return requestJson('/api/auth/signout', { method: 'POST' });
  },

  getMe(): Promise<{ authMode: string; user: User }> {
    return requestJson('/api/auth/me');
  },

  updateProfile(payload: {
    name: string;
    role: User['role'];
    institution: string;
  }): Promise<{ user: User }> {
    return requestJson('/api/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async listLectures(): Promise<{ lectures: Lecture[] }> {
    try {
      return await requestJson('/api/lectures');
    } catch {
      return { lectures: getAllStaticLectures() };
    }
  },

  async getLecture(id: string): Promise<{ lecture: Lecture }> {
    try {
      return await requestJson(`/api/lectures/${encodeURIComponent(id)}`);
    } catch {
      return { lecture: getStaticLecture(id) };
    }
  },

  async deleteLecture(id: string): Promise<{ ok: boolean; deletedId: string }> {
    try {
      return await requestJson(`/api/lectures/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    } catch {
      removeStaticLecture(id);
      return { ok: true, deletedId: id };
    }
  },

  uploadLecture(
    formData: FormData,
    onProgress?: (percent: number) => void
  ): Promise<{ lecture: Lecture }> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl('/api/lectures/upload'), true);
      if (memoryAuthToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${memoryAuthToken}`);
      }

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };

      const fallbackToLocalBrowserUpload = () => {
        const lecture = addLocalUploadedLecture(formData);
        onProgress?.(100);
        resolve({ lecture });
      };

      xhr.onload = () => {
        if (xhr.status === 404 || xhr.status === 405) {
          fallbackToLocalBrowserUpload();
          return;
        }
        try {
          const parsed = JSON.parse(xhr.responseText || '{}') as {
            lecture?: Lecture;
            error?: string;
            detail?: string;
          };
          if (xhr.status >= 200 && xhr.status < 300 && parsed.lecture) {
            resolve({ lecture: parsed.lecture });
          } else {
            reject(
              new Error(
                parsed.error || parsed.detail || `Upload failed (HTTP ${xhr.status})`
              )
            );
          }
        } catch {
          reject(new Error(`Upload failed (HTTP ${xhr.status})`));
        }
      };

      xhr.onerror = () => {
        if (!API_BASE) {
          fallbackToLocalBrowserUpload();
          return;
        }
        reject(new Error('Network error during lecture upload.'));
      };

      xhr.send(formData);
    });
  },

  async triggerTranscription(
    lectureId: string
  ): Promise<{ lectureId: string; status: string; message: string }> {
    try {
      return await requestJson(`/api/lectures/${encodeURIComponent(lectureId)}/transcribe`, {
        method: 'POST',
      });
    } catch {
      return {
        lectureId,
        status: 'not_started',
        message: 'Automatic Whisper transcription requires the local Express + Python backend.',
      };
    }
  },

  async getTranscriptionStatus(lectureId: string): Promise<TranscriptionStatusResponse> {
    try {
      return await requestJson(
        `/api/lectures/${encodeURIComponent(lectureId)}/transcription/status`
      );
    } catch {
      const lecture = getStaticLecture(lectureId);
      return {
        lectureId: lecture.id,
        status: lecture.transcriptionStatus,
        captionSource: lecture.captionSource,
        audioExtracted: lecture.audioExtracted,
        audioDurationSeconds: lecture.durationSeconds || null,
        whisperModel: lecture.whisperModel,
        error: null,
        segmentCount: lecture.segmentCount ?? 0,
        updatedAt: lecture.updatedAt,
      };
    }
  },

  async getTranscription(lectureId: string): Promise<TranscriptionResponse> {
    try {
      return await requestJson(`/api/lectures/${encodeURIComponent(lectureId)}/transcription`);
    } catch {
      const lecture = getStaticLecture(lectureId);
      const segments = STATIC_TRANSCRIPTS[lecture.id] ?? [];
      return {
        lectureId: lecture.id,
        status: lecture.transcriptionStatus,
        captionSource: lecture.captionSource,
        isSample: lecture.isSample,
        whisperModel: lecture.whisperModel,
        segments,
      };
    }
  },

  getVideoUrl(lectureId: string): string {
    const localUrl = getStaticVideoUrl(lectureId);
    if (localUrl) return localUrl;
    return apiUrl(`/api/lectures/${encodeURIComponent(lectureId)}/video`);
  },

  requestAiAssist(
    lectureId: string,
    payload: { task: GeminiAssistTask; concept?: string }
  ): Promise<GeminiAssistResponse> {
    return requestJson(`/api/lectures/${encodeURIComponent(lectureId)}/ai-assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async getActivity(): Promise<{ activities: ActivityLog[] }> {
    try {
      return await requestJson('/api/activity');
    } catch {
      return { activities: STATIC_ACTIVITY_LOGS };
    }
  },

  async getIslSequences(): Promise<{
    policy: {
      currentVersion: string;
      supportedLanguages: string[];
      plannedV2Languages: string[];
      unavailableMessage: string;
      prototypeNotice: string;
    };
    sequences: IslSequence[];
  }> {
    try {
      return await requestJson('/api/isl/sequences');
    } catch {
      return {
        policy: {
          currentVersion: 'v1',
          supportedLanguages: ['ISL'],
          plannedV2Languages: ['ASL', 'BSL'],
          unavailableMessage: 'ISL sequence unavailable.',
          prototypeNotice: 'Indian Sign Language (ISL) v1 static mode.',
        },
        sequences: [],
      };
    }
  },
};
