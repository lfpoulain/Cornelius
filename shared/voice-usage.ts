import type { VoiceProvider } from './voice-provider.js';

export type { VoiceProvider };

/** Temps de conversation d’une période, et son coût estimé si un prix est saisi. */
export interface VoiceUsagePeriod {
  /** Tous fournisseurs confondus. */
  seconds: number;
  sessions: number;
  /** Temps passé avec Mistral, seul à entrer dans ce coût. */
  meteredSeconds: number;
  /** Arrondi au centime, sur meteredSeconds seulement ; null sans prix par minute. */
  cost: number | null;
  /** Temps passé avec Grok Voice (xAI), facturé lui aussi à la minute. */
  xaiSeconds: number;
  /** Coût estimé du temps Grok ; null sans prix par minute pour xAI. */
  xaiCost: number | null;
}

export interface VoiceUsageView {
  today: VoiceUsagePeriod;
  month: VoiceUsagePeriod;
  previousMonth: VoiceUsagePeriod;
  /** Prix par minute de Mistral, ou null sans estimation. */
  perMinute: number | null;
  /** Prix par minute de Grok Voice (xAI) ; null : pas d'estimation. */
  xaiPerMinute: number | null;
  currency: '$' | '€';
  /** Fournisseur vocal choisi aujourd’hui. */
  provider: VoiceProvider;
  /** Fournisseur associé à perMinute (Mistral). */
  meteredProvider: VoiceProvider;
}
