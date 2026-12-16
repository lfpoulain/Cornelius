import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isVoiceProvider, isXaiVoice } from '../../shared/voice-provider.js';
import {
  DEFAULT_LIVE_BASE_URL,
  isDelegationModel,
  isOfficialLiveEndpoint,
  liveBaseUrlError,
  normalizeLiveBaseUrl,
} from '../../shared/live-endpoint.js';
import { secretValueError } from '../../shared/secrets.js';
import { isLiveVoice } from '../../shared/voices.js';
import { isLocaliveVoice, LocaliveError, normalizeLocaliveBaseUrl } from '../../shared/localive.js';
import { inspectLocalive } from '../localive.js';
import type { SessionController } from '../controller.js';
import type { SessionPreferences } from '../storage.js';
import type { SecretStore } from '../secrets.js';
import type { DiagnosticLog } from '../logs.js';
import { ModelDiscoveryCancelled } from '../provider-models.js';
import type { VoiceSelection } from './selection.js';

interface VoiceAdmin {
  controller: SessionController;
  preferences: SessionPreferences;
  logs: DiagnosticLog;
  selection: VoiceSelection;
  secrets: SecretStore;
  localiveEnvKey(url: string): string | undefined;
  requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void>;
  refresh(): void;
}

export function registerVoiceAdmin(app: FastifyInstance, services: VoiceAdmin) {
  const { controller, preferences, logs, selection, requireAdmin, refresh } = services;
  const idle = () => ['idle', 'blocked'].includes(controller.sessionState().phase);
  const busy = { error: 'Terminez la conversation avant de changer de fournisseur.' };
  const discoveryBlocked = { error: 'Autorisez les services IA pour lire la liste des modèles.' };
  const discoveryCancelled = { error: 'Les réglages ont changé. Relisez la liste des modèles.' };

  app.get('/api/admin/localive', { preHandler: requireAdmin }, async () => ({
    ...preferences.getLocalive(),
    info: selection.localiveInfo,
  }));

  // L’essai et l’enregistrement vérifient le même contrat. Un essai ne modifie
  // aucune préférence et ne crée jamais de session vocale.
  app.route<{ Body: { baseUrl?: unknown; voice?: unknown; token?: unknown } }>({
    method: ['POST', 'PUT'],
    url: '/api/admin/localive',
    preHandler: requireAdmin,
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    async handler(request, reply) {
      const save = request.method === 'PUT';
      if (preferences.getOpenAIBlocked())
        return reply.code(409).send({ error: 'Autorisez les services IA pour vérifier Localive.' });
      if (save && !idle()) return reply.code(409).send(busy);
      const { baseUrl, voice, token } = request.body ?? {};
      if (
        token !== undefined &&
        token !== null &&
        (typeof token !== 'string' || secretValueError(token))
      )
        return reply.code(400).send({ error: 'Jeton Localive invalide.' });
      if (typeof baseUrl !== 'string' || !baseUrl.trim() || (save && !isLocaliveVoice(voice)))
        return reply.code(400).send({ error: 'Adresse ou voix Localive invalide.' });
      let url: string;
      try {
        url = normalizeLocaliveBaseUrl(baseUrl);
      } catch {
        return reply.code(400).send({
          error:
            'Adresse Localive invalide. Indiquez l’adresse HTTP ou HTTPS de votre serveur Localive.',
        });
      }
      const signal = selection.localiveSignal;
      // Une nouvelle adresse ne reçoit jamais le jeton du serveur précédent. Le
      // brouillon (null pour effacer) n’est enregistré qu’après un essai réussi.
      const changed = url !== preferences.getLocalive().baseUrl;
      const credential =
        token === undefined && !changed
          ? selection.key('localive')
          : (token?.trim() ?? services.localiveEnvKey(url));
      let info;
      try {
        info = await inspectLocalive(url, credential, signal);
      } catch (error) {
        if (signal.aborted) return reply.code(409).send(discoveryCancelled);
        return reply.code(502).send({
          error:
            error instanceof LocaliveError ? error.message : 'Vérification de Localive impossible.',
        });
      }
      if (signal.aborted || preferences.getOpenAIBlocked())
        return reply.code(409).send(discoveryCancelled);
      if (!save || !isLocaliveVoice(voice)) return info;
      if (!idle()) return reply.code(409).send(busy);
      if (info.ready === false)
        return reply.code(409).send({
          error:
            'Localive est joignable, mais son moteur n’est pas prêt. Réessayez après son démarrage.',
        });

      const activate = () => controller.setVoiceProvider('localive', { baseUrl: url, voice });
      if (changed || token !== undefined)
        services.secrets.setForServer('LOCALIVE_API_KEY', token ?? null, activate);
      else activate();
      selection.cancelLocalive();
      selection.localiveInfo = info;
      refresh();
      return { baseUrl: url, voice, info };
    },
  });
  app.patch<{ Body: { provider?: unknown } }>(
    '/api/admin/voice-provider',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const provider = request.body?.provider;
      if (!isVoiceProvider(provider))
        return reply.code(400).send({ error: 'Fournisseur vocal inconnu.' });
      if (!idle()) return reply.code(409).send(busy);
      if (provider === 'localive')
        return reply.code(400).send({ error: 'Vérifiez l’adresse et la voix dans Localive.' });
      if (!selection.available(provider))
        return reply.code(400).send({
          error: 'Ajoutez la clé de ce fournisseur dans « Modèle de conversation ».',
        });
      selection.cancelLocalive();
      controller.setVoiceProvider(provider);
      refresh();
      return controller.snapshot();
    },
  );
  // Serveur Live compatible : remplace OpenAI pour la conversation (miroir et satellites).
  app.get('/api/admin/live-endpoint', { preHandler: requireAdmin }, async () =>
    selection.endpoint(),
  );
  app.patch<{ Body: { baseUrl?: unknown; key?: unknown; activate?: unknown } }>(
    '/api/admin/live-endpoint',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const baseUrl = request.body?.baseUrl;
      const error = liveBaseUrlError(baseUrl);
      if (error || typeof baseUrl !== 'string') return reply.code(400).send({ error });
      if (!['idle', 'blocked'].includes(controller.sessionState().phase))
        return reply
          .code(409)
          .send({ error: 'Terminez la conversation avant de changer de serveur Live.' });
      const { key, activate } = request.body;
      const previous = selection.endpoint();
      const before = previous.effectiveBaseUrl;
      const target = normalizeLiveBaseUrl(baseUrl) || previous.envBaseUrl || DEFAULT_LIVE_BASE_URL;
      if (
        (activate !== undefined && typeof activate !== 'boolean') ||
        (key !== undefined &&
          (isOfficialLiveEndpoint(target) || typeof key !== 'string' || secretValueError(key)))
      )
        return reply.code(400).send({ error: 'Réglages du serveur Live invalides.' });
      if (
        (activate && !key && !selection.serverKey(target)) ||
        !selection.setEndpoint(baseUrl, key)
      )
        return reply.code(400).send({ error: 'Renseignez une clé destinée à cette adresse.' });
      const after = selection.endpoint().effectiveBaseUrl;
      if (activate) {
        selection.cancelLocalive();
        controller.setVoiceProvider('openai');
      }
      if (activate || (after !== before && selection.provider === 'openai')) refresh();
      if (after !== before)
        logs.write('info', 'openai', 'Serveur Live modifié', { baseUrl: after });
      return selection.endpoint();
    },
  );
  app.post(
    '/api/admin/live-endpoint/models',
    {
      preHandler: requireAdmin,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (_request, reply) => {
      if (preferences.getOpenAIBlocked()) return reply.code(409).send(discoveryBlocked);
      const key = selection.key('openai');
      if (!key)
        return reply
          .code(400)
          .send({ error: 'Ajoutez la clé du serveur Live dans « Modèle de conversation ».' });
      const { effectiveBaseUrl } = selection.endpoint();
      try {
        await selection.models.discover(key, effectiveBaseUrl);
      } catch (error) {
        if (error instanceof ModelDiscoveryCancelled)
          return reply.code(409).send(discoveryCancelled);
        logs.write('warn', 'openai', 'Liste des modèles Live illisible', {
          baseUrl: effectiveBaseUrl,
          error,
        });
        return reply
          .code(502)
          .send({ error: 'Impossible de lire la liste des modèles sur le serveur Live.' });
      }
      return selection.endpoint();
    },
  );
  app.patch<{ Body: { model?: unknown } }>(
    '/api/admin/delegation-model',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const model = request.body?.model;
      if (!isDelegationModel(model))
        return reply.code(400).send({ error: 'Modèle de délégation invalide.' });
      controller.setDelegationModel(model);
      return controller.snapshot();
    },
  );
  // Voix de Grok Voice (xAI) : lue à l'ouverture de chaque conversation.
  app.get('/api/admin/xai-voice', { preHandler: requireAdmin }, async () => ({
    voice: preferences.getXaiVoice(),
  }));
  app.patch<{ Body: { voice?: unknown } }>(
    '/api/admin/xai-voice',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!isXaiVoice(request.body?.voice))
        return reply.code(400).send({ error: 'Voix inconnue.' });
      preferences.setXaiVoice(request.body.voice);
      logs.write('info', 'xai', 'Voix de Grok choisie', { voice: request.body.voice });
      return { voice: preferences.getXaiVoice() };
    },
  );
  app.patch<{ Body: { voice?: unknown } }>(
    '/api/admin/voice',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!isLiveVoice(request.body?.voice))
        return reply.code(400).send({ error: 'Voix inconnue.' });
      controller.setSpeechVoice(request.body.voice);
      return controller.snapshot();
    },
  );
}
