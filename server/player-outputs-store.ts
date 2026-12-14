import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_PLAYER_OUTPUT_SETTINGS,
  playerOutputsProblem,
  type PlayerOutputSettings,
} from '../shared/player-outputs.js';

/** Sorties du lecteur : aucune enceinte, le miroir joue (comportement d’avant). */
export const playerOutputsMigration = `CREATE TABLE IF NOT EXISTS player_output_preferences (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  outputs TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(outputs)),
  default_room TEXT
) STRICT;
INSERT OR IGNORE INTO player_output_preferences (id) VALUES (1);`;

export class PlayerOutputsRepository {
  constructor(private readonly db: DatabaseSync) {}

  get(): PlayerOutputSettings {
    const row = this.db
      .prepare('SELECT outputs, default_room FROM player_output_preferences WHERE id = 1')
      .get();
    if (!row) return structuredClone(DEFAULT_PLAYER_OUTPUT_SETTINGS);
    try {
      const value = {
        outputs: JSON.parse(String(row.outputs)) as unknown,
        defaultRoom: row.default_room === null ? null : String(row.default_room),
      };
      return playerOutputsProblem(value) === null
        ? (value as PlayerOutputSettings)
        : structuredClone(DEFAULT_PLAYER_OUTPUT_SETTINGS);
    } catch {
      return structuredClone(DEFAULT_PLAYER_OUTPUT_SETTINGS);
    }
  }

  set(settings: PlayerOutputSettings): PlayerOutputSettings {
    const problem = playerOutputsProblem(settings);
    if (problem) throw new Error(problem);
    const outputs = settings.outputs.map((output) => ({
      entityId: output.entityId,
      room: output.room.trim(),
    }));
    this.db
      .prepare('UPDATE player_output_preferences SET outputs = ?, default_room = ? WHERE id = 1')
      .run(JSON.stringify(outputs), settings.defaultRoom?.trim() ?? null);
    return this.get();
  }
}
