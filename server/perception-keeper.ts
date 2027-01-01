import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DiagnosticLog } from './logs.js';
import { venvPython } from './python.js';

/** La perception se reconnecte seule en quelques secondes : elle a ce temps avant tout contrôle. */
const graceMs = 10_000;
/** Attente après chaque relance qui ne tient pas ; la dernière vaut pour toutes les suivantes. */
const relaunchDelaysMs = [30_000, 120_000, 600_000];
/** Connectée depuis ce temps, la perception est repartie pour de bon. */
const stableMs = 5 * 60_000;
/**
 * En vie mais toujours pas reconnectée au bout de ce temps : ce n'est plus elle (le système a
 * redonné son numéro à un autre programme), ou elle est bloquée pour de bon.
 */
const silentMs = 5 * 60_000;

/** Variable posée par les scripts de lancement : personne d'autre ne surveille cette perception. */
export const KEEP_ALIVE = 'CORNELIUS_KEEP_ALIVE';

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as { code?: string }).code === 'EPERM';
  }
}

/** Relance détachée, comme les scripts : journaux dans data/run/logs, indépendante du serveur. */
function launchPerception(root: string): number | undefined {
  const python = venvPython(root, '.venv');
  if (!existsSync(python)) throw new Error('Environnement Python absent (.venv).');
  const logs = join(root, 'data', 'run', 'logs');
  const files = existsSync(logs)
    ? ['out', 'err'].map((name) => openSync(join(logs, `perception.${name}.log`), 'a'))
    : [];
  const child = spawn(python, [join(root, 'perception', 'worker.py')], {
    cwd: root,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', files[0] ?? 'ignore', files[1] ?? 'ignore'],
    env: { ...process.env, [KEEP_ALIVE]: '1' },
  });
  for (const file of files) closeSync(file);
  // Un échec de lancement ne doit pas devenir une erreur du serveur : le contrôle suivant réessaie.
  child.on('error', () => {});
  child.unref();
  return child.pid;
}

/**
 * Relance la perception quand son processus a disparu. Seulement celle des scripts `start` et
 * `dev` : systemd et l'add-on Home Assistant relancent la leur, et un développeur qui arrête la
 * sienne dans un terminal ne veut pas la voir revenir.
 */
export class PerceptionKeeper {
  private pid: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private connectedAt = 0;
  /** Début de l'attente du processus `pid`. */
  private waitingSince = 0;
  private relaunches = 0;
  private disposed = false;

  constructor(
    private readonly logs?: Pick<DiagnosticLog, 'write'>,
    private readonly now: () => number = Date.now,
    private readonly alive: (pid: number) => boolean = processAlive,
    private readonly launch: () => number | undefined = () => launchPerception(resolve('.')),
  ) {}

  /** `pid` : annoncé par une perception à surveiller ; null pour toutes les autres. */
  connected(pid: number | null): void {
    this.cancel();
    this.pid = pid;
    this.connectedAt = this.now();
  }

  disconnected(): void {
    if (this.pid === null || this.disposed) return;
    if (this.now() - this.connectedAt >= stableMs) this.relaunches = 0;
    this.waitingSince = this.now();
    this.schedule(this.relaunches ? this.backoff() : graceMs);
  }

  private backoff(): number {
    return relaunchDelaysMs[Math.min(this.relaunches, relaunchDelaysMs.length) - 1]!;
  }

  private schedule(delayMs: number): void {
    this.cancel();
    this.timer = setTimeout(() => this.check(), delayMs);
    this.timer.unref?.();
  }

  private check(): void {
    this.timer = null;
    if (this.pid === null || this.disposed) return;
    // Toujours là (chargement des modèles) : elle se reconnectera. Deux perceptions à la fois se
    // chasseraient l'une l'autre sans fin.
    if (this.alive(this.pid) && this.now() - this.waitingSince < silentMs)
      return this.schedule(graceMs);
    const attempt = ++this.relaunches;
    this.waitingSince = this.now();
    try {
      this.pid = this.launch() ?? this.pid;
      this.logs?.write('warn', 'perception', 'Perception arrêtée : relance', { attempt });
    } catch (error) {
      this.logs?.write('error', 'perception', 'Relance de la perception impossible', {
        attempt,
        error,
      });
    }
    this.schedule(this.backoff());
  }

  private cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
  }
}
