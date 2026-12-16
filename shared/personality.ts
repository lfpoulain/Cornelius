import type { VoiceProvider } from './voice-provider.js';

export const PERSONALITY_MAX_LENGTH = 4000;
export const PERSONAL_CONTEXT_MAX_LENGTH = 4000;
export const GUIDANCE_MAX_LENGTH = 1200;
// Permet de conserver les deux anciens textes, séparés par un retour à la ligne.
export const DIRECT_GUIDANCE_MAX_LENGTH = 2 * GUIDANCE_MAX_LENGTH + 1;
export interface ConversationGuidance {
  conversation: string;
  actions: string;
}
export type HouseholdGuidance = ConversationGuidance | { direct: string };

/** Un champ vide suit le texte livré avec la version installée. */
export const DEFAULT_VOICE_STYLE = 'Parle avec chaleur et concision.';
export const DEFAULT_DIRECT_GUIDANCE =
  'Si plusieurs cibles sont possibles, demande laquelle avant d’agir. Utilise le module adapté à la demande. Attends son résultat avant de confirmer une action. En cas d’échec, indique ce qui manque.';
/** Localive fournit ses propres règles d’appel, de clarification et de confirmation. */
export function defaultDirectGuidance(provider?: VoiceProvider): string {
  return provider === 'localive' ? '' : DEFAULT_DIRECT_GUIDANCE;
}
export const DEFAULT_GUIDANCE: ConversationGuidance = {
  conversation:
    'Commence par la réponse utile. Si « ça » ou « en » peut désigner deux sujets, demande une précision avant de déléguer.',
  actions:
    'Appelle directement l’outil utile. Rends à la voix un résumé court, prêt à dire, avec le résultat en premier. En cas d’échec, indique ce qui manque.',
};
export interface PersonalityPreferences {
  household: string;
  personal: string;
  /** Repères personnels explicitement configurés, propres au profil actif. */
  personalContext?: string;
  guidance?: ConversationGuidance;
  directGuidance?: string;
}
export interface PersonalityView extends Omit<
  PersonalityPreferences,
  'guidance' | 'directGuidance'
> {
  personalContext: string;
  guidance: HouseholdGuidance;
  provider: VoiceProvider;
  profileId: string | null;
  prompts: { title: string; content: string }[];
}
