import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';

export interface GestureModelInfo {
  ready: boolean;
  classes?: string[];
  num_classes?: number;
  architecture?: string;
  error?: string;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: NodeJS.Timeout;
}

class GestureInferenceWorker {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private startupPromise: Promise<GestureModelInfo> | null = null;
  private modelInfo: GestureModelInfo = { ready: false, error: 'Worker not started yet.' };
  private pending = new Map<number, PendingRequest>();
  private nextId = 1;

  private ensureStarted(): Promise<GestureModelInfo> {
    if (this.proc && this.modelInfo.ready) {
      return Promise.resolve(this.modelInfo);
    }
    if (this.startupPromise) {
      return this.startupPromise;
    }

    this.startupPromise = new Promise((resolve) => {
      const pythonBin = process.env.PYTHON_BIN || 'python3';
      const workerScript = path.resolve(process.cwd(), 'gesture_recognition', 'infer_worker.py');
      const modelPath = path.resolve(
        process.cwd(),
        'gesture_recognition',
        'models',
        'isl_gesture_model.joblib'
      );

      const child = spawn(pythonBin, [workerScript, modelPath], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.proc = child;

      const rl = readline.createInterface({ input: child.stdout });
      let resolvedInit = false;

      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          return;
        }

        if (!resolvedInit && 'ready' in parsed) {
          resolvedInit = true;
          this.modelInfo = parsed as unknown as GestureModelInfo;
          resolve(this.modelInfo);
          return;
        }

        const reqId = Number(parsed.id);
        const entry = this.pending.get(reqId);
        if (!entry) return;
        this.pending.delete(reqId);
        clearTimeout(entry.timer);

        if (parsed.ok) {
          entry.resolve(parsed.result);
        } else {
          entry.reject(new Error(String(parsed.error || 'Inference failed')));
        }
      });

      child.on('exit', () => {
        this.proc = null;
        this.startupPromise = null;
        if (!resolvedInit) {
          resolvedInit = true;
          this.modelInfo = {
            ready: false,
            error: 'Gesture inference worker exited before loading model.',
          };
          resolve(this.modelInfo);
        }
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error('Gesture inference worker exited unexpectedly.'));
        }
        this.pending.clear();
      });

      child.on('error', (err) => {
        if (!resolvedInit) {
          resolvedInit = true;
          this.modelInfo = { ready: false, error: err.message };
          resolve(this.modelInfo);
        }
      });
    });

    return this.startupPromise;
  }

  async getInfo(): Promise<GestureModelInfo> {
    return this.ensureStarted();
  }

  async predict(imageDataUrl: string, preview = true): Promise<unknown> {
    const info = await this.ensureStarted();
    if (!info.ready || !this.proc) {
      throw new Error(info.error || 'Trained ISL gesture model is not ready.');
    }

    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Gesture inference timed out.'));
      }, 8000);

      this.pending.set(id, { resolve, reject, timer });
      this.proc!.stdin.write(
        `${JSON.stringify({ id, image: imageDataUrl, preview })}\n`
      );
    });
  }
}

export const gestureWorker = new GestureInferenceWorker();
