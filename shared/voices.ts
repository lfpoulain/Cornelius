/**
 * Voix intégrées de GPT-Live (catalogue API, qui peut précéder les types du SDK). La voix se choisit
 * avant l’ouverture d’une conversation : un changement compte à la suivante.
 */
export const LIVE_VOICES = [
  'brise',
  'sillage',
  'cedar',
  'marin',
  'alloy',
  'ash',
  'ballad',
  'beacon',
  'bossa',
  'cinder',
  'coral',
  'delta',
  'echo',
  'gleam',
  'meridian',
  'quartz',
  'ripple',
  'sage',
  'shimmer',
  'stone',
  'tempo',
  'verse',
  'vesper',
  'willow',
] as const;
export type LiveVoice = (typeof LIVE_VOICES)[number];

export const DEFAULT_LIVE_VOICE: LiveVoice = 'cedar';

/**
 * Voix françaises du catalogue OpenAI : Brise féminine, Sillage masculine.
 * https://developers.openai.com/api/docs/guides/live-conversations#voice-options
 */
export const FRENCH_VOICES: readonly LiveVoice[] = ['brise', 'sillage'];

export function isLiveVoice(value: unknown): value is LiveVoice {
  return typeof value === 'string' && (LIVE_VOICES as readonly string[]).includes(value);
}

/** Nom affiché : « Cedar ». */
export function voiceLabel(voice: LiveVoice): string {
  return voice.charAt(0).toUpperCase() + voice.slice(1);
}

/**
 * Localive parle avec ses propres voix (Phonon) : il ne retient du nom envoyé que le genre.
 * Ces noms donnent sa voix masculine (réglage voice.male_names de Localive, par défaut),
 * les autres sa voix féminine.
 */
export const LOCALIVE_MALE_VOICES: readonly LiveVoice[] = [
  'ash',
  'ballad',
  'cedar',
  'echo',
  'verse',
  'sillage',
];

/** Nom envoyé à Localive pour chaque genre : celui des voix conseillées en français. */
export const LOCALIVE_VOICE_BY_GENDER = {
  male: 'cedar',
  female: 'marin',
} as const satisfies Record<'male' | 'female', LiveVoice>;

export function localiveGender(voice: LiveVoice): 'male' | 'female' {
  return LOCALIVE_MALE_VOICES.includes(voice) ? 'male' : 'female';
}
