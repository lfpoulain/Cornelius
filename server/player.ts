import { randomUUID } from 'node:crypto';
import { toolFailure, toolResult, type AddonPlayback, type ToolResult } from '../shared/addons.js';
import {
  PLAYER_DUCK_RATIO,
  PLAYER_VOLUME_DEFAULT,
  PLAYER_VOLUME_MAX,
  PLAYER_VOLUME_STEP,
  type PlayerMirrorState,
} from '../shared/player.js';
import type { DiagnosticLog } from './logs.js';
import { remoteAddressProblem } from './player-stream.js';

export const PLAYER_CONTROL_TOOL = 'player__control';

export const playerControlTool = {
  name: PLAYER_CONTROL_TOOL,
  description:
    'Commander ce qui joue sur le miroir (radio, podcast, son lancé par un module). action : stop pour « arrête la musique », « coupe la radio » ; resume pour « remets la radio », « reprends » (relance la dernière lecture) ; volume pour « plus fort », « moins fort », « mets le son à 4 ». Pour volume : level de 0 à 10 pour une valeur dite, sinon null ; change louder ou quieter, sinon null ; exactement l’un des deux. Pour stop et resume, level et change à null. Redis le niveau renvoyé, sur 10. Sans carte.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['action', 'level', 'change'],
    properties: {
      action: { type: 'string', enum: ['stop', 'resume', 'volume'] },
      level: { anyOf: [{ type: 'integer', minimum: 0, maximum: 10 }, { type: 'null' }] },
      change: { anyOf: [{ type: 'string', enum: ['louder', 'quieter'] }, { type: 'null' }] },
    },
  } as Record<string, unknown>,
};

/** Une demande de lecture, avec le module qui l'a rendue. */
export interface PlayRequest extends AddonPlayback {
  addonId: string;
  instanceRef: string | null;
}

/** Pourquoi une lecture s'arrête, tel que le journal le dit. */
export type StopCause =
  'voix' | 'miroir' | 'déconnexion' | 'administration' | 'nouvelle lecture' | 'fin' | 'erreur';

interface Current {
  id: string;
  request: PlayRequest;
  status: PlayerMirrorState['status'];
  startedAt: number;
  /** Appels d'outil qui attendent l'accusé du miroir. */
  waiters: ((outcome: 'playing' | { error: string }) => void)[];
  /** Enceinte qui joue ; null : le miroir. */
  speaker: PlayerSpeaker | null;
  /** Volume à rétablir, ou lecture de ce volume encore en cours. */
  ducked: number | symbol | null;
  /** Volume propre à l’enceinte, sur 10 : celui du miroir ne bouge pas avec elle. */
  volume: number | null;
}

/** Enceinte de Home Assistant choisie pour une lecture. */
export interface PlayerSpeaker {
  entityId: string;
  room: string;
}

/** Commandes d’enceinte, données par Home Assistant (mêmes règles qu’une commande). */
export interface RemoteSpeakers {
  media(
    entityId: string,
    action:
      | { type: 'play'; url: string; kind: 'live' | 'file' }
      | { type: 'stop' }
      | { type: 'volume'; level: number },
    signal: AbortSignal,
    recognized?: boolean,
  ): Promise<
    { ok: true; volume: number | null } | { ok: false; uncertain: boolean; message: string }
  >;
  mediaVolume(entityId: string, signal: AbortSignal): Promise<number | null>;
}

export interface PlayerOptions {
  /** Enceintes de Home Assistant ; absent : seul le miroir joue. */
  remote?: RemoteSpeakers;
  logs?: DiagnosticLog;
  now?: () => number;
  /** Le miroir est-il là pour jouer ? */
  mirrorConnected: () => boolean;
  /** Délai d'attente de l'accusé du miroir (8 secondes). */
  ackTimeoutMs?: number;
  /**
   * Le module et la source d'une lecture passée sont-ils toujours actifs ? Lu avant de la
   * reprendre ; absent : toujours vrai.
   */
  available?: (request: PlayRequest) => boolean;
}

/** Hôte seul : l'adresse complète d'un flux peut porter un jeton, elle ne va pas au journal. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** Flux HLS : une adresse dont le chemin finit par `.m3u8` (paramètres non compris). */
export function isHlsAddress(url: string): boolean {
  try {
    return /\.m3u8$/iu.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/** Raison d'échec dite par le miroir, ramenée à un texte court et sans adresse. */
function reasonOf(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/https?:\/\/\S+/gu, '…').trim() : '';
  return text.slice(0, 160) || 'Le flux ne répond pas.';
}

/**
 * Le lecteur du miroir : une lecture à la fois, en mémoire. Le miroir lit le flux relayé par
 * le serveur et accuse réception ; arrêt, reprise et volume sont communs à tous les modules.
 */
export class Player {
  private current: Current | null = null;
  private last: PlayRequest | null = null;
  private lastSpeaker: PlayerSpeaker | null = null;
  private volume = PLAYER_VOLUME_DEFAULT;
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;

  constructor(private readonly options: PlayerOptions) {
    this.now = options.now ?? Date.now;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed() {
    for (const listener of this.listeners) listener();
  }

  mirrorView(): PlayerMirrorState | null {
    const current = this.current;
    if (!current) return null;
    return {
      id: current.id,
      title: current.request.title,
      subtitle: current.request.subtitle,
      image: current.request.imageUrl !== null,
      kind: current.request.kind,
      format: isHlsAddress(current.request.url) ? 'hls' : 'direct',
      status: current.status,
      volume: current.volume ?? this.volume,
      room: current.speaker?.room ?? null,
    };
  }

  /** Lecture en cours si `id` est la sienne : seule celle-là est relayée. */
  playing(id: string): PlayRequest | null {
    // Une enceinte lit le flux elle-même : le serveur ne le relaie pas au miroir.
    return this.current?.id === id && !this.current.speaker ? this.current.request : null;
  }

  playingAnything(): boolean {
    return this.current !== null;
  }

  /**
   * Lance une lecture sur le miroir (elle remplace la précédente) et attend que le miroir
   * l'entende : `succeeded` s'il joue, `failed` s'il n'y arrive pas, `unknown` sans réponse.
   */
  async play(
    request: PlayRequest,
    signal?: AbortSignal,
    speaker: PlayerSpeaker | null = null,
    recognized = true,
  ): Promise<ToolResult> {
    if (speaker) return this.playOnSpeaker(request, speaker, signal, recognized);
    if (!this.options.mirrorConnected())
      return toolFailure('Le miroir n’est pas connecté : rien ne peut jouer.', 'unavailable', true);
    if (this.current) this.finish('nouvelle lecture');
    const current: Current = {
      id: randomUUID(),
      request,
      status: 'loading',
      startedAt: this.now(),
      waiters: [],
      speaker: null,
      ducked: null,
      volume: null,
    };
    this.current = current;
    this.last = request;
    this.lastSpeaker = null;
    this.options.logs?.write('info', 'player', 'Lecture demandée', {
      addonId: request.addonId,
      instanceRef: request.instanceRef,
      host: hostOf(request.url),
      kind: request.kind,
    });
    this.changed();
    const outcome = await new Promise<'playing' | { error: string } | 'timeout' | 'aborted'>(
      (resolve) => {
        const timer = setTimeout(() => resolve('timeout'), this.options.ackTimeoutMs ?? 8_000);
        const abort = () => resolve('aborted');
        signal?.addEventListener('abort', abort, { once: true });
        current.waiters.push((value) => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', abort);
          resolve(value);
        });
      },
    );
    const what = request.title;
    if (outcome === 'playing')
      return toolResult('succeeded', `${what} joue sur le miroir.`, {
        result: { title: what, volume: this.volume },
      });
    if (outcome === 'timeout' || outcome === 'aborted')
      return toolResult('unknown', `Lecture de ${what} demandée au miroir, sans confirmation.`, {
        result: { title: what, volume: this.volume },
        error: {
          code: 'timeout',
          message: 'Le miroir n’a pas confirmé la lecture.',
          retryable: true,
        },
      });
    return toolFailure(`${what} ne peut pas être lu : ${outcome.error}`, 'unavailable', true);
  }

  /**
   * Lecture sur une enceinte de Home Assistant : l’adresse du flux part à Home Assistant, et
   * c’est l’enceinte qui la lit. Confirmée par l’état relu de l’enceinte.
   */
  private async playOnSpeaker(
    request: PlayRequest,
    speaker: PlayerSpeaker,
    signal: AbortSignal | undefined,
    recognized: boolean,
  ): Promise<ToolResult> {
    const remote = this.options.remote;
    if (!remote)
      return toolFailure('Les enceintes de Home Assistant ne sont pas disponibles.', 'unavailable');
    // Mêmes règles que le relais du miroir, juste avant l’envoi à Home Assistant : l’enceinte
    // lirait sinon n’importe quelle adresse, réseau local compris. `directUrl` aussi, car il
    // remplace `url` pour un flux HLS.
    for (const address of [request.url, request.directUrl]) {
      const problem = address ? remoteAddressProblem(address) : null;
      if (problem) {
        this.options.logs?.write('warn', 'player', 'Adresse refusée pour une enceinte', {
          addonId: request.addonId,
          host: hostOf(address!),
          entityId: speaker.entityId,
        });
        return toolFailure(problem, 'forbidden');
      }
    }
    // La même enceinte enchaîne : si la voix l’a baissée, son volume d’avant reste à rendre.
    const previous = this.current;
    const same = previous?.speaker?.entityId === speaker.entityId;
    const ducked = same && typeof previous!.ducked === 'number' ? previous!.ducked : null;
    if (previous) this.finish('nouvelle lecture', same);
    const current: Current = {
      id: randomUUID(),
      request,
      status: 'loading',
      startedAt: this.now(),
      waiters: [],
      speaker,
      ducked,
      volume: same ? previous!.volume : null,
    };
    this.current = current;
    this.last = request;
    this.lastSpeaker = speaker;
    this.options.logs?.write('info', 'player', 'Lecture demandée sur une enceinte', {
      addonId: request.addonId,
      instanceRef: request.instanceRef,
      host: hostOf(request.url),
      kind: request.kind,
      entityId: speaker.entityId,
    });
    this.changed();
    const outcome = await remote.media(
      speaker.entityId,
      { type: 'play', url: request.url, kind: request.kind },
      signal ?? new AbortController().signal,
      recognized,
    );
    const where = `dans la pièce « ${speaker.room} »`;
    if (this.current !== current)
      return toolFailure('Lecture remplacée avant d’avoir commencé.', 'cancelled');
    if (outcome.ok) {
      current.status = 'playing';
      const level = typeof current.ducked === 'number' ? current.ducked : outcome.volume;
      if (level !== null) current.volume = Math.round(level * PLAYER_VOLUME_MAX);
      this.changed();
      return toolResult('succeeded', `${request.title} joue ${where}.`, {
        result: {
          title: request.title,
          room: speaker.room,
          volume: current.volume ?? this.volume,
        },
      });
    }
    if (outcome.uncertain) {
      // Peut-être en train de jouer : la lecture reste affichée, sans être confirmée.
      return toolResult(
        'unknown',
        `Lecture de ${request.title} demandée ${where}, sans confirmation.`,
        {
          result: { title: request.title, room: speaker.room },
          error: { code: 'timeout', message: outcome.message, retryable: false },
        },
      );
    }
    this.finish('erreur', true);
    this.restoreVolume(current);
    return toolFailure(
      `${request.title} ne peut pas être lu ${where} : ${outcome.message}`,
      'unavailable',
    );
  }

  /** Raisons de baisser l’enceinte en cours : une conversation, une annonce, ou les deux. */
  private readonly duckReasons = new Set<'conversation' | 'annonce'>();

  /**
   * Conversation ouverte ou fermée : une enceinte qui joue est baissée, puis retrouve son volume
   * d’avant, comme le miroir baisse le sien.
   */
  async conversation(active: boolean): Promise<void> {
    return this.duck('conversation', active);
  }

  /**
   * Annonce lue ou terminée : l’enceinte baisse aussi, comme la radio du miroir. Elle ne
   * retrouve son volume qu’une fois la conversation et l’annonce toutes deux finies.
   */
  async announcement(active: boolean): Promise<void> {
    return this.duck('annonce', active);
  }

  private async duck(reason: 'conversation' | 'annonce', active: boolean): Promise<void> {
    if (active) this.duckReasons.add(reason);
    else this.duckReasons.delete(reason);
    return this.applyDuck(this.duckReasons.size > 0);
  }

  /** « Plus fort » part du volume normal, même si la voix a temporairement baissé le son. */
  stepWhileDucked(entityId: string, direction: 'louder' | 'quieter'): number | null {
    const current = this.current;
    if (current?.speaker?.entityId !== entityId || typeof current.ducked !== 'number') return null;
    const step = PLAYER_VOLUME_STEP / PLAYER_VOLUME_MAX;
    return Math.max(0, Math.min(1, current.ducked + (direction === 'louder' ? step : -step)));
  }

  /** Une consigne explicite confirmée remplace le volume d’avant la conversation. */
  speakerVolumeChanged(entityId: string, level: number): void {
    const current = this.current;
    if (current?.speaker?.entityId !== entityId) return;
    current.ducked = null;
    current.volume = Math.round(level * PLAYER_VOLUME_MAX);
    this.changed();
  }

  /** Rend à une enceinte arrêtée pendant une conversation le volume d’avant la baisse. */
  private restoreVolume(current: Current): void {
    const level = current.ducked;
    current.ducked = null;
    if (!current.speaker || typeof level !== 'number') return;
    void this.options.remote
      ?.media(current.speaker.entityId, { type: 'volume', level }, AbortSignal.timeout(6_000))
      .catch(() => undefined);
  }

  private async applyDuck(active: boolean): Promise<void> {
    const current = this.current;
    const remote = this.options.remote;
    if (!current?.speaker || !remote) return;
    const signal = AbortSignal.timeout(6_000);
    if (active && current.ducked === null) {
      const pending = Symbol();
      current.ducked = pending;
      const volume = await remote.mediaVolume(current.speaker.entityId, signal);
      // Une consigne ou la fin de la conversation a pu annuler la baisse entre-temps.
      if (this.current !== current || current.ducked !== pending) return;
      current.ducked = volume;
      if (volume === null) return;
      await remote.media(
        current.speaker.entityId,
        { type: 'volume', level: volume * PLAYER_DUCK_RATIO },
        signal,
      );
    } else if (!active && current.ducked !== null) {
      const volume = current.ducked;
      current.ducked = null;
      if (typeof volume !== 'number') return;
      await remote.media(current.speaker.entityId, { type: 'volume', level: volume }, signal);
    }
  }

  /** Accusé du miroir pour la lecture `id` ; une lecture remplacée entre-temps est ignorée. */
  report(id: string, status: 'playing' | 'error' | 'ended', reason?: unknown): boolean {
    const current = this.current;
    if (!current || current.id !== id) return false;
    if (status === 'playing') {
      if (current.status !== 'playing') {
        current.status = 'playing';
        this.options.logs?.write('info', 'player', 'Lecture commencée', {
          addonId: current.request.addonId,
          host: hostOf(current.request.url),
          delayMs: this.now() - current.startedAt,
        });
        this.changed();
      }
      this.settle(current, 'playing');
      return true;
    }
    if (status === 'ended') {
      this.finish('fin');
      return true;
    }
    const error = reasonOf(reason);
    this.options.logs?.write('warn', 'player', 'Lecture impossible', {
      addonId: current.request.addonId,
      host: hostOf(current.request.url),
      reason: error,
    });
    this.settle(current, { error });
    this.finish('erreur');
    return true;
  }

  private settle(current: Current, outcome: 'playing' | { error: string }) {
    const waiters = current.waiters.splice(0);
    for (const waiter of waiters) waiter(outcome);
  }

  /** Arrête ce qui joue ; faux si rien ne jouait. */
  stop(cause: StopCause): boolean {
    if (!this.current) return false;
    this.finish(cause);
    return true;
  }

  private finish(cause: StopCause, keepSpeaker = false) {
    const current = this.current;
    if (!current) return;
    this.current = null;
    // L’enceinte s’arrête aussi, sauf si elle enchaîne aussitôt une autre lecture.
    if (current.speaker && !keepSpeaker && this.options.remote)
      void this.options.remote
        .media(current.speaker.entityId, { type: 'stop' }, AbortSignal.timeout(6_000))
        .catch(() => undefined)
        .then(() => this.restoreVolume(current));
    this.settle(current, { error: 'Lecture interrompue.' });
    this.options.logs?.write('info', 'player', 'Lecture arrêtée', {
      addonId: current.request.addonId,
      cause,
      durationMs: this.now() - current.startedAt,
    });
    this.changed();
  }

  /** Outil commun `player__control`, sur le miroir, quel que soit le module qui joue. */
  async control(args: unknown, signal?: AbortSignal, recognized = true): Promise<ToolResult> {
    const input = args && typeof args === 'object' ? (args as Record<string, unknown>) : {};
    const action = input.action;
    if (action === 'stop') {
      const stopping = this.current;
      const title = stopping?.request.title;
      const speaker = stopping?.speaker;
      if (speaker && this.options.remote) {
        // Arrêt confirmé par l’état relu de l’enceinte, comme une commande.
        this.finish('voix', true);
        const outcome = await this.options.remote.media(
          speaker.entityId,
          { type: 'stop' },
          signal ?? AbortSignal.timeout(6_000),
        );
        // Après l’arrêt : rendu plus tôt, le volume ferait entendre un éclat.
        this.restoreVolume(stopping);
        return outcome.ok
          ? toolResult('succeeded', `${title} est arrêté dans la pièce « ${speaker.room} ».`)
          : toolResult('unknown', `Arrêt demandé à l’enceinte : ${outcome.message}`);
      }
      if (!this.stop('voix')) return toolResult('succeeded', 'Rien ne joue sur le miroir.');
      return toolResult('succeeded', `${title} est arrêté.`);
    }
    if (action === 'resume') {
      if (this.current)
        return toolResult('succeeded', `${this.current.request.title} joue déjà.`, {
          result: { volume: this.current.volume ?? this.volume },
        });
      if (!this.last) return toolFailure('Rien à reprendre : aucune lecture récente.', 'not_found');
      // Une source désactivée ou supprimée depuis ne rejoue pas son dernier flux.
      if (this.options.available && !this.options.available(this.last)) {
        this.last = null;
        return toolFailure(
          'Rien à reprendre : la source de la dernière lecture n’est plus active.',
          'not_found',
        );
      }
      return this.play(this.last, signal, this.lastSpeaker, recognized);
    }
    if (action === 'volume') {
      const level = input.level;
      const change = input.change;
      const speaker = this.current?.speaker;
      const from = this.current?.volume ?? this.volume;
      let next: number;
      if (Number.isInteger(level) && (level as number) >= 0 && (level as number) <= 10)
        next = level as number;
      else if (change === 'louder' || change === 'quieter')
        next = from + (change === 'louder' ? PLAYER_VOLUME_STEP : -PLAYER_VOLUME_STEP);
      else
        return toolFailure(
          'Volume : un niveau de 0 à 10, ou plus fort ou moins fort.',
          'invalid_params',
        );
      const volume = Math.min(PLAYER_VOLUME_MAX, Math.max(0, next));
      if (speaker && this.options.remote) {
        const outcome = await this.options.remote.media(
          speaker.entityId,
          { type: 'volume', level: volume / PLAYER_VOLUME_MAX },
          signal ?? AbortSignal.timeout(6_000),
          recognized,
        );
        if (!outcome.ok)
          return outcome.uncertain
            ? toolResult('unknown', `Volume demandé à l’enceinte : ${outcome.message}`, {
                result: { volume },
              })
            : toolFailure(`Volume inchangé : ${outcome.message}`, 'unavailable');
        this.speakerVolumeChanged(speaker.entityId, outcome.volume ?? volume / PLAYER_VOLUME_MAX);
        return toolResult('succeeded', `Volume ${speaker.room} : ${volume} sur 10.`, {
          result: { volume, room: speaker.room },
        });
      }
      this.volume = volume;
      this.changed();
      return toolResult('succeeded', `Volume de la lecture : ${this.volume} sur 10.`, {
        result: { volume: this.volume },
      });
    }
    return toolFailure('Commande de lecture inconnue.', 'invalid_params');
  }
}
