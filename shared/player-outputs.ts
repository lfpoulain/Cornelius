/**
 * Sorties du lecteur audio : le miroir (par défaut) ou une enceinte de Home Assistant
 * (`media_player`) cochée dans la sélection, nommée par sa pièce (« cuisine »).
 */
export interface PlayerOutput {
  entityId: string;
  /** Pièce dite à voix haute (« dans la cuisine ») : 1 à 40 caractères, unique. */
  room: string;
}

export interface PlayerOutputSettings {
  outputs: PlayerOutput[];
  /** Pièce jouée sans précision ; `null` : le miroir. */
  defaultRoom: string | null;
}

export const DEFAULT_PLAYER_OUTPUT_SETTINGS: PlayerOutputSettings = {
  outputs: [],
  defaultRoom: null,
};

export const PLAYER_OUTPUTS_MAX = 10;
export const PLAYER_ROOM_MAX_LENGTH = 40;
/** Nom de la sortie miroir dans l’outil de lecture. */
export const MIRROR_ROOM = 'miroir';

/** Vue de l’administration : le réglage et les enceintes cochées dans Home Assistant. */
export interface PlayerOutputsView extends PlayerOutputSettings {
  available: { id: string; name: string }[];
}

/** Pièce comparée sans casse ni accents : « Cuisine » et « cuisine » sont la même. */
export function roomKey(room: string): string {
  return room
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();
}

export function playerOutputsProblem(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'Réglage invalide.';
  const { outputs, defaultRoom } = value as Record<string, unknown>;
  if (!Array.isArray(outputs) || outputs.length > PLAYER_OUTPUTS_MAX)
    return `${PLAYER_OUTPUTS_MAX} enceintes au plus.`;
  const seen = new Set<string>([roomKey(MIRROR_ROOM)]);
  const entities = new Set<string>();
  for (const output of outputs) {
    if (!output || typeof output !== 'object') return 'Enceinte invalide.';
    const { entityId, room } = output as Record<string, unknown>;
    if (typeof entityId !== 'string' || !/^media_player\.[a-z0-9_]+$/u.test(entityId))
      return 'Enceinte invalide.';
    if (typeof room !== 'string' || !room.trim() || room.trim().length > PLAYER_ROOM_MAX_LENGTH)
      return `Pièce : 1 à ${PLAYER_ROOM_MAX_LENGTH} caractères.`;
    const key = roomKey(room);
    if (seen.has(key)) return `La pièce « ${room.trim()} » est déjà prise.`;
    if (entities.has(entityId)) return 'Une enceinte ne sert qu’une fois.';
    seen.add(key);
    entities.add(entityId);
  }
  if (defaultRoom !== null) {
    if (typeof defaultRoom !== 'string') return 'Pièce par défaut invalide.';
    if (
      !(outputs as PlayerOutput[]).some((output) => roomKey(output.room) === roomKey(defaultRoom))
    )
      return 'La pièce par défaut doit être une des enceintes.';
  }
  return null;
}
