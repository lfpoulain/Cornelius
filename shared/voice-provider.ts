export const VOICE_PROVIDERS = ['openai', 'mistral', 'xai', 'localive'] as const;
export type VoiceProvider = (typeof VOICE_PROVIDERS)[number];

const providers = {
  openai: { name: 'OpenAI', label: 'OpenAI · GPT Live', key: 'OPENAI_API_KEY' },
  mistral: { name: 'Mistral', label: 'Mistral · Voxtral 3', key: 'MISTRAL_API_KEY' },
  xai: { name: 'xAI', label: 'xAI · Grok Voice', key: 'XAI_API_KEY' },
  localive: { name: 'Localive', label: 'Localive', key: 'LOCALIVE_API_KEY' },
} as const satisfies Record<VoiceProvider, { name: string; label: string; key: string }>;

export const voiceProviderLabel = (provider: VoiceProvider) => providers[provider].label;
/** Nom court du fournisseur, pour les messages (« Clé xAI absente »). */
export const voiceProviderName = (provider: VoiceProvider) => providers[provider].name;
/** Variable de la clé du fournisseur vocal. */
export const voiceProviderKey = (provider: VoiceProvider) => providers[provider].key;
export const voiceProviderRequiresKey = (provider: VoiceProvider) => provider !== 'localive';
/** Le miroir parle en WebRTC aux serveurs Live et en PCM au relais Mistral ou xAI. */
export const usesLiveProtocol = (provider: VoiceProvider) =>
  provider === 'openai' || provider === 'localive';

/** Localive parle aussi le protocole Live, mais son modèle appelle lui-même les outils. */
export const usesDelegation = (provider: VoiceProvider) => provider === 'openai';

export function isVoiceProvider(value: unknown): value is VoiceProvider {
  return VOICE_PROVIDERS.some((provider) => provider === value);
}

/** Voix de Grok Voice (xAI) proposées dans l'administration, avec leur style annoncé par xAI. */
export const XAI_VOICES = [
  { id: 'eve', label: 'Eve · féminine, énergique' },
  { id: 'ara', label: 'Ara · féminine, chaleureuse' },
  { id: 'sal', label: 'Sal · neutre, posée' },
  { id: 'rex', label: 'Rex · masculine, assurée' },
  { id: 'leo', label: 'Leo · masculine, grave' },
] as const;
export type XaiVoice = (typeof XAI_VOICES)[number]['id'];
export const DEFAULT_XAI_VOICE: XaiVoice = 'eve';
export function isXaiVoice(value: unknown): value is XaiVoice {
  return XAI_VOICES.some((voice) => voice.id === value);
}
