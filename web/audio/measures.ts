import type { MirrorState, VoiceActivity } from '../../shared/types';

export type ConversationPhase = VoiceActivity['phase'];
export type ConversationMeasureName = 'reponse_latence' | 'interruption';

const AUDIBLE = 0.02;
const ANSWER_TIMEOUT_MS = 10_000;
const INTERRUPTION_TIMEOUT_MS = 5_000;

/** Le fournisseur confirme le tour et la coupure. Le miroir mesure le son réellement joué. */
export class ConversationMeasures {
  private phase: ConversationPhase = 'idle';
  private outputActive = false;
  private awaitingAnswerFrom: number | null = null;
  private interruptionFrom: number | null = null;
  private turn = 0;
  private interruptions = 0;

  constructor(private readonly emit: (name: ConversationMeasureName, durationMs: number) => void) {}

  onPhase(
    phase: ConversationPhase,
    at: number,
    signals?: MirrorState['voiceSignals'],
    provider?: MirrorState['voiceProvider'],
  ): void {
    // Localive, Grok et Mistral signalent les interruptions. En fin normale de lecture le
    // serveur peut déjà réécouter alors que le navigateur joue encore les derniers sons.
    const inferInterruption = !signals && (!provider || provider === 'openai');
    const interrupted = signals
      ? signals.interruptions > this.interruptions
      : inferInterruption && phase === 'listening' && this.phase !== 'listening';
    if (interrupted && this.outputActive) {
      this.interruptionFrom ??= at;
      this.awaitingAnswerFrom = null;
    }

    // Un seul départ par tour Localive, y compris derrière une passerelle compatible.
    // Les phases de l'orbe peuvent alterner plusieurs fois pendant l'exécution d'un outil.
    if (signals && signals.turn > this.turn) {
      this.awaitingAnswerFrom = at - signals.silenceMs;
    } else if (
      provider !== 'localive' &&
      !signals?.turn &&
      this.phase === 'listening' &&
      (phase === 'thinking' || phase === 'speaking')
    ) {
      this.awaitingAnswerFrom = at;
    }
    this.turn = signals?.turn ?? 0;
    this.interruptions = signals?.interruptions ?? 0;
    this.phase = phase;
  }

  sample(output: number, at: number): void {
    if (this.awaitingAnswerFrom !== null && at - this.awaitingAnswerFrom > ANSWER_TIMEOUT_MS)
      this.awaitingAnswerFrom = null;
    if (this.interruptionFrom !== null && at - this.interruptionFrom > INTERRUPTION_TIMEOUT_MS)
      this.interruptionFrom = null;
    const active = output >= AUDIBLE;
    if (active !== this.outputActive) {
      this.outputActive = active;
      if (!active && this.interruptionFrom !== null) {
        this.emit('interruption', at - this.interruptionFrom);
        this.interruptionFrom = null;
      } else if (active && this.awaitingAnswerFrom !== null) {
        this.emit('reponse_latence', at - this.awaitingAnswerFrom);
        this.awaitingAnswerFrom = null;
      }
    }
  }

  reset(signals?: MirrorState['voiceSignals']): void {
    this.phase = 'idle';
    this.outputActive = false;
    this.awaitingAnswerFrom = null;
    this.interruptionFrom = null;
    this.turn = signals?.turn ?? 0;
    this.interruptions = signals?.interruptions ?? 0;
  }
}
