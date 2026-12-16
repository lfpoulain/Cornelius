import type { MediaSessionConfig, ResponsesDelegationConfig } from 'openai/resources/live/live';
import { DEFAULT_DELEGATION_MODE, type DelegationMode } from '../../shared/delegation.js';
import { OPENAI_LIVE_MODEL } from '../../shared/live-endpoint.js';
import cardSchema from '../../schemas/luna-card.schema.json' with { type: 'json' };
import type { PersonalityPreferences } from '../../shared/personality.js';
import { usesDelegation, type VoiceProvider } from '../../shared/voice-provider.js';
import { directInstructions, delegatedInstructions } from './instructions.js';

// Keep the local validator authoritative; the provider only constrains generation.
export function strictSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strictSchema);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([key]) => !['$schema', 'uniqueItems', 'minLength', 'maxLength', 'maxItems'].includes(key),
      )
      .map(([key, entry]) => {
        // Les clés sous properties sont des noms de champs libres (par exemple « const »).
        if (key === 'properties' && entry && typeof entry === 'object')
          return [
            key,
            Object.fromEntries(
              Object.entries(entry).map(([field, schema]) => [field, strictSchema(schema)]),
            ),
          ];
        return key === 'const' ? ['enum', [entry]] : [key, strictSchema(entry)];
      }),
  );
}

/** Réglages du foyer qui changent les outils natifs de la session. */
export interface LiveFeatures {
  /** Fournisseur effectif, y compris une passerelle Localive reconnue. */
  provider?: VoiceProvider;
  /** Modèle de conversation choisi par le serveur Live de cette session. */
  conversationModel?: string;
  /** Outil `web_search` de la délégation (module « Web ») ; activé par défaut. */
  webSearch?: boolean;
  /** Voix GPT-Live choisie dans l’administration ; Cedar par défaut. */
  voice?: string;
  /** Satellite audio : ni écran ni carte, la réponse est seulement dite. */
  voiceOnly?: boolean;
  /** Modèle de délégation imposé dans l’administration ; absent ou vide : celui du mode. */
  delegationModel?: string;
  /** Formules de fin propres au foyer, données au modèle avec l’outil conversation__end. */
  endPhrases?: string[];
  /**
   * Demande de pause du micro, jamais transmise à OpenAI. Quand Localive est identifié,
   * la case du miroir décide pour une conversation seule. À plusieurs le serveur a priorité.
   */
  waitForReply?: boolean;
  /** Transcription utilisateur demandée par la mémoire ou le diagnostic, uniquement sur Localive. */
  transcription?: boolean;
  metrics?: boolean;
}

/** Les outils sont à la racine pour Localive et les adaptateurs directs. */
type LiveConfiguration = MediaSessionConfig & {
  tools?: ResponsesDelegationConfig['tools'];
  localive?: {
    wait_for_reply?: boolean;
    wait_for_reply_scope?: 'solo';
    transcription?: boolean;
    metrics?: boolean;
  };
};
export function liveConfiguration(
  extraTools: { name: string; description: string; parameters: Record<string, unknown> }[] = [],
  personality?: PersonalityPreferences,
  delegationMode: DelegationMode = DEFAULT_DELEGATION_MODE,
  features: LiveFeatures = {},
): LiveConfiguration {
  const webSearch = features.webSearch !== false;
  const toolNames = new Set(extraTools.map((tool) => tool.name));
  const tools: ResponsesDelegationConfig['tools'] = [
    ...(webSearch ? [{ type: 'web_search' as const }] : []),
    ...(features.voiceOnly
      ? []
      : [
          {
            type: 'function' as const,
            name: 'ui__show_luna_card',
            description:
              'Afficher la réponse factuelle courante. À rappeler pour chaque nouvelle date, correction ou question de suivi, même sans demande explicite de carte : la nouvelle carte devient la principale. Jamais pour répéter le résultat d’un outil de module (heure, météo, bus) qui affiche déjà sa propre carte.',
            strict: true,
            parameters: strictSchema(cardSchema) as Record<string, unknown>,
          },
        ]),
    ...extraTools.map((tool) => ({
      type: 'function' as const,
      name: tool.name,
      description: tool.description,
      strict: true,
      parameters: strictSchema(tool.parameters) as Record<string, unknown>,
    })),
  ];
  const config: LiveConfiguration = {
    model: features.conversationModel ?? OPENAI_LIVE_MODEL,
    store: false,
    audio: { output: { voice: features.voice ?? 'cedar' } },
    client: {
      data_channel: {
        allowed_client_events: [],
        allowed_server_events: [
          { type: 'session.started' },
          { type: 'session.closed' },
          { type: 'error' },
        ],
      },
    },
  };
  if (usesDelegation(features.provider ?? 'openai')) {
    const prompts = delegatedInstructions(toolNames, features, personality);
    config.instructions = prompts.conversation;
    config.delegation = {
      type: 'responses',
      responses: {
        // Un modèle choisi dans l’administration remplace celui du mode ; la vitesse reste.
        model:
          features.delegationModel ||
          (delegationMode === 'ultrafast' ? 'gpt-6-astra' : 'gpt-6-luna'),
        // Fast mode uses the priority alias supported by the Live SDK.
        service_tier:
          delegationMode === 'normal'
            ? 'default'
            : delegationMode === 'fast'
              ? 'priority'
              : 'ultrafast',
        reasoning: { effort: delegationMode === 'ultrafast' ? 'low' : 'none' },
        // Astra's budget includes reasoning tokens; retain room for tools and cards.
        max_output_tokens: delegationMode === 'ultrafast' ? 4096 : 512,
        parallel_tool_calls: false,
        instructions: prompts.actions,
        tools,
      },
    };
  } else {
    config.instructions = directInstructions(toolNames, features, personality);
    config.tools = tools;
  }
  // Absente du type OpenAI : Localive la lit dans session.start (WebSocket comme WebRTC).
  if (features.waitForReply !== undefined || features.transcription !== undefined)
    config.localive = {
      ...(features.waitForReply !== undefined && {
        wait_for_reply: features.waitForReply,
        // Les anciennes versions envoyaient false même sans préférence du client.
        ...(features.provider === 'localive' && { wait_for_reply_scope: 'solo' }),
      }),
      ...(features.transcription !== undefined && { transcription: features.transcription }),
      ...(features.metrics && { metrics: true }),
    };
  return config;
}
