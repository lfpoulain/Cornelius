/**
 * Annonces vocales : Home Assistant envoie un texte (POST /api/announce), le miroir le lit avec
 * la voix du fournisseur choisi. Désactivées par défaut.
 */

/** Longueur maximale proposée par défaut, et bornes du réglage. */
export const ANNOUNCE_MAX_LENGTH_DEFAULT = 200;
export const ANNOUNCE_MAX_LENGTH_MIN = 20;
export const ANNOUNCE_MAX_LENGTH_MAX = 500;
/** Source dite au journal (« porte d’entrée », « lave-linge ») : courte, sans le texte. */
export const ANNOUNCE_SOURCE_MAX_LENGTH = 40;
/** Annonces en attente au plus : la plus ancienne part quand une sixième arrive. */
export const ANNOUNCE_QUEUE_MAX = 5;
/** Attente de la fin d’une conversation avant d’abandonner l’annonce. */
export const ANNOUNCE_CONVERSATION_WAIT_MS = 30_000;

export interface AnnounceSettings {
  enabled: boolean;
  maxLength: number;
}

export const DEFAULT_ANNOUNCE_SETTINGS: AnnounceSettings = {
  enabled: false,
  maxLength: ANNOUNCE_MAX_LENGTH_DEFAULT,
};

export function isAnnounceSettings(value: unknown): value is AnnounceSettings {
  if (!value || typeof value !== 'object') return false;
  const { enabled, maxLength } = value as Record<string, unknown>;
  return (
    typeof enabled === 'boolean' &&
    Number.isInteger(maxLength) &&
    (maxLength as number) >= ANNOUNCE_MAX_LENGTH_MIN &&
    (maxLength as number) <= ANNOUNCE_MAX_LENGTH_MAX
  );
}

/** Annonces du mois, comptées à part : la synthèse d’un texte seul est facturée au caractère. */
export interface AnnounceUsageView {
  month: { count: number; characters: number };
  previousMonth: { count: number; characters: number };
}

/** Vue de l’administration. */
export interface AnnounceView extends AnnounceSettings {
  /** Le fournisseur choisi sait lire un texte seul ; sinon, la raison est dite. */
  supported: boolean;
  reason: string | null;
  /** Un jeton CORNELIUS_TRIGGER_TOKEN est configuré : sans lui, les annonces sont refusées. */
  tokenConfigured: boolean;
  usage: AnnounceUsageView;
}

/** Ce que le miroir doit lire, diffusé avec l’état ; jamais le texte. */
export interface AnnounceMirrorState {
  id: string;
}
