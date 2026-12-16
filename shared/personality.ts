export const PERSONALITY_MAX_LENGTH = 4000;
export const PERSONAL_CONTEXT_MAX_LENGTH = 4000;
export const GUIDANCE_MAX_LENGTH = 1200;
export interface ConversationGuidance {
  conversation: string;
  actions: string;
}

/** Un champ vide suit le texte livré avec la version installée. */
export const DEFAULT_GUIDANCE: ConversationGuidance = {
  conversation:
    'Parle en français de France, avec chaleur et concision. Donne la réponse utile dès la première phrase. Si « ça » ou « en » peut désigner deux sujets différents, demande une précision avant d’agir.',
  actions:
    'Appelle directement l’outil utile. Attends son résultat puis donne une seule réponse courte. Si tu as déjà donné l’information, ne la répète pas après l’affichage d’une carte. Explique simplement ce qui manque en cas d’échec.',
};
export interface PersonalityPreferences {
  household: string;
  personal: string;
  /** Repères personnels explicitement configurés, propres au profil actif. */
  personalContext?: string;
  guidance?: ConversationGuidance;
}
export interface PersonalityView extends PersonalityPreferences {
  personalContext: string;
  guidance: ConversationGuidance;
  localive: boolean;
  profileId: string | null;
  prompts: { title: string; content: string }[];
}
