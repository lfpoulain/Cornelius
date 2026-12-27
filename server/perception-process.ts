import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DiagnosticLog } from './logs.js';

export interface PerceptionServiceStatus {
  enabled: boolean;
  running: boolean;
  venvAvailable: boolean;
  lastError: string | null;
}

export class PerceptionProcessManager {
  private child: ChildProcess | null = null;
  private enabled = false;
  private lastError: string | null = null;
  private readonly rootDir: string;

  constructor(
    rootDir: string = resolve(process.cwd()),
    private readonly logs?: Pick<DiagnosticLog, 'write'>,
  ) {
    this.rootDir = rootDir;
  }

  private pythonPath(): string {
    return process.platform === 'win32'
      ? join(this.rootDir, '.venv', 'Scripts', 'python.exe')
      : join(this.rootDir, '.venv', 'bin', 'python');
  }

  private workerPath(): string {
    return join(this.rootDir, 'perception', 'worker.py');
  }

  venvAvailable(): boolean {
    return existsSync(this.pythonPath()) && existsSync(this.workerPath());
  }

  status(): PerceptionServiceStatus {
    return {
      enabled: this.enabled,
      running: this.child !== null && this.child.exitCode === null && !this.child.killed,
      venvAvailable: this.venvAvailable(),
      lastError: this.lastError,
    };
  }

  start(): { ok: true; status: PerceptionServiceStatus } | { ok: false; error: string; status: PerceptionServiceStatus } {
    if (this.status().running) {
      this.enabled = true;
      return { ok: true, status: this.status() };
    }
    const py = this.pythonPath();
    const worker = this.workerPath();
    if (!existsSync(py)) {
      this.lastError =
        'Environnement Python (.venv) absent sur ce serveur : installez-le avant d’activer la caméra.';
      this.enabled = false;
      return { ok: false, error: this.lastError, status: this.status() };
    }
    if (!existsSync(worker)) {
      this.lastError = 'Script perception/worker.py introuvable.';
      this.enabled = false;
      return { ok: false, error: this.lastError, status: this.status() };
    }

    this.lastError = null;
    try {
      const child = spawn(py, [worker], {
        cwd: this.rootDir,
        env: { ...process.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.child = child;
      this.enabled = true;
      this.logs?.write('info', 'perception', 'Service caméra (perception) démarré à la demande');

      child.stderr?.on('data', (chunk: Buffer) => {
        const line = chunk.toString('utf-8').trim();
        if (line) this.lastError = line.slice(-240);
      });

      child.on('error', (error) => {
        this.lastError = error.message;
        this.child = null;
        this.enabled = false;
        this.logs?.write('warn', 'perception', 'Impossible de lancer perception/worker.py', {
          error: error.message,
        });
      });

      child.on('exit', (code) => {
        if (this.child === child) this.child = null;
        if (code !== 0 && code !== null && this.enabled) {
          this.logs?.write('warn', 'perception', 'Service perception arrêté avec erreur', { code });
        }
      });

      return { ok: true, status: this.status() };
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.child = null;
      this.enabled = false;
      return { ok: false, error: this.lastError, status: this.status() };
    }
  }

  stop(): PerceptionServiceStatus {
    this.enabled = false;
    this.lastError = null;
    const child = this.child;
    this.child = null;
    if (child && child.exitCode === null && !child.killed) {
      try {
        child.kill('SIGTERM');
        const timer = setTimeout(() => {
          if (child.exitCode === null && !child.killed) {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }
        }, 2_000);
        timer.unref();
      } catch {
        // ignore
      }
      this.logs?.write('info', 'perception', 'Service caméra (perception) arrêté à la demande');
    }
    return this.status();
  }
}
