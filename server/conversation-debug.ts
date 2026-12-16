import type { LogEntry } from '../shared/logs.js';

const lifetime = 15 * 60_000;
const maxBytes = 2 * 1024 * 1024;
const privateField =
  /password|passphrase|mot.?de.?passe|secret|token|authorization|cookie|api.?key|credential|headers|sdp|embedding|base64|^(?:audio|image|video|pcm|wav|bytes|binary|dataUrl|attachment|key)$/i;

/** Separate, short-lived buffer. No file, console, public state or ordinary log export. */
export class ConversationDebug {
  private key: symbol | null = null;
  private deadline: number | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private entries: LogEntry[] = [];
  // Only the last fragment stream for each speaker. Never serialize this buffer.
  #partial = new Map<string, { entry: LogEntry; text: string }>();
  private bytes = 0;
  private stopped?: () => void;

  constructor(
    private readonly nextId: () => number,
    private readonly secrets: () => readonly string[],
  ) {}

  start(onStop: () => void) {
    if (this.current()) return;
    this.key = Symbol();
    this.stopped = onStop;
    this.deadline = Date.now() + lifetime;
    this.timer = setTimeout(() => this.stop(), lifetime);
    this.timer.unref();
  }

  stop() {
    clearTimeout(this.timer);
    this.key = this.deadline = null;
    this.entries = [];
    this.#partial.clear();
    this.bytes = 0;
    const stopped = this.stopped;
    this.stopped = undefined;
    stopped?.();
  }

  current() {
    if (this.deadline !== null && Date.now() >= this.deadline) this.stop();
    return this.key;
  }

  private redact(value: string) {
    let text = value;
    for (const secret of this.secrets()) if (secret) text = text.split(secret).join('[masqué]');
    return text
      .replace(/\bsk-[\w-]+|\bBearer\s+[^\s,"']+|\bBasic\s+[\w+/=]+/gi, '[masqué]')
      .replace(
        /\b(?:api[_ -]?key|access_token|password|token|secret|mot de passe|clé api)["']?\s*(?:[:=]|est)\s*["']?[^\s&,"']+/gi,
        '[masqué]',
      )
      .replace(/(https?:\/\/)[^\s/]+@/gi, '$1[masqué]@')
      .replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/gi, '$1')
      .replace(/data:[^\s,]*,[^\s]+|[\w+/=-]{256,}/gi, '[média]');
  }

  private clean(value: unknown, budget: { left: number }, depth = 0): unknown {
    if (depth > 8 || --budget.left < 0) return '[tronqué]';
    if (typeof value === 'string') {
      const text = this.redact(value.slice(0, 16384));
      return value.length > 16384 ? text + '… [tronqué]' : text;
    }
    if (Array.isArray(value))
      return value.slice(0, 40).map((x) => this.clean(x, budget, depth + 1));
    if (value && typeof value === 'object') {
      if (ArrayBuffer.isView(value)) return '[média]';
      return Object.fromEntries(
        Object.entries(value)
          .slice(0, 60)
          .map(([field, item]) => [
            this.redact(field.slice(0, 128)),
            privateField.test(field) ? '[masqué]' : this.clean(item, budget, depth + 1),
          ]),
      );
    }
    return value;
  }

  record(
    key: symbol | null,
    event: string,
    fields: Record<string, unknown>,
    level: LogEntry['level'] = 'info',
  ) {
    if (!key || key !== this.current()) return;
    const details = this.clean(fields, { left: 300 }) as Record<string, unknown>;
    const entry: LogEntry = {
      id: this.nextId(),
      time: new Date().toISOString(),
      level,
      source: 'debug',
      event,
      details,
    };
    // A secret may span deltas, even with other events between them. Always redact the
    // assembled text, not the concatenation of two previously redacted fragments.
    if (
      typeof fields.message === 'string' &&
      ['Demande', 'Annonce d’attente', 'Réponse'].includes(event)
    ) {
      const last = this.#partial.get(event);
      let text = fields.message.slice(0, 16385);
      if (
        last &&
        last.entry.details.interactionId === details.interactionId &&
        last.entry.details.turn === details.turn &&
        last.entry.details.itemId === details.itemId
      ) {
        const index = this.entries.indexOf(last.entry);
        if (index >= 0) {
          text = (last.text + text).slice(0, 16385);
          details.startMs = last.entry.details.startMs;
          this.bytes -= Buffer.byteLength(JSON.stringify(last.entry));
          this.entries.splice(index, 1);
        }
      }
      details.message = this.clean(text, { left: 1 });
      this.#partial.set(event, { entry, text });
    }
    if (Buffer.byteLength(JSON.stringify(entry)) > 65536) {
      entry.details = {
        interactionId: details.interactionId,
        turn: details.turn,
        callId: details.callId,
        name: details.name,
        status: details.status,
        truncated: true,
      };
    }
    this.bytes += Buffer.byteLength(JSON.stringify(entry));
    this.entries.push(entry);
    while (this.entries.length > 1000 || this.bytes > maxBytes) {
      const first = this.entries.shift()!;
      if (this.#partial.get(first.event)?.entry === first) this.#partial.delete(first.event);
      this.bytes -= Buffer.byteLength(JSON.stringify(first));
    }
  }

  snapshot() {
    this.current();
    return { debugUntil: this.deadline, entries: structuredClone(this.entries) };
  }
}
