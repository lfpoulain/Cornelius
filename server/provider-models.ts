import OpenAI from 'openai';

/** Une réponse à une ancienne adresse ou avec une ancienne clé ne décrit plus le serveur. */
export class ModelDiscoveryCancelled extends Error {}

/** Une instance par usage (conversation, mémoire). Le cache ne contient jamais la clé. */
export class ProviderModels {
  private requests = new AbortController();
  private cached = { models: [] as string[], localive: false };

  constructor(private readonly timeoutMs: number) {}

  get current() {
    return this.cached;
  }

  /** Une session peut identifier la passerelle avant la première lecture de /models. */
  markLocalive() {
    this.cached.localive = true;
  }

  clear() {
    this.requests.abort();
    this.requests = new AbortController();
    this.cached = { models: [], localive: false };
  }

  /** Une adresse encore en cours de saisie n’écrase pas la liste du serveur en service. */
  async discover(apiKey: string, baseURL: string, preview = false): Promise<string[]> {
    const { signal } = this.requests;
    const client = new OpenAI({ apiKey, baseURL, timeout: this.timeoutMs, maxRetries: 0 });
    const ids = new Set<string>();
    let localive = false;
    try {
      for await (const model of client.models.list({ signal })) {
        if (typeof model.id === 'string' && model.id) ids.add(model.id);
        if (model.owned_by === 'localive') localive = true;
        if (ids.size >= 500) break;
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    }
    if (signal.aborted) throw new ModelDiscoveryCancelled();
    const models = [...ids].sort((a, b) => a.localeCompare(b));
    if (!preview) this.cached = { models, localive };
    return models;
  }
}
