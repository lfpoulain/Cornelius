import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { compile } from '../shared/validation.js';
import type { SessionController } from './controller.js';
import { HomeAssistant, commandSchema, homeAssistantError } from './home-assistant.js';
import { HomeAssistantSelector, SelectionError } from './home-assistant-selection.js';
import {
  HOME_ASSISTANT_QUERY_LIMIT,
  type HomeAssistantSelectionRequest,
} from '../shared/home-assistant-selection.js';
import {
  HOME_ASSISTANT_ENTITY_PATTERN,
  type HomeAssistantCommand,
  type HomeAssistantSelection,
} from '../shared/home-assistant.js';

const revision = { type: 'integer', minimum: 0 };
const connection = compile<{ url: string; token?: string; revision: number }>({
  type: 'object',
  additionalProperties: false,
  required: ['url', 'revision'],
  properties: {
    url: { type: 'string', minLength: 1, maxLength: 2048 },
    token: { type: 'string', maxLength: 4096, pattern: '^[^\\s]*$' },
    revision,
  },
});
const label = { type: 'string', minLength: 1, maxLength: 120, pattern: '^[^\\x00-\\x1f\\x7f]+$' };
const selection = compile<HomeAssistantSelection>({
  type: 'object',
  additionalProperties: false,
  required: ['selected', 'revision'],
  properties: {
    selected: {
      type: 'array',
      maxItems: 100,
      uniqueItems: true,
      items: { type: 'string', pattern: HOME_ASSISTANT_ENTITY_PATTERN, maxLength: 255 },
    },
    labels: {
      type: 'object',
      maxProperties: 100,
      propertyNames: { type: 'string', pattern: HOME_ASSISTANT_ENTITY_PATTERN, maxLength: 255 },
      additionalProperties: {
        type: 'object',
        required: ['name', 'aliases'],
        additionalProperties: false,
        properties: {
          name: label,
          aliases: { type: 'array', maxItems: 10, uniqueItems: true, items: label },
        },
      },
    },
    revision,
  },
});
// Les autorisations s’enregistrent seules, sans emporter une sélection en cours de modification.
const access = compile<{
  enabled?: boolean;
  knownPeopleOnly?: boolean;
  climateControl?: boolean;
  revision: number;
}>({
  type: 'object',
  additionalProperties: false,
  required: ['revision'],
  minProperties: 2,
  properties: {
    enabled: { type: 'boolean' },
    knownPeopleOnly: { type: 'boolean' },
    climateControl: { type: 'boolean' },
    revision,
  },
});
const remove = compile<{ revision: number }>({
  type: 'object',
  additionalProperties: false,
  required: ['revision'],
  properties: { revision },
});
const command = compile<HomeAssistantCommand>(commandSchema);
const suggestion = compile<HomeAssistantSelectionRequest>({
  type: 'object',
  additionalProperties: false,
  required: ['query', 'revision'],
  properties: {
    query: { type: 'string', minLength: 2, maxLength: HOME_ASSISTANT_QUERY_LIMIT },
    revision,
    ai: { type: 'boolean' },
    provider: { type: 'string', maxLength: 768 },
    previewId: { type: 'string', pattern: '^[0-9a-f]{64}$' },
  },
});

export function registerHomeAssistant(
  app: FastifyInstance,
  home: HomeAssistant,
  selector: HomeAssistantSelector,
  requireAdmin: (request: FastifyRequest, reply: FastifyReply) => Promise<void>,
  mirror: {
    currentKiosk: (request: FastifyRequest) => boolean;
    controller: Pick<SessionController, 'dataProfile' | 'displayedCards'>;
  },
  onChanged: () => void,
) {
  const admin = { preHandler: requireAdmin };
  const guarded = async (reply: FastifyReply, operation: () => unknown | Promise<unknown>) => {
    try {
      return await operation();
    } catch (error) {
      const failure = homeAssistantError(error);
      return reply
        .code(failure.code === 'conflict' ? 409 : failure.code === 'invalid_params' ? 400 : 502)
        .send({ error: failure.message });
    }
  };
  app.get('/api/admin/home-assistant', admin, async () => home.view());
  app.post('/api/admin/home-assistant/suggest', admin, async (request, reply) => {
    const body = request.body;
    if (!suggestion(body) || body.query.trim().length < 2)
      return reply
        .code(400)
        .send({ error: 'Décrivez les appareils recherchés en 2 à 500 caractères.' });
    if (body.ai && (!body.provider || !body.previewId))
      return reply.code(400).send({ error: 'Lancez d’abord la recherche locale.' });
    try {
      return await selector.suggest(home.view(), body);
    } catch (error) {
      if (error instanceof SelectionError)
        return reply.code(error.status).send({ error: error.message });
      return reply.code(502).send({ error: 'Recherche indisponible.' });
    }
  });
  app.put('/api/admin/home-assistant', admin, async (request, reply) => {
    if (!connection(request.body))
      return reply.code(400).send({ error: 'Adresse ou jeton invalide.' });
    const input = request.body;
    return guarded(reply, async () => {
      const view = await home.configure(input);
      onChanged();
      return view;
    });
  });
  app.put(
    '/api/admin/home-assistant/selection',
    // Cent appareils aux identifiants longs dépassent la limite commune de 16 Ko.
    { ...admin, bodyLimit: 256 * 1024 },
    async (request, reply) => {
      if (!selection(request.body))
        return reply.code(400).send({ error: 'Sélection invalide (100 appareils maximum).' });
      const input = request.body;
      return guarded(reply, () => {
        const view = home.select(input);
        onChanged();
        return view;
      });
    },
  );
  app.patch('/api/admin/home-assistant/access', admin, async (request, reply) => {
    if (!access(request.body)) return reply.code(400).send({ error: 'Autorisation invalide.' });
    const input = request.body;
    return guarded(reply, () => {
      const view = home.setAccess(input);
      onChanged();
      return view;
    });
  });
  app.post('/api/admin/home-assistant/refresh', admin, async (_request, reply) =>
    guarded(reply, () => home.refresh()),
  );
  app.post('/api/admin/home-assistant/assist', admin, async (_request, reply) =>
    guarded(reply, () => home.assistSelection()),
  );
  app.post('/api/admin/home-assistant/control', admin, async (request, reply) => {
    if (!command(request.body)) return reply.code(400).send({ error: 'Commande invalide.' });
    return home.runManual(request.body, AbortSignal.timeout(12_000));
  });
  app.delete('/api/admin/home-assistant', admin, async (request, reply) => {
    if (!remove(request.body)) return reply.code(400).send({ error: 'Révision manquante.' });
    const input = request.body;
    return guarded(reply, () => {
      const view = home.disconnect(input.revision);
      onChanged();
      return view;
    });
  });

  app.get<{ Params: { entityId: string }; Querystring: { card?: string } }>(
    '/api/home-assistant/media-picture/:entityId',
    async (request, reply) => {
      const { entityId } = request.params;
      const allowed = () =>
        mirror.currentKiosk(request) &&
        mirror.controller
          .displayedCards()
          .some(
            (card) =>
              card.id === request.query.card &&
              card.content.cardType === 'luna' &&
              card.content.mediaPlayerId === entityId,
          );
      if (!allowed()) return reply.code(404).send();
      try {
        const pic = await home.mediaPicture(
          entityId,
          request.signal,
          mirror.controller.dataProfile() !== null,
        );
        if (!pic || !allowed()) return reply.code(404).send();
        return reply
          .header('Cache-Control', 'no-store')
          .header('Content-Security-Policy', "default-src 'none'")
          .type(pic.contentType)
          .send(pic.buffer);
      } catch {
        return reply.code(502).send();
      }
    },
  );
}
