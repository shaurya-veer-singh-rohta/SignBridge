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

// Keep auth token strictly in JS memory (never localStorage or sessionStorage)
let memoryAuthToken: string | null = null;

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
  const res = await fetch(url, {
    ...init,
    headers: buildHeaders(
      init?.headers ? (init.headers as Record<string, string>) : undefined
    ),
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errObj = data as { error?: string; detail?: string } | null;
    const message =
      errObj?.error || errObj?.detail || `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return data as T;
}

export const api = {
  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/api/health');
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

  listLectures(): Promise<{ lectures: Lecture[] }> {
    return requestJson('/api/lectures');
  },

  getLecture(id: string): Promise<{ lecture: Lecture }> {
    return requestJson(`/api/lectures/${encodeURIComponent(id)}`);
  },

  deleteLecture(id: string): Promise<{ ok: boolean; deletedId: string }> {
    return requestJson(`/api/lectures/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  uploadLecture(
    formData: FormData,
    onProgress?: (percent: number) => void
  ): Promise<{ lecture: Lecture }> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/lectures/upload', true);
      if (memoryAuthToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${memoryAuthToken}`);
      }

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };

      xhr.onload = () => {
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
        reject(new Error('Network error during lecture upload.'));
      };

      xhr.send(formData);
    });
  },

  triggerTranscription(
    lectureId: string
  ): Promise<{ lectureId: string; status: string; message: string }> {
    return requestJson(`/api/lectures/${encodeURIComponent(lectureId)}/transcribe`, {
      method: 'POST',
    });
  },

  getTranscriptionStatus(lectureId: string): Promise<TranscriptionStatusResponse> {
    return requestJson(
      `/api/lectures/${encodeURIComponent(lectureId)}/transcription/status`
    );
  },

  getTranscription(lectureId: string): Promise<TranscriptionResponse> {
    return requestJson(`/api/lectures/${encodeURIComponent(lectureId)}/transcription`);
  },

  getVideoUrl(lectureId: string): string {
    return `/api/lectures/${encodeURIComponent(lectureId)}/video`;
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

  getActivity(): Promise<{ activities: ActivityLog[] }> {
    return requestJson('/api/activity');
  },

  getIslSequences(): Promise<{
    policy: {
      currentVersion: string;
      supportedLanguages: string[];
      plannedV2Languages: string[];
      unavailableMessage: string;
      prototypeNotice: string;
    };
    sequences: IslSequence[];
  }> {
    return requestJson('/api/isl/sequences');
  },
};
