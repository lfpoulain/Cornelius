import OpenAI from 'openai';
import { validators } from '../shared/validation.js';
import { normalizeLiveBaseUrl } from '../shared/live-endpoint.js';
import type { DatabaseSync } from 'node:sqlite';
import schema from '../schemas/memory-changes.schema.json' with { type: 'json' };
import {
  DEFAULT_CUSTOM_PROVIDER,
  MEMORY_FALLBACKS,
  MEMORY_PROVIDERS,
  type CustomProviderSettings,
  type CustomProviderView,
  type MemoryFallback,
  type MemoryProvider,
} from '../shared/custom-provider.js';
import { strictSchema } from './live/configuration.js';
import { memoryExtractionInstructions, memoryRequestTimeoutMs } from './memory-extractor.js';
import type { MemoryExtractor } from './memory.js';
import { ProviderModels } from './provider-models.js';

export const customProviderMigration = `CREATE TABLE IF NOT EXISTS custom_provider_preferences (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL DEFAULT 'Fournisseur personnalisé',
  base_url TEXT NOT NULL DEFAULT '',
  memory_model TEXT NOT NULL DEFAULT '',
  memory_provider TEXT NOT NULL DEFAULT 'openai' CHECK (memory_provider IN ('openai', 'mistral', 'custom')),
  memory_fallback TEXT NOT NULL DEFAULT 'openai' CHECK (memory_fallback IN ('openai', 'mistral', 'none'))
) STRICT;
INSERT OR IGNORE INTO custom_provider_preferences (id, memory_provider) SELECT 1, provider FROM voice_provider_preferences;`;

export class CustomProviderRepository {
  private readonly models = new ProviderModels(12_000);
  constructor(private readonly db: DatabaseSync) {}

  get(): CustomProviderSettings {
    const row = this.db.prepare('SELECT * FROM custom_provider_preferences WHERE id = 1').get() as
      Record<string, unknown> | undefined;
    if (!row) return { ...DEFAULT_CUSTOM_PROVIDER };
    return {
      name: String(row.name),
      baseUrl: normalizeLiveBaseUrl(String(row.base_url)),
      memoryModel: String(row.memory_model),
      memoryProvider: MEMORY_PROVIDERS.includes(row.memory_provider as MemoryProvider)
        ? (row.memory_provider as MemoryProvider)
        : 'openai',
      memoryFallback: MEMORY_FALLBACKS.includes(row.memory_fallback as MemoryFallback)
        ? (row.memory_fallback as MemoryFallback)
        : 'openai',
    };
  }

  set(value: CustomProviderSettings): void {
    const baseUrl = normalizeLiveBaseUrl(value.baseUrl);
    const changed = baseUrl !== this.get().baseUrl;
    this.db
      .prepare(
        `UPDATE custom_provider_preferences SET
        name = ?, base_url = ?, memory_model = ?, memory_provider = ?, memory_fallback = ? WHERE id = 1`,
      )
      .run(
        value.name.trim(),
        baseUrl,
        value.memoryModel.trim(),
        value.memoryProvider,
        value.memoryFallback,
      );
    if (changed) this.clearModels();
  }

  view(keyConfigured: boolean): CustomProviderView {
    const value = this.get();
    return {
      ...value,
      keyConfigured,
      models: this.models.current.models,
      ready: {
        memory: keyConfigured && !!value.baseUrl && !!value.memoryModel,
      },
    };
  }

  clearModels() {
    this.models.clear();
  }

  async discover(apiKey: string, previewUrl?: string): Promise<string[]> {
    const saved = this.get().baseUrl;
    const baseUrl = previewUrl === undefined ? saved : normalizeLiveBaseUrl(previewUrl);
    if (!baseUrl) throw new Error('Renseignez d’abord l’URL de base.');
    return this.models.discover(apiKey, baseUrl, baseUrl !== saved);
  }
}

export function createCompatibleMemoryExtractor(
  apiKey: string,
  baseURL: string,
  model: string,
  fetch?: typeof globalThis.fetch,
  timeoutMs = memoryRequestTimeoutMs,
): MemoryExtractor {
  const client = new OpenAI({
    apiKey,
    baseURL,
    timeout: timeoutMs,
    maxRetries: 0,
    fetch,
  });
  return async (input, signal) => {
    try {
      const response = await client.responses.create(
        {
          model,
          store: false,
          max_output_tokens: 6000,
          instructions: memoryExtractionInstructions,
          input: JSON.stringify(input),
          text: {
            format: {
              type: 'json_schema',
              name: 'memory_changes',
              strict: true,
              schema: strictSchema(schema) as Record<string, unknown>,
            },
          },
        },
        { signal },
      );
      if (response.status === 'completed' && response.output_text)
        return parseProposal(response.output_text);
      throw new Error('Extraction mémoire incomplète.');
    } catch (error) {
      // Chat Completions ne remplace l’API Responses que si le serveur ne la connaît pas.
      // Une clé refusée, un quota atteint, un délai dépassé ou une réponse inutilisable
      // échoueraient de la même façon : inutile de doubler la requête et son attente.
      if (signal.aborted || !responsesUnknown(error)) throw error;
    }
    const completion = await client.chat.completions.create(
      {
        model,
        messages: [
          { role: 'system', content: memoryExtractionInstructions },
          { role: 'user', content: JSON.stringify(input) },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'memory_changes',
            strict: true,
            schema: strictSchema(schema) as Record<string, unknown>,
          },
        },
        max_tokens: 6000,
      },
      { signal },
    );
    const content = completion.choices[0]?.message.content;
    if (completion.choices[0]?.finish_reason !== 'stop' || !content)
      throw new Error('Extraction mémoire incomplète.');
    return parseProposal(content);
  };
}

/** Le serveur dit ne pas connaître l’API Responses : route absente ou méthode non servie. */
function responsesUnknown(error: unknown): boolean {
  return error instanceof OpenAI.APIError && [404, 405, 501].includes(Number(error.status));
}

function parseProposal(content: string): unknown {
  const proposal: unknown = JSON.parse(content);
  if (!validators.memoryChanges(proposal)) throw new Error('Proposition mémoire invalide.');
  return proposal;
}

export function withMemoryFallback(primary: MemoryExtractor, fallback: MemoryExtractor | null) {
  if (!fallback) return primary;
  return (async (input, signal) => {
    try {
      return await primary(input, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      return fallback(input, signal);
    }
  }) satisfies MemoryExtractor;
}
