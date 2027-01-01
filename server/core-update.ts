import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { DiagnosticLog } from './logs.js';
import type { CoreUpdateView } from '../shared/module-store.js';

/**
 * Mise à jour de Cornelius lui-même, pour une installation faite par `git clone`.
 *
 * - Sur `main` (ou un commit détaché), Cornelius suit les versions publiées : le dernier tag
 *   `vX.Y.Z`. Sur une autre branche (`beta`), il suit la branche distante.
 * - Seule une avance rapide est proposée : des modifications locales ou un historique
 *   divergent bloquent la mise à jour, qui ne doit jamais rien écraser.
 * - L'application se fait hors du serveur, par scripts/update.sh ou update.ps1 : ils arrêtent
 *   Cornelius, avancent le dépôt, réinstallent les dépendances si besoin, recompilent et
 *   relancent. En cas d'échec, le dépôt revient au commit de départ.
 *
 * Sous Home Assistant (CORNELIUS_SUPERVISED), c'est le Supervisor qui met à jour l'image.
 */

const run = promisify(execFile);
const shaPattern = /^[0-9a-f]{40}$/u;

/** L'unité de mise à jour doit survivre à l'arrêt de cornelius.service. */
export function linuxUpdateCommand(
  root: string,
  target: string,
  systemd: boolean,
  executable = process.execPath,
  searchPath = process.env.PATH,
): { command: string; args: string[] } {
  const script = posix.join(root, 'scripts', 'update.sh');
  const args = ['--target', target, '--from-server'];
  if (!systemd) return { command: script, args };

  // Avec fnm ou nvm, systemd connaît le chemin absolu de Node mais pas celui de npm.
  // La valeur est écrite en toutes lettres : avant systemd 250 (Debian 11, Ubuntu 22.04),
  // « --setenv=PATH » seul est refusé.
  const directories = new Set([posix.dirname(executable)]);
  for (const directory of (searchPath || '/usr/local/bin:/usr/bin:/bin').split(':')) {
    if (directory) directories.add(directory.replace(/\/+$/u, '') || '/');
  }
  return {
    command: 'systemd-run',
    args: [
      '--user',
      '--collect',
      '--quiet',
      '--wait',
      `--setenv=PATH=${[...directories].join(':')}`,
      `--working-directory=${root}`,
      script,
      ...args,
    ],
  };
}

interface UpdateReceipt {
  stamp: string;
  seconds: boolean;
  result: NonNullable<CoreUpdateView['lastRun']>;
}

interface PendingUpdate {
  startedAt: number;
  target: string;
  previous?: string;
  /** Sous Windows, seul le lanceur PowerShell est un enfant direct du serveur. */
  pid?: number;
}

export interface CoreUpdaterOptions {
  root: string;
  version: string;
  /** Mises à jour gérées par une autre installation (application Home Assistant). */
  externallyManaged: boolean;
  /** Lancé par systemd : le script part dans sa propre unité. */
  systemd: boolean;
  logs?: DiagnosticLog;
  now?: () => number;
  /** Remplaçable dans les tests. */
  git?: (args: string[]) => Promise<string>;
  launch?: (target: string) => void;
}

export class CoreUpdater {
  private view: Omit<CoreUpdateView, 'running' | 'checking'>;
  private checking: Promise<void> | null = null;
  private pending: PendingUpdate | null = null;

  constructor(private readonly options: CoreUpdaterOptions) {
    this.view = {
      supported: false,
      reason: null,
      version: options.version,
      commit: null,
      branch: null,
      channel: null,
      dirty: false,
      checkedAt: null,
      error: null,
      target: null,
      lastRun: null,
    };
    if (options.externallyManaged)
      this.view.reason = 'Cornelius est mis à jour par Home Assistant, avec son application.';
    else if (!options.git && !existsSync(join(options.root, '.git')))
      this.view.reason =
        'Installation sans git : téléchargez la nouvelle version ou réinstallez avec git clone.';
    else this.view.supported = true;
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private async git(args: string[]): Promise<string> {
    if (this.options.git) return this.options.git(args);
    const { stdout } = await run('git', args, {
      cwd: this.options.root,
      timeout: 90_000,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
    });
    return stdout.trim();
  }

  private resultFile(): string {
    return join(this.options.root, 'data', 'run', 'update-result.json');
  }

  private readLastRun(): UpdateReceipt | null {
    try {
      const file = this.resultFile();
      const { mtimeMs } = statSync(file);
      const raw = readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw.replace(/^\uFEFF/u, ''));
      if (typeof parsed?.ok !== 'boolean' || typeof parsed?.message !== 'string') return null;
      const at = Number(parsed.at);
      if (!Number.isSafeInteger(at) || at <= 0 || Number.isNaN(new Date(at).getTime())) return null;
      const seconds = at < 1e12;
      return {
        stamp: `${mtimeMs}:${raw}`,
        seconds,
        result: {
          ok: parsed.ok,
          message: parsed.message.slice(0, 300),
          at: seconds ? at * 1000 : at,
          from: typeof parsed.from === 'string' ? parsed.from : undefined,
          to: typeof parsed.to === 'string' ? parsed.to : undefined,
        },
      };
    } catch {
      return null;
    }
  }

  /** Le script peut échouer avant l’arrêt, ou finir après le démarrage du nouveau serveur. */
  private refreshResult(): void {
    const file = this.readLastRun();
    if (!file) return; // Une écriture incomplète sera relue au prochain passage.
    const { result } = file;
    if (this.pending) {
      const { previous, startedAt, target } = this.pending;
      // Les deux scripts datent à la seconde. La date seule ne suffit pas pour une relance
      // immédiate, notamment pour deux échecs consécutifs vers le même commit.
      const since = file.seconds ? Math.floor(startedAt / 1000) * 1000 : startedAt;
      if (file.stamp === previous || result.at < since || (result.to && result.to !== target))
        return;
      this.pending = null;
      this.view.target = null;
      this.view.checkedAt = null;
      this.view.error = result.ok ? null : result.message;
    } else if (this.view.lastRun && result.at < this.view.lastRun.at) return;
    this.view.lastRun = result;
  }

  status(): CoreUpdateView {
    if (this.pending?.pid) {
      try {
        process.kill(this.pending.pid, 0); // Sonde d’existence, aucun signal envoyé.
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') this.finished();
      }
    }
    this.refreshResult();
    return { ...this.view, running: this.pending !== null, checking: this.checking !== null };
  }

  /** Lit l'état local, puis interroge le dépôt distant (`git fetch`). */
  async check(): Promise<CoreUpdateView> {
    if (!this.view.supported || this.pending) return this.status();
    this.checking ??= this.refresh().finally(() => {
      this.checking = null;
    });
    await this.checking;
    return this.status();
  }

  private async refresh(): Promise<void> {
    try {
      const commit = await this.git(['rev-parse', 'HEAD']);
      const branch = await this.git(['symbolic-ref', '--short', '-q', 'HEAD']).catch(() => '');
      const modified = (await this.git(['status', '--porcelain', '--untracked-files=no']))
        .split('\n')
        .filter(Boolean)
        .map((line) => line.trim().replace(/^\S+\s+/u, ''));
      Object.assign(this.view, {
        commit,
        branch: branch || null,
        dirty: modified.length > 0,
        modified: modified.slice(0, 5),
      });
      await this.git(['fetch', '--quiet', '--tags', '--force', 'origin']);
      let ref: string;
      if (!branch || branch === 'main') {
        this.view.channel = 'stable';
        const tag = (
          await this.git([
            'for-each-ref',
            '--sort=-v:refname',
            '--format=%(refname:short)',
            'refs/tags/v*',
          ])
        )
          .split(/\r?\n/u)
          .find((name) => /^v\d+\.\d+\.\d+$/u.test(name));
        if (!tag) throw new Error('Aucune version publiée (tag vX.Y.Z) dans le dépôt.');
        ref = tag;
      } else {
        this.view.channel = 'branch';
        ref = await this.git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']).catch(
          () => {
            throw new Error(`La branche « ${branch} » ne suit aucune branche distante.`);
          },
        );
      }
      const target = await this.git(['rev-parse', `${ref}^{commit}`]);
      const ancestor = async (a: string, b: string) =>
        this.git(['merge-base', '--is-ancestor', a, b]).then(
          () => true,
          () => false,
        );
      if (target === commit || (await ancestor(target, commit))) {
        this.view.target = null;
      } else if (await ancestor(commit, target)) {
        const count = Number(await this.git(['rev-list', '--count', `${commit}..${target}`]));
        const log = await this.git([
          'log',
          '--format=%H%x09%s',
          '-n',
          '15',
          `${commit}..${target}`,
        ]);
        let version: string | null = null;
        try {
          version = JSON.parse(await this.git(['show', `${target}:package.json`])).version ?? null;
        } catch {
          version = null;
        }
        this.view.target = {
          ref,
          commit: target,
          version,
          count,
          commits: log
            .split('\n')
            .filter(Boolean)
            .map((line) => {
              const [sha = '', ...subject] = line.split('\t');
              return { sha, subject: subject.join('\t') };
            }),
        };
      } else {
        this.view.target = null;
        throw new Error(
          `L’historique local a divergé de ${ref} : mettez à jour à la main (git pull).`,
        );
      }
      this.view.error = null;
    } catch (error) {
      this.view.target = null;
      const message =
        (error as { stderr?: string; message?: string }).stderr?.trim() ||
        (error as Error).message ||
        'Vérification impossible.';
      this.view.error = /could not resolve host|unable to access|Could not read from remote/iu.test(
        message,
      )
        ? 'Dépôt de Cornelius injoignable : vérifiez la connexion.'
        : message.split('\n')[0]!.slice(0, 300);
    }
    this.view.checkedAt = this.now();
  }

  /** Lance la mise à jour vers le commit vérifié ; le serveur s'arrêtera pendant l'opération. */
  async start(expected: string): Promise<void> {
    if (!this.view.supported) throw new Error(this.view.reason ?? 'Mise à jour indisponible.');
    if (this.status().running) throw new Error('Mise à jour déjà en cours.');
    await this.check();
    // Deux administrateurs peuvent avoir partagé la même vérification en parallèle.
    if (this.pending) throw new Error('Mise à jour déjà en cours.');
    const target = this.view.target;
    if (this.view.error) throw new Error(this.view.error);
    if (!target || !shaPattern.test(target.commit)) throw new Error('Cornelius est déjà à jour.');
    if (target.commit !== expected)
      throw new Error('Une version plus récente est apparue : relisez-la avant de mettre à jour.');
    if (this.view.dirty)
      throw new Error(
        'Des fichiers de Cornelius ont été modifiés à la main : la mise à jour les écraserait.',
      );
    this.pending = {
      previous: this.readLastRun()?.stamp,
      startedAt: this.now(),
      target: target.commit,
    };
    this.options.logs?.write('info', 'local', 'Mise à jour de Cornelius lancée', {
      from: this.view.commit,
      to: target.commit,
      version: target.version,
    });
    try {
      (this.options.launch ?? ((commit) => this.launch(commit)))(target.commit);
    } catch (error) {
      this.failed(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }

  /** Script détaché : il survit à l'arrêt du serveur qu'il provoque. */
  private launch(target: string): void {
    const root = resolve(this.options.root);
    const logs = join(root, 'data', 'run', 'logs');
    mkdirSync(logs, { recursive: true });
    if (process.platform === 'win32') {
      // Start-Process détache le script de l'arbre du serveur, que stop.ps1 arrête en entier.
      const script = join(root, 'scripts', 'update.ps1').replace(/'/gu, "''");
      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          `(Start-Process -WindowStyle Hidden -PassThru -ErrorAction Stop -FilePath powershell.exe -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','"${script}"','-Target','${target}','-FromServer').Id`,
        ],
        { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
      );
      this.watch(child, true);
      return;
    }
    const { command, args } = linuxUpdateCommand(root, target, this.options.systemd);
    const output = openSync(join(logs, 'update.log'), 'a');
    try {
      const child = spawn(command, args, {
        cwd: root,
        detached: true,
        stdio: ['ignore', output, output],
      });
      this.watch(child, false);
    } finally {
      closeSync(output);
    }
  }

  private watch(child: ChildProcess, reportsPid: boolean): void {
    const pending = this.pending;
    let output = '';
    if (reportsPid)
      child.stdout?.on('data', (data) => {
        output += data;
      });
    child.once('error', (error) => {
      if (pending === this.pending) this.failed(error);
    });
    child.once('close', (code) => {
      if (!pending || pending !== this.pending) return;
      // Laisser le lanceur PowerShell se terminer pour que stop.ps1 ne tue pas le script.
      const pid = Number(output);
      if (reportsPid && code === 0 && Number.isSafeInteger(pid) && pid > 0) {
        pending.pid = pid;
        return;
      }
      this.finished();
    });
    child.unref();
  }

  private finished(): void {
    this.refreshResult();
    if (this.pending)
      this.failed(new Error('Installation interrompue. Consultez data/run/logs/update.log.'), true);
  }

  private failed(error: Error, interrupted = false): void {
    this.pending = null;
    this.view.target = null;
    this.view.error = interrupted
      ? error.message
      : `Lancement de la mise à jour impossible : ${error.message}`;
    this.options.logs?.write('error', 'local', 'Échec de la mise à jour de Cornelius', { error });
  }
}
