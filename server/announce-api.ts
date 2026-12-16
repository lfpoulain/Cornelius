import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isAnnounceSettings, type AnnounceView } from '../shared/announce.js';
import { compile } from '../shared/validation.js';
import { equalSecret } from './admin-password.js';
import type { Announcer } from './announce.js';
import type { AnnounceRepository } from './announce-store.js';

type Guard = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

const statusSchema = compile<{ id: string; status: 'ended' | 'error'; reason?: string }>({
  type: 'object',
  additionalProperties: false,
  required: ['id', 'status'],
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 64 },
    status: { enum: ['ended', 'error'] },
    reason: { type: 'string', maxLength: 300 },
  },
});

/** Refus quand aucun jeton n’est configuré : dit à Home Assistant, et repris par l’administration. */
export const ANNOUNCE_TOKEN_REQUIRED =
  'Les annonces exigent un jeton de déclenchement. Configurez-le dans « Modules → Home Assistant → Annonces et déclenchement à distance » et envoyez-le dans l’en-tête Authorization.';

/**
 * Garde des annonces : un texte libre, dit à voix haute et facturé à la synthèse. Contrairement
 * au déclencheur « Démarrer », le réseau local ne suffit pas : sans jeton configuré, tout est
 * refusé (403) ; avec, l’en-tête `Authorization: Bearer <jeton>` est exigé (401 sinon).
 */
export function announceTokenGuard(token: () => string | undefined | null): Guard {
  return async (request, reply) => {
    const expected = token();
    if (!expected) return reply.code(403).send({ error: ANNOUNCE_TOKEN_REQUIRED });
    if (!equalSecret(String(request.headers.authorization ?? ''), 'Bearer ' + expected))
      return reply.code(401).send({ error: 'Jeton de déclenchement invalide.' });
  };
}

/**
 * Routes des annonces vocales :
 * - `POST /api/announce` `{ "text", "source" }` : Home Assistant, avec le jeton
 *   CORNELIUS_TRIGGER_TOKEN, obligatoire ici (rest_command de la documentation) ;
 * - `GET /api/announce/:id/audio` et `POST /api/announce/status` : le miroir seul ;
 * - `GET`/`PUT /api/admin/announce` : le réglage de l’administration.
 */
export function registerAnnounce(
  app: FastifyInstance,
  services: {
    announcer: Announcer;
    repository: AnnounceRepository;
    /** Jeton CORNELIUS_TRIGGER_TOKEN obligatoire : refus clair s’il n’est pas configuré. */
    trigger: Guard;
    kiosk: Guard;
    requireAdmin: Guard;
    view(): AnnounceView;
  },
) {
  const { announcer } = services;

  void app.register(async (scope) => {
    // Home Assistant envoie son JSON tel quel ; un autre type de contenu est lu comme du texte.
    scope.addContentTypeParser(
      ['application/json', 'text/plain', '*'],
      { parseAs: 'string', bodyLimit: 8192 },
      (_request, body, done) => {
        const raw = String(body ?? '').trim();
        if (!raw) return done(null, {});
        try {
          const value = JSON.parse(raw) as unknown;
          done(null, value && typeof value === 'object' ? value : { text: String(value) });
        } catch {
          done(null, { text: raw });
        }
      },
    );
    scope.post<{ Body: { text?: unknown; source?: unknown } }>(
      '/api/announce',
      {
        config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
        preHandler: services.trigger,
      },
      async (request, reply) => {
        const result = announcer.submit(request.body ?? {});
        if ('error' in result) return reply.code(result.status).send({ error: result.error });
        return reply.code(202).send({ queued: true, position: result.position });
      },
    );
  });

  app.get<{ Params: { id: string } }>(
    '/api/announce/:id/audio',
    { preHandler: services.kiosk },
    async (request, reply) => {
      const audio = announcer.audio(request.params.id);
      if (!audio) return reply.code(404).send({ error: 'Aucune annonce sous ce nom.' });
      return reply
        .header('Content-Type', audio.type)
        .header('Cache-Control', 'no-store')
        .send(audio.body);
    },
  );

  app.post('/api/announce/status', { preHandler: services.kiosk }, async (request, reply) => {
    if (!statusSchema(request.body)) return reply.code(400).send({ error: 'État invalide.' });
    const { id, status, reason } = request.body;
    return { ok: announcer.report(id, status, reason) };
  });

  app.get('/api/admin/announce', { preHandler: services.requireAdmin }, async () =>
    services.view(),
  );
  app.put('/api/admin/announce', { preHandler: services.requireAdmin }, async (request, reply) => {
    if (!isAnnounceSettings(request.body))
      return reply.code(400).send({ error: 'Réglage des annonces invalide.' });
    services.repository.set(request.body);
    return services.view();
  });
}
