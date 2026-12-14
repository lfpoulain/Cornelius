import type { DatabaseSync } from 'node:sqlite';
import {
  ANNOUNCE_MAX_LENGTH_DEFAULT,
  DEFAULT_ANNOUNCE_SETTINGS,
  isAnnounceSettings,
  type AnnounceSettings,
  type AnnounceUsageView,
} from '../shared/announce.js';
import type { VoiceProvider } from '../shared/voice-provider.js';

/**
 * Annonces vocales : désactivées, 200 caractères au plus. Le compte du mois ne garde que le
 * nombre d’annonces et de caractères par fournisseur, jamais le texte.
 */
export const announceMigration = `CREATE TABLE IF NOT EXISTS announce_preferences (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  max_length INTEGER NOT NULL DEFAULT ${ANNOUNCE_MAX_LENGTH_DEFAULT}
    CHECK (max_length BETWEEN 20 AND 500)
) STRICT;
INSERT OR IGNORE INTO announce_preferences (id) VALUES (1);
CREATE TABLE IF NOT EXISTS announce_usage_days (
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  provider TEXT NOT NULL CHECK (provider IN ('openai', 'mistral', 'xai')),
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  characters INTEGER NOT NULL DEFAULT 0 CHECK (characters >= 0),
  PRIMARY KEY (day, provider)
) STRICT;`;

/** Jours gardés : le mois en cours et le précédent suffisent à la carte. */
const KEEP_DAYS = 70;

function dayIn(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

export class AnnounceRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => number = Date.now,
    private readonly timeZone: () => string = () => 'Europe/Paris',
  ) {}

  get(): AnnounceSettings {
    const row = this.db
      .prepare('SELECT enabled, max_length FROM announce_preferences WHERE id = 1')
      .get();
    if (!row) return { ...DEFAULT_ANNOUNCE_SETTINGS };
    return { enabled: row.enabled === 1, maxLength: Number(row.max_length) };
  }

  set(settings: AnnounceSettings): AnnounceSettings {
    if (!isAnnounceSettings(settings)) throw new Error('Réglage des annonces invalide.');
    this.db
      .prepare('UPDATE announce_preferences SET enabled = ?, max_length = ? WHERE id = 1')
      .run(Number(settings.enabled), settings.maxLength);
    return this.get();
  }

  /** Une annonce lue : comptée le jour de sa lecture, chez son fournisseur. */
  add(provider: VoiceProvider, characters: number): void {
    const day = dayIn(this.now(), this.timeZone());
    this.db
      .prepare(
        `INSERT INTO announce_usage_days (day, provider, count, characters) VALUES (?, ?, 1, ?)
        ON CONFLICT (day, provider) DO UPDATE SET count = count + 1,
        characters = characters + excluded.characters`,
      )
      .run(day, provider, Math.max(0, Math.round(characters)));
    const oldest = dayIn(this.now() - KEEP_DAYS * 86_400_000, this.timeZone());
    this.db.prepare('DELETE FROM announce_usage_days WHERE day < ?').run(oldest);
  }

  usage(provider: VoiceProvider): AnnounceUsageView {
    const month = dayIn(this.now(), this.timeZone()).slice(0, 7);
    const [year, monthNumber] = month.split('-').map(Number) as [number, number];
    const previous =
      monthNumber === 1 ? `${year - 1}-12` : `${year}-${String(monthNumber - 1).padStart(2, '0')}`;
    const total = (prefix: string) => {
      const row = this.db
        .prepare(
          `SELECT COALESCE(SUM(count), 0) AS count, COALESCE(SUM(characters), 0) AS characters
          FROM announce_usage_days WHERE provider = ? AND day LIKE ?`,
        )
        .get(provider, prefix + '-%');
      return { count: Number(row?.count ?? 0), characters: Number(row?.characters ?? 0) };
    };
    return { month: total(month), previousMonth: total(previous) };
  }
}
