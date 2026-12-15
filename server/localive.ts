import {
  isLocaliveVoice,
  LocaliveError,
  type LocaliveInfo,
  normalizeLocaliveBaseUrl,
} from '../shared/localive.js';

const maxBytes = 64 * 1024;
const notLocalive = 'Ce serveur ne se présente pas comme Localive. Vérifiez son adresse.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readJson(
  url: string,
  key: string | undefined,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(url, {
      headers: key ? { Authorization: 'Bearer ' + key } : {},
      signal: AbortSignal.any([signal, timeout]),
      redirect: 'manual',
    });
    const reader = response.body?.getReader();
    try {
      if (response.status === 401 || response.status === 403)
        throw new LocaliveError(
          'Accès refusé (HTTP ' +
            response.status +
            '). ' +
            (key ? 'Vérifiez le jeton Localive.' : 'Ajoutez le jeton Localive.'),
        );
      if (response.status >= 300 && response.status < 400)
        throw new LocaliveError('Redirection refusée. Utilisez l’adresse finale de Localive.');
      if (response.status >= 500 || response.status === 429)
        throw new LocaliveError(
          'Serveur indisponible (HTTP ' + response.status + '). Réessayez dans quelques instants.',
        );
      if (!response.ok || !reader) throw new LocaliveError(notLocalive);
      if (Number(response.headers.get('content-length')) > maxBytes)
        throw new LocaliveError('Réponse de Localive trop volumineuse.');
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) throw new LocaliveError('Réponse de Localive trop volumineuse.');
        chunks.push(value);
      }
      return JSON.parse(Buffer.concat(chunks, size).toString('utf8')) as unknown;
    } finally {
      await reader?.cancel().catch(() => {});
    }
  } catch (error) {
    if (signal.aborted) throw new LocaliveError('Vérification de Localive annulée.');
    if (timeout.aborted)
      throw new LocaliveError('Le serveur Localive met trop de temps à répondre.');
    if (error instanceof LocaliveError) throw error;
    if (error instanceof SyntaxError) throw new LocaliveError(notLocalive);
    throw new LocaliveError('Localive est inaccessible. Vérifiez son adresse et son démarrage.');
  }
}

/** Une voix peut être un fichier privé. Seuls les libellés courts rejoignent l’interface. */
function displayLabel(value: unknown, key: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  const label = value.trim();
  if (
    !/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._()’'-]{0,79}$/u.test(label) ||
    /(?:\.safetensors|\.gguf|\bsk-|\bhf_|\bbearer\b)/iu.test(label) ||
    (key && label.includes(key))
  )
    return null;
  return label;
}

/** Détection sans création de session ni accès aux réglages de l’administration Localive. */
export async function inspectLocalive(
  baseUrl: string,
  key: string | undefined,
  signal: AbortSignal,
): Promise<LocaliveInfo> {
  const base = normalizeLocaliveBaseUrl(baseUrl);
  const token = key?.trim();
  const models = await readJson(base + '/models', token, signal, 4000);
  if (
    !isRecord(models) ||
    !Array.isArray(models.data) ||
    !models.data.some((model) => isRecord(model) && model.owned_by === 'localive')
  )
    throw new LocaliveError(notLocalive);

  // Le proxy peut n’exposer que /v1. La route publique /health ne reçoit jamais le jeton.
  const info: LocaliveInfo = { voices: null, ready: null, brain: null };
  let health: unknown;
  try {
    health = await readJson(new URL('health', base).href, undefined, signal, 1500);
  } catch (error) {
    if (signal.aborted) throw error;
    return info;
  }
  if (!isRecord(health)) return info;
  if (typeof health.ready === 'boolean') info.ready = health.ready;
  info.brain = displayLabel(health.brain, token);
  const voices = health.voices;
  if (
    isRecord(voices) &&
    isLocaliveVoice(voices.default) &&
    typeof voices.female === 'string' &&
    typeof voices.male === 'string'
  )
    info.voices = {
      female: displayLabel(voices.female, token) ?? 'Voix personnalisée',
      male: displayLabel(voices.male, token) ?? 'Voix personnalisée',
      default: voices.default,
    };
  return info;
}
