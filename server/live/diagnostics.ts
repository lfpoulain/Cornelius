import type { DiagnosticLog } from '../logs.js';

const metricKeys = [
  'asr_ms',
  'endpoint_ms',
  'silence_ms',
  'smart_turn_score',
  'smart_turn_ms',
  'early_ms',
  'first_token_ms',
  'model_first_output_ms',
  'first_sentence_ms',
  'first_audio_ms',
  'audio_ready_latency_ms',
  'tools_pre_ms',
  'tools_ms',
  'selected_tools',
  'available_tools',
  'tools',
  'direct_tool_reply',
];

/** Une conversation appartient au plus à une capture. Les résultats tardifs ne peuvent
 * pas passer dans la capture suivante, même si le diagnostic est réactivé aussitôt. */
export class LiveDiagnostics {
  private readonly calls = new Map<string, { name: string; startedAt: number; turn?: number }>();
  private key: symbol | null = null;
  private turn?: number;
  private explicitTurns = false;
  private lastInputId?: string;
  private answered = false;

  constructor(
    private readonly logs: DiagnosticLog | undefined,
    private readonly interactionId: string | null,
    private readonly now: () => number,
  ) {}

  begin() {
    this.key = this.logs?.debug.current() ?? null;
  }
  get enabled() {
    return !!this.key && this.key === this.logs?.debug.current();
  }
  stop() {
    this.key = null;
    this.calls.clear();
  }
  private record(
    label: string,
    data: Record<string, unknown>,
    level: 'info' | 'warn' | 'error' = 'info',
  ) {
    this.logs?.debug.record(
      this.key,
      label,
      {
        interactionId: this.interactionId,
        turn: this.turn,
        ...data,
      },
      level,
    );
  }

  receive(event: Record<string, unknown>) {
    if (!this.enabled) return;
    // Providers without voice.user_turn may deliver several fragments for the same item.
    if (
      !this.explicitTurns &&
      event.type === 'session.input_transcript.delta' &&
      !event.memory_only
    ) {
      const itemId = typeof event.item_id === 'string' ? event.item_id : undefined;
      if (!this.turn || (itemId ? itemId !== this.lastInputId : this.answered))
        this.turn = (this.turn ?? 0) + 1;
      this.lastInputId = itemId;
      this.answered = false;
    }
    if (event.type === 'session.output_transcript.delta') this.answered = true;
    const turn = typeof event.turn_id === 'number' ? event.turn_id : this.turn;
    switch (event.type) {
      case 'voice.user_turn':
        this.explicitTurns = true;
        this.turn = typeof event.turn_id === 'number' ? event.turn_id : (this.turn ?? 0) + 1;
        this.record('Fin de parole', { silenceMs: event.silence_ms, microphone: event.microphone });
        break;
      case 'session.input_transcript.delta':
      case 'session.output_transcript.delta':
        if (typeof event.delta === 'string' && event.delta)
          this.record(
            event.type === 'session.input_transcript.delta'
              ? 'Demande'
              : event.interjection === true
                ? 'Annonce d’attente'
                : 'Réponse',
            {
              turn,
              itemId: event.item_id,
              message: event.delta,
              startMs: event.start_ms,
              endMs: event.end_ms,
            },
          );
        break;
      case 'voice.state':
        this.record('État de la voix', {
          state: event.state,
          microphone: event.microphone,
          interjection: event.interjection,
        });
        break;
      case 'localive.turn':
        this.record('Mesures Localive', {
          turn,
          ...Object.fromEntries(
            metricKeys
              .filter((k) => typeof event[k] === 'number' || typeof event[k] === 'boolean')
              .map((k) => [k, event[k]]),
          ),
        });
        break;
      case 'voice.interrupted':
        this.record('Lecture interrompue', {});
        break;
      case 'voice.provider_warning':
      case 'error':
        this.record(
          'Signalement du fournisseur',
          { error: event.error },
          event.type === 'error' ? 'error' : 'warn',
        );
        break;
    }
  }

  webSearch(callId: string, item: Record<string, unknown>, started: boolean) {
    if (!this.enabled) return;
    if (started) {
      this.calls.set(callId, { name: 'web_search', startedAt: this.now(), turn: this.turn });
      this.record('Appel d’outil', { callId, name: 'web_search', input: item.action });
    } else {
      this.finishTool(callId, { status: item.status, action: item.action });
    }
  }

  startTool(callId: string, name: string, args: string) {
    if (!this.enabled) return;
    this.calls.set(callId, { name, startedAt: this.now(), turn: this.turn });
    let input: unknown;
    try {
      input = JSON.parse(args);
    } catch {
      input = '[paramètres JSON invalides]';
    }
    this.record('Appel d’outil', { callId, name, input });
  }
  finishTool(callId: string, output: unknown) {
    const call = this.calls.get(callId);
    if (!call) return;
    this.calls.delete(callId);
    const status =
      output && typeof output === 'object' && 'status' in output ? output.status : undefined;
    this.record(
      'Résultat d’outil',
      {
        callId,
        turn: call.turn,
        name: call.name,
        durationMs: this.now() - call.startedAt,
        status,
        output,
      },
      status === 'failed' || status === 'unknown' ? 'warn' : 'info',
    );
  }
}
