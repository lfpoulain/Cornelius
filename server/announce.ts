import { randomUUID } from 'node:crypto';
import {
  ANNOUNCE_CONVERSATION_WAIT_MS,
  ANNOUNCE_QUEUE_MAX,
  ANNOUNCE_SOURCE_MAX_LENGTH,
  type AnnounceMirrorState,
  type AnnounceSettings,
} from '../shared/announce.js';
import type { VoiceProvider } from '../shared/voice-provider.js';
import type { AnnounceAudio } from './announce-speech.js';
import type { DiagnosticLog } from './logs.js';

/** Raison d’un refus, avec le code HTTP rendu à Home Assistant. */
export interface AnnounceRefusal {
  status: 400 | 403 | 409 | 413 | 503;
  error: string;
}

export interface AnnouncerOptions {
  settings(): AnnounceSettings;
  /** « Bloquer les services IA » : toute annonce est refusée. */
  blocked(): boolean;
  /** Une conversation est ouverte, s’ouvre ou se ferme (miroir ou satellite). */
  conversationActive(): boolean;
  /** Le miroir est là pour lire le son. */
  mirrorConnected(): boolean;
  /** Le fournisseur choisi, et pourquoi il ne peut pas lire un texte seul (null s’il le peut). */
  provider(): { id: VoiceProvider; unsupported: string | null };
  synthesize(text: string): Promise<AnnounceAudio>;
  /** Une synthèse terminée est comptée même si le miroir n’a pas pu lire le son. */
  record?(provider: VoiceProvider, characters: number): void;
  logs?: DiagnosticLog;
  /** Attente de l’accusé de fin du miroir, au-delà de la durée du son (70 s). */
  playbackTimeoutMs?: number;
  waitMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

interface Pending {
  text: string;
  source: string;
}

interface Playing {
  id: string;
  audio: AnnounceAudio;
  source: string;
  provider: VoiceProvider;
  length: number;
  done(outcome: 'ended' | 'error', reason?: string): void;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms).unref?.());

/** Source lisible au journal : courte, une ligne, jamais le texte. */
export function announceSource(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
  return text.slice(0, ANNOUNCE_SOURCE_MAX_LENGTH) || 'home-assistant';
}

/**
 * Annonces vocales : une à la fois, dans l’ordre d’arrivée, cinq en attente au plus. Une
 * annonce ne coupe jamais une conversation : elle attend 30 s qu’elle se termine, puis est
 * abandonnée (noté au journal). Le texte reste en mémoire le temps de la lecture, jamais
 * dans la base ni dans le journal.
 */
export class Announcer {
  private readonly queue: Pending[] = [];
  private running = false;
  private playing: Playing | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: AnnouncerOptions) {
    this.sleep = options.sleep ?? defaultSleep;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed() {
    for (const listener of this.listeners) listener();
  }

  private log(level: 'info' | 'warn' | 'error', event: string, details: Record<string, unknown>) {
    this.options.logs?.write(level, 'annonces', event, details);
  }

  /** Vérifie et met en file. Rend la position dans la file, ou la raison du refus. */
  submit(body: { text?: unknown; source?: unknown }): { position: number } | AnnounceRefusal {
    const settings = this.options.settings();
    if (!settings.enabled)
      return {
        status: 403,
        error:
          'Annonces désactivées. Activez-les dans l’administration : Modules → Home Assistant → Annonces et déclenchement à distance.',
      };
    if (this.options.blocked())
      return { status: 503, error: 'Services IA bloqués : les annonces sont refusées.' };
    const text = typeof body.text === 'string' ? body.text.replace(/\s+/gu, ' ').trim() : '';
    if (!text) return { status: 400, error: 'Texte de l’annonce absent.' };
    if (text.length > settings.maxLength)
      return {
        status: 413,
        error: `Annonce trop longue : ${settings.maxLength} caractères au plus.`,
      };
    const { unsupported } = this.options.provider();
    if (unsupported) return { status: 503, error: unsupported };
    if (!this.options.mirrorConnected())
      return { status: 409, error: 'Le miroir n’est pas ouvert : rien pour lire l’annonce.' };
    const source = announceSource(body.source);
    if (this.queue.length >= ANNOUNCE_QUEUE_MAX) {
      const dropped = this.queue.shift()!;
      this.log('info', 'Annonce abandonnée (file pleine)', { source: dropped.source });
    }
    this.queue.push({ text, source });
    const position = this.queue.length + (this.running ? 1 : 0);
    void this.drain();
    return { position };
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const item = this.queue.shift()!;
        try {
          await this.play(item);
        } catch (error) {
          // Une annonce en échec ne retient pas les suivantes.
          this.log('warn', 'Annonce en échec', { source: item.source, error });
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** L’attente et la synthèse laissent le temps au foyer de changer de réglage ou de partir. */
  private canPlay(item: Pending): boolean {
    if (this.options.conversationActive()) {
      this.log('info', 'Annonce abandonnée (conversation en cours)', {
        source: item.source,
        length: item.text.length,
      });
      return false;
    }
    if (!this.options.settings().enabled || this.options.blocked()) {
      this.log('info', 'Annonce abandonnée (annonces désactivées ou services IA bloqués)', {
        source: item.source,
      });
      return false;
    }
    if (!this.options.mirrorConnected()) {
      this.log('info', 'Annonce abandonnée (miroir fermé)', { source: item.source });
      return false;
    }
    return true;
  }

  private async play(item: Pending) {
    const waitMs = this.options.waitMs ?? ANNOUNCE_CONVERSATION_WAIT_MS;
    let waited = 0;
    while (this.options.conversationActive() && waited < waitMs) {
      await this.sleep(500);
      waited += 500;
    }
    if (!this.canPlay(item)) return;
    const { id: provider, unsupported } = this.options.provider();
    if (unsupported) {
      this.log('warn', 'Annonce refusée', { source: item.source, reason: unsupported });
      return;
    }
    let audio: AnnounceAudio;
    try {
      audio = await this.options.synthesize(item.text);
    } catch (error) {
      this.log('warn', 'Échec de la synthèse de l’annonce', {
        source: item.source,
        provider,
        reason: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    // Le fournisseur a traité le texte, même si les conditions ont changé entre-temps.
    this.options.record?.(provider, item.text.length);
    if (!this.canPlay(item)) return;
    const outcome = await new Promise<{ outcome: 'ended' | 'error'; reason?: string }>(
      (resolve) => {
        const timer = setTimeout(
          () => resolve({ outcome: 'error', reason: 'Le miroir n’a pas fini la lecture.' }),
          this.options.playbackTimeoutMs ?? 70_000,
        );
        timer.unref?.();
        this.playing = {
          id: randomUUID(),
          audio,
          source: item.source,
          provider,
          length: item.text.length,
          done: (result, reason) => {
            clearTimeout(timer);
            resolve({ outcome: result, reason });
          },
        };
        this.changed();
      },
    );
    this.playing = null;
    this.changed();
    if (outcome.outcome === 'ended')
      this.log('info', 'Annonce lue', { source: item.source, provider, length: item.text.length });
    else
      this.log('warn', 'Annonce non lue par le miroir', {
        source: item.source,
        reason: outcome.reason ?? 'inconnue',
      });
  }

  /** Accusé du miroir : fin de lecture ou échec. */
  report(id: string, status: 'ended' | 'error', reason?: string): boolean {
    if (!this.playing || this.playing.id !== id) return false;
    this.playing.done(status, reason?.slice(0, 160));
    return true;
  }

  /** Le son de l’annonce en cours, servi au seul miroir. */
  audio(id: string): AnnounceAudio | null {
    return this.playing?.id === id ? this.playing.audio : null;
  }

  mirrorView(): AnnounceMirrorState | null {
    return this.playing ? { id: this.playing.id } : null;
  }

  /** En attente ou en lecture : lu par les tests et le diagnostic. */
  size(): number {
    return this.queue.length + (this.playing ? 1 : 0);
  }
}
