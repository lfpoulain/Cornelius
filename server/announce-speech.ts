import type { VoiceProvider, XaiVoice } from '../shared/voice-provider.js';
import { localiveGender, LOCALIVE_VOICE_BY_GENDER, type LiveVoice } from '../shared/voices.js';

/** Mêmes valeurs que server/voice/{mistral,grok}.ts, sans charger leurs SDK au démarrage. */
const MISTRAL_TTS_MODEL = 'voxtral-mini-tts-3';
const XAI_BASE_URL = 'https://api.x.ai/v1';

/** Son d’une annonce, prêt à être servi au miroir. */
export interface AnnounceAudio {
  body: Buffer;
  type: string;
}

/** Échec lisible : dit à Home Assistant et au journal, sans le texte de l’annonce. */
export class AnnounceSpeechError extends Error {}
export const LOCALIVE_ANNOUNCE_UNAVAILABLE =
  'Localive ne propose pas la synthèse des annonces hors conversation.';

export interface AnnounceSpeechOptions {
  provider: VoiceProvider;
  key: string | undefined;
  /** Serveur Live choisi (OpenAI par défaut, ou un serveur compatible comme Localive). */
  liveBaseUrl: string;
  liveVoice: LiveVoice;
  xaiVoice: XaiVoice;
  fetch?: typeof fetch;
  /** Remplacé en test : synthèse Mistral par le SDK. */
  mistral?: (key: string, text: string) => Promise<Buffer>;
  timeoutMs?: number;
}

/** Voix de la synthèse OpenAI (catalogue `audio/speech`, plus court que celui de GPT-Live). */
const OPENAI_SPEECH_VOICES: readonly string[] = [
  'alloy',
  'ash',
  'ballad',
  'cedar',
  'coral',
  'echo',
  'marin',
  'sage',
  'shimmer',
  'verse',
];

/** La voix choisie pour la conversation si la synthèse la connaît, sinon une voix du même genre. */
export function openaiSpeechVoice(voice: LiveVoice): string {
  return OPENAI_SPEECH_VOICES.includes(voice)
    ? voice
    : LOCALIVE_VOICE_BY_GENDER[localiveGender(voice)];
}

async function mistralSpeech(key: string, text: string): Promise<Buffer> {
  const { Mistral } = await import('@mistralai/mistralai');
  const client = new Mistral({ apiKey: key, timeoutMs: 20_000 });
  const response = await client.audio.speech.complete({
    model: MISTRAL_TTS_MODEL,
    voiceId: 'fr_marie_neutral',
    input: text,
    responseFormat: 'mp3',
  });
  if (!('audioData' in response) || typeof response.audioData !== 'string')
    throw new AnnounceSpeechError('Mistral n’a pas rendu de son.');
  return Buffer.from(response.audioData, 'base64');
}

/**
 * Lit un texte seul avec la voix du fournisseur choisi pour la conversation. Aucun autre
 * fournisseur n’est appelé à sa place : sans clé, ou si le serveur ne sait pas faire, l’annonce
 * est refusée avec une raison claire.
 */
export async function synthesizeAnnouncement(
  text: string,
  options: AnnounceSpeechOptions,
): Promise<AnnounceAudio> {
  const { provider, key } = options;
  if (provider === 'localive') throw new AnnounceSpeechError(LOCALIVE_ANNOUNCE_UNAVAILABLE);
  const http = options.fetch ?? fetch;
  const signal = AbortSignal.timeout(options.timeoutMs ?? 20_000);
  if (!key) throw new AnnounceSpeechError('Clé du fournisseur vocal absente.');
  if (provider === 'mistral') {
    const body = await (options.mistral ?? mistralSpeech)(key, text);
    return { body, type: 'audio/mpeg' };
  }
  if (provider === 'xai') {
    const response = await http(`${XAI_BASE_URL}/tts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        voice_id: options.xaiVoice,
        language: 'fr',
        output_format: { codec: 'mp3', sample_rate: 24000, bit_rate: 128000 },
      }),
      signal,
    });
    if (!response.ok)
      throw new AnnounceSpeechError(`Synthèse xAI refusée (HTTP ${response.status}).`);
    return { body: Buffer.from(await response.arrayBuffer()), type: 'audio/mpeg' };
  }
  // OpenAI, ou le serveur compatible choisi à sa place : jamais OpenAI en cachette.
  const base = options.liveBaseUrl.replace(/\/+$/u, '');
  const response = await http(`${base}/audio/speech`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4o-mini-tts',
      voice: openaiSpeechVoice(options.liveVoice),
      input: text,
      instructions: 'Parle en français, d’un ton naturel et posé.',
      response_format: 'mp3',
    }),
    signal,
  });
  if (response.status === 404 || response.status === 405 || response.status === 501)
    throw new AnnounceSpeechError('Le serveur Live choisi ne sait pas lire un texte seul.');
  if (!response.ok) throw new AnnounceSpeechError(`Synthèse refusée (HTTP ${response.status}).`);
  const type = response.headers.get('content-type')?.split(';')[0]?.trim() || 'audio/mpeg';
  if (!type.startsWith('audio/'))
    throw new AnnounceSpeechError('Le serveur Live choisi ne sait pas lire un texte seul.');
  return { body: Buffer.from(await response.arrayBuffer()), type };
}
