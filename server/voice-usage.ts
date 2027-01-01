import type { DatabaseSync } from 'node:sqlite';
import { isVoiceProvider } from '../shared/voice-provider.js';
import type { VoiceProvider, VoiceUsagePeriod, VoiceUsageView } from '../shared/voice-usage.js';

/**
 * Temps de conversation par jour du foyer et par fournisseur vocal (rejouable). Le fournisseur
 * est gardé pour ne jamais mélanger deux facturations dans l’historique.
 */
export const voiceUsageMigration = `CREATE TABLE IF NOT EXISTS voice_usage_days (
    day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    provider TEXT NOT NULL CHECK (provider IN ('openai', 'mistral')),
    seconds INTEGER NOT NULL DEFAULT 0 CHECK (seconds >= 0),
    sessions INTEGER NOT NULL DEFAULT 0 CHECK (sessions >= 0),
    PRIMARY KEY (day, provider)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS voice_usage_price (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    per_minute REAL CHECK (per_minute IS NULL OR (per_minute >= 0 AND per_minute <= 10)),
    currency TEXT NOT NULL DEFAULT '$' CHECK (currency IN ('$', '€'))
  ) STRICT;
  INSERT OR IGNORE INTO voice_usage_price (id) VALUES (1);`;

/** Jours gardés : le mois précédent doit rester complet. */
const KEEP_DAYS = 70;

/**
 * Premier tarif à la minute, celui de Mistral. Grok a son propre tarif. GPT Live 1.1 facture
 * à la seconde, avec deux tarifs (activité et attente) et les outils à part. La durée totale
 * ne permet donc pas d’en estimer le coût. Localive est aussi compté sans estimation.
 */
export const METERED_PROVIDER: VoiceProvider = 'mistral';

/**
 * Mesures du contrôleur → temps de conversation : chaque conversation devenue prête chez le
 * fournisseur, à sa clôture. Une écriture qui échoue est signalée sans rien interrompre.
 */
export function voiceUsageMeasure(
  usage: Pick<VoiceUsage, 'add'>,
  provider: () => VoiceProvider,
  onError: (error: unknown) => void,
): (name: string, details: Record<string, unknown>) => void {
  return (name, details) => {
    if (name !== 'cloture' || details.ready !== true || typeof details.seconds !== 'number') return;
    try {
      usage.add(details.seconds, provider());
    } catch (error) {
      onError(error);
    }
  };
}

/** Jour « AAAA-MM-JJ » de cet instant, dans le fuseau du foyer. */
export function dayIn(ms: number, timeZone: string): string {
  // en-CA écrit AAAA-MM-JJ.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

/**
 * Minutes de conversation par fournisseur. Seuls les tarifs renseignés pour Mistral et Grok
 * donnent lieu à une estimation.
 */
export class VoiceUsage {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => number,
    private readonly timeZone: () => string,
    private readonly provider: () => VoiceProvider = () => 'openai',
  ) {}

  /** Une conversation fermée, comptée le jour de sa fermeture, chez son fournisseur. */
  add(seconds: number, provider: VoiceProvider): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    if (!isVoiceProvider(provider)) return;
    const day = dayIn(this.now(), this.timeZone());
    this.db
      .prepare(
        `INSERT INTO voice_usage_days (day, provider, seconds, sessions) VALUES (?, ?, ?, 1)
        ON CONFLICT (day, provider) DO UPDATE SET seconds = seconds + excluded.seconds,
        sessions = sessions + 1`,
      )
      .run(day, provider, Math.ceil(seconds));
    const oldest = dayIn(this.now() - KEEP_DAYS * 86_400_000, this.timeZone());
    this.db.prepare('DELETE FROM voice_usage_days WHERE day < ?').run(oldest);
  }

  setPrice(perMinute: number | null, currency: '$' | '€', xaiPerMinute?: number | null): void {
    this.db
      .prepare('UPDATE voice_usage_price SET per_minute = ?, currency = ? WHERE id = 1')
      .run(perMinute, currency);
    if (xaiPerMinute !== undefined)
      this.db
        .prepare('UPDATE xai_voice_preferences SET per_minute = ? WHERE id = 1')
        .run(xaiPerMinute);
  }

  view(): VoiceUsageView {
    const today = dayIn(this.now(), this.timeZone());
    const month = today.slice(0, 7);
    const [year, monthNumber] = month.split('-').map(Number) as [number, number];
    const previous =
      monthNumber === 1 ? `${year - 1}-12` : `${year}-${String(monthNumber - 1).padStart(2, '0')}`;
    const price = this.db
      .prepare(
        `SELECT p.per_minute, p.currency, x.per_minute AS xai_per_minute FROM voice_usage_price p
        LEFT JOIN xai_voice_preferences x ON x.id = 1 WHERE p.id = 1`,
      )
      .get();
    const perMinute = price?.per_minute == null ? null : Number(price.per_minute);
    const xaiPerMinute = price?.xai_per_minute == null ? null : Number(price.xai_per_minute);
    const costOf = (seconds: number, rate: number | null) =>
      rate === null ? null : Math.round((seconds / 60) * rate * 100) / 100;
    const currency = price?.currency === '€' ? '€' : '$';
    const period = (where: string, value: string): VoiceUsagePeriod => {
      const row = this.db
        .prepare(
          `SELECT COALESCE(SUM(seconds), 0) AS seconds, COALESCE(SUM(sessions), 0) AS sessions,
          COALESCE(SUM(CASE WHEN provider = ? THEN seconds END), 0) AS metered,
          COALESCE(SUM(CASE WHEN provider = 'xai' THEN seconds END), 0) AS xai
          FROM voice_usage_days WHERE ${where}`,
        )
        .get(METERED_PROVIDER, value);
      const meteredSeconds = Number(row?.metered ?? 0);
      const xaiSeconds = Number(row?.xai ?? 0);
      return {
        seconds: Number(row?.seconds ?? 0),
        sessions: Number(row?.sessions ?? 0),
        meteredSeconds,
        cost: costOf(meteredSeconds, perMinute),
        xaiSeconds,
        xaiCost: costOf(xaiSeconds, xaiPerMinute),
      };
    };
    return {
      today: period('day = ?', today),
      month: period('substr(day, 1, 7) = ?', month),
      previousMonth: period('substr(day, 1, 7) = ?', previous),
      perMinute,
      xaiPerMinute,
      currency,
      provider: this.provider(),
      meteredProvider: METERED_PROVIDER,
    };
  }
}
