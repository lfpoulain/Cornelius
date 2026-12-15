import { liveBaseUrlError } from './live-endpoint.js';

export const DEFAULT_LOCALIVE_BASE_URL = 'http://127.0.0.1:8787/v1';

/** Localive résout ces deux identifiants avec ses propres voix Phonon. */
export type LocaliveVoice = 'female' | 'male';

export function isLocaliveVoice(value: unknown): value is LocaliveVoice {
  return value === 'female' || value === 'male';
}

export interface LocaliveInfo {
  voices: { female: string; male: string; default: LocaliveVoice } | null;
  ready: boolean | null;
  brain: string | null;
}

export interface LocaliveSettingsView {
  baseUrl: string;
  voice: LocaliveVoice;
  info: LocaliveInfo | null;
}

export type LocaliveSettings = Pick<LocaliveSettingsView, 'baseUrl' | 'voice'>;

/** Uniquement des messages destinés à l’administration, sans réponse brute du serveur. */
export class LocaliveError extends Error {}

/** Accepte la racine du serveur ou de son proxy, avec ou sans le suffixe /v1. */
export function normalizeLocaliveBaseUrl(value: string): string {
  const error = liveBaseUrlError(value);
  if (error) throw new LocaliveError(error);
  const text = value.trim();
  if (!text) return DEFAULT_LOCALIVE_BASE_URL;
  if (!/^https?:\/\//iu.test(text) || /[?#\\\u0000-\u001f]/u.test(text))
    throw new LocaliveError(
      'Adresse Localive invalide. Indiquez une adresse HTTP ou HTTPS sans paramètres.',
    );
  const url = new URL(text);
  if (url.hostname.replace(/\.+$/u, '') === 'api.openai.com')
    throw new LocaliveError(
      'Indiquez l’adresse de votre serveur Localive. Cette adresse appartient à OpenAI.',
    );
  const path = url.pathname.replace(/\/+$/u, '');
  url.pathname = path.endsWith('/v1') ? path : path + '/v1';
  const normalizedError = liveBaseUrlError(url.href);
  if (normalizedError) throw new LocaliveError(normalizedError);
  return url.href;
}
