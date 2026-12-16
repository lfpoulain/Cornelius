import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pythonCommand } from './python.js';
import {
  VISION_MODEL,
  type ModelDownload,
  type VisionDevice,
  type VisionModel,
} from '../shared/types.js';

interface ManifestModel {
  id?: VisionModel;
  name: string;
  shared?: { name: string }[];
  files?: { name: string }[];
  gpuFiles?: { name: string }[];
}
export type ModelLauncher = (model: VisionModel, device: VisionDevice) => ChildProcess;

/** One installer at a time. The Python CLI owns hashes, temporary files and pinned URLs. */
export class ModelDownloads {
  private process: ChildProcess | null = null;
  private readonly model: ManifestModel;
  private stopped = false;
  private device: VisionDevice = 'auto';
  private automaticDevice: VisionDevice = 'auto';
  private state: ModelDownload;
  constructor(
    private readonly changed: () => void,
    private readonly installed: () => void,
    private readonly root = resolve('.'),
    private readonly launch: ModelLauncher = (model, device) => {
      return spawn(
        // Le téléchargeur interroge ONNX Runtime : l’environnement de la perception d’abord.
        pythonCommand(root),
        [
          join(root, 'perception/download_models.py'),
          '--model',
          model,
          '--device',
          device,
          '--vision-only',
          '--json',
        ],
        {
          cwd: root,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, PYTHONUTF8: '1' },
        },
      );
    },
  ) {
    const manifest = JSON.parse(
      readFileSync(join(root, 'perception/models.json'), 'utf8'),
    ) as ManifestModel[];
    const model = manifest.find((entry) => entry.id === VISION_MODEL);
    if (!model?.files?.length || !model.gpuFiles?.length)
      throw new Error('Modèle de vision introuvable ou incomplet dans perception/models.json.');
    this.model = model;
    this.state = this.inspect();
  }

  private inspect(): ModelDownload {
    const { name, shared = [], files = [], gpuFiles = [] } = this.model;
    const variants = [
      { variant: 'gpu' as const, files: [...shared, ...gpuFiles] },
      { variant: 'cpu' as const, files: [...shared, ...files] },
    ].filter(({ variant }) =>
      this.device === 'auto'
        ? variant === 'cpu' || this.automaticDevice !== 'cpu'
        : this.device === variant,
    );
    const installed = variants.find((candidate) =>
      candidate.files.every((file) => {
        try {
          return statSync(join(this.root, 'models', name, file.name)).size > 0;
        } catch {
          return false;
        }
      }),
    );
    return {
      state: installed ? 'present' : 'missing',
      file: null,
      completed: 0,
      files: (installed ?? variants[0]!).files.length,
      received: 0,
      total: null,
      error: null,
      variant: installed?.variant ?? null,
    };
  }
  snapshot(): Record<VisionModel, ModelDownload> {
    return { [VISION_MODEL]: { ...this.state } };
  }
  isInstalled() {
    return this.state.state === 'present' || this.state.state === 'ready';
  }
  /** En automatique, le worker peut utiliser les fichiers CPU sur un GPU, jamais l’inverse. */
  setAutomaticDevice(device: VisionDevice) {
    if (device === this.automaticDevice) return;
    this.automaticDevice = device;
    if (this.device !== 'auto' || this.process) return;
    const inspected = this.inspect();
    if (this.state.state !== 'ready' || this.state.variant !== inspected.variant)
      this.state = inspected;
  }
  /** Changer de calcul ne vaut pas accord pour télécharger les poids de l’autre version. */
  setDevice(device: VisionDevice) {
    if (device === this.device) return;
    if (this.process)
      throw new Error('Une installation est en cours. Attendez sa fin avant de changer de calcul.');
    this.device = device;
    this.state = this.inspect();
  }
  ensure() {
    if (this.stopped) throw new Error('Le serveur est en cours d’arrêt.');
    if (this.process) return;
    // « Vérifier les fichiers » porte sur la variante utilisée, même après un changement
    // de machine. Le passage de q4 à fp16 nécessite de choisir explicitement le GPU.
    const target =
      this.device === 'auto' ? (this.state.variant ?? this.automaticDevice) : this.device;
    this.state = {
      ...this.state,
      state: 'checking',
      file: null,
      completed: 0,
      received: 0,
      total: null,
      error: null,
      variant: target === 'auto' ? null : target,
    };
    this.changed();
    let child: ChildProcess;
    try {
      child = this.launch(VISION_MODEL, target);
    } catch (error) {
      this.finish(String(error));
      return;
    }
    this.process = child;
    let stderr = '';
    let ready = false;
    const lines = child.stdout ? createInterface({ input: child.stdout }) : null;
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + String(chunk)).slice(-1200);
    });
    lines?.on('line', (line) => {
      if (this.stopped || this.process !== child) return;
      try {
        const event = JSON.parse(line) as Partial<ModelDownload>;
        if (!['checking', 'downloading', 'ready'].includes(event.state ?? '')) return;
        if (event.state === 'ready') {
          ready = true;
          return;
        }
        const number = (value: unknown, fallback: number) =>
          typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
        this.state = {
          ...this.state,
          state: event.state!,
          file: typeof event.file === 'string' ? event.file.slice(0, 180) : null,
          completed: number(event.completed, 0),
          files: number(event.files, this.state.files),
          received: number(event.received, 0),
          total: event.total == null ? null : number(event.total, 0),
          variant:
            event.variant === 'cpu' || event.variant === 'gpu' ? event.variant : this.state.variant,
        };
        this.changed();
      } catch {
        /* Non-protocol output cannot change the installation state. */
      }
    });
    child.once('error', (error) => {
      lines?.close();
      if (this.process !== child) return;
      this.finish('Impossible de lancer Python : ' + error.message);
    });
    child.once('close', (code) => {
      lines?.close();
      if (this.process !== child) return;
      this.finish(
        code === 0 && ready
          ? null
          : stderr.trim() ||
              'Installation interrompue. Réessayez ; les fichiers vérifiés seront conservés.',
      );
    });
  }
  private finish(error: string | null) {
    if (this.stopped) return;
    this.process = null;
    this.state = {
      ...this.state,
      state: error ? 'failed' : 'ready',
      error: error?.slice(0, 600) ?? null,
      file: null,
    };
    // Le service caméra a pu se connecter pendant une installation lancée hors ligne.
    if (
      !error &&
      this.device === 'auto' &&
      this.automaticDevice === 'cpu' &&
      this.state.variant === 'gpu'
    )
      this.state = this.inspect();
    if (this.isInstalled()) this.installed();
    this.changed();
  }
  dispose() {
    this.stopped = true;
    this.process?.kill();
    this.process = null;
  }
}
