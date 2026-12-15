/** Le texte et les résultats locaux ne partent chez un fournisseur qu'après confirmation. */
export interface HomeAssistantSelectionRequest {
  query: string;
  revision: number;
  ai?: boolean;
  /** Renvoyer ces deux valeurs de l'aperçu local pour un appel IA. */
  provider?: string;
  previewId?: string;
}

export interface HomeAssistantSuggestion {
  id: string;
  name: string;
  aliases: string[];
  reason: string;
  selected: boolean;
}

export interface HomeAssistantSelectionResult {
  suggestions: HomeAssistantSuggestion[];
  /** Fournisseur et modèle disponibles, ou null en l'absence de clé ou si l'IA est bloquée. */
  provider: string | null;
  revision: number;
  previewId: string;
}

export const HOME_ASSISTANT_CANDIDATE_LIMIT = 60;
export const HOME_ASSISTANT_QUERY_LIMIT = 500;
