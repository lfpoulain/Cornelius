import { validCustomProviderSettings, type MemoryFallback } from '../shared/custom-provider.js';
import {
  CustomProviderRepository,
  createCompatibleMemoryExtractor,
  withMemoryFallback,
} from './custom-provider.js';
import { usesDelegation, voiceProviderKey, voiceProviderName } from '../shared/voice-provider.js';
import { VoiceSelection } from './voice/selection.js';
import { registerVoiceAdmin } from './voice/admin.js';
import { createMistralMemoryExtractor } from './voice/memory-extractor.js';
import { isCardSettings } from '../shared/cards.js';
import { isOrbScale, ORB_SCALE_MAX, ORB_SCALE_MIN } from '../shared/display.js';
import { AdminPassword, equalSecret, newPasswordError } from './admin-password.js';
import { SecretStore, secretValueError, sourceSecretKey } from './secrets.js';
import { TrustedDevices } from './trusted-devices.js';
import { portableOwnershipStore, TailscalePortable } from './tailscale.js';
import { allowedHostname, isLoopback, isPrivateAddress, localAddresses } from './network.js';
import { isOpening } from '../shared/opening.js';
import { duplicateNameMessage } from '../shared/profile-names.js';
import { isPresenceTimings } from '../shared/presence-timings.js';
import { isAdmissionSound } from '../shared/admission-sound.js';
import { GREETING_MODES, isSilenceClose, type GreetingMode } from '../shared/conversation.js';
import { DELEGATION_MODES, type DelegationMode } from '../shared/delegation.js';
import { dirname, join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DiagnosticLog } from './logs.js';
import { MemoryRepository } from './memory-store.js';
import { PersonalMemory, type MemoryExtractor } from './memory.js';
import { createMemoryExtractor } from './memory-extractor.js';
import { registerMemory } from './memory-api.js';
import { PersonalDataEraser } from './backups.js';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import staticFiles from '@fastify/static';
import websocket from '@fastify/websocket';
import type { WebSocket } from 'ws';
import { compile } from '../shared/validation.js';
import { validateMirrorCommand } from '../shared/commands.js';
import type { MirrorCommand } from '../shared/types.js';
import {
  openDatabase,
  ProfileRepository,
  SessionPreferences,
  normalizeOpening,
  AddonRepository,
  ActionRepository,
  PersonalityRepository,
} from './storage.js';
import { SessionController } from './controller.js';
import { DEFAULT_ADMIN_PASSWORD, startedBySystemd, type AppConfig } from './config.js';
import { LiveTransport } from './live/transport.js';
import { ModelDiscoveryCancelled } from './provider-models.js';
import { LIVE_SERVER_KEY, liveBaseUrlError } from '../shared/live-endpoint.js';
import { PerceptionBridge } from './perception.js';
import { PerceptionKeeper } from './perception-keeper.js';
import { ModelDownloads, type ModelLauncher } from './model-downloads.js';
import { VisionBridge } from './vision.js';
import { SMALL_MACHINE_DETECTION_WIDTH, smallMachineReason } from './machine.js';
import { registerHardware } from './hardware.js';
import { WakeArbiter } from './wake-arbiter.js';
import { SatelliteStore } from './satellites-store.js';
import { SatelliteHub } from './satellites.js';
import { SatelliteGestures } from './satellite-gestures.js';
import { registerSatellites } from './satellites-api.js';
import { SatellitePairing } from './satellites-pairing.js';
import { AmbientModules } from './addons/ambient.js';
import { AddonRuntime, defaultTimeZone } from './addons/runtime.js';
import { fileURLToPath } from 'node:url';
import { coreVersion, loadAddons, reservedAddonIds } from './addons/registry.js';
import { webBuildReader } from './web-build.js';
import { ModuleStore } from './module-store/store.js';
import { CoreUpdater } from './core-update.js';
import { registerModuleStore } from './module-store-api.js';
import { createHttpClient } from './addons/http.js';
import { ActionExecutor, actionSecrets } from './actions.js';
import { registerAddons } from './addons-api.js';
import { Mailer, type MailTransport } from './mail.js';
import { registerMail } from './mail-api.js';
import { MailRepository } from './mail-store.js';
import { Alarms } from './alarms.js';
import { AlarmTools } from './alarms-tools.js';
import { setSatelliteVolume } from './satellite-volume.js';
import { VoiceUsage, voiceUsageMeasure } from './voice-usage.js';
import { END_PHRASE_MAX_LENGTH, END_PHRASES_MAX } from './live/conversation-end.js';
import { registerAlarms } from './alarms-api.js';
import { AlarmsRepository } from './alarms-store.js';
import { Player } from './player.js';
import { registerPlayer } from './player-api.js';
import { MAIL_PASSWORD_SECRET } from '../shared/mail.js';
import { HomeAssistant } from './home-assistant.js';
import { HomeAssistantRepository } from './home-assistant-store.js';
import { registerHomeAssistant } from './home-assistant-api.js';
import { HomeAssistantSelector, selectionProvider } from './home-assistant-selection.js';
import { AgentRepository } from './agents-store.js';
import { HermesClient } from './hermes-client.js';
import { Agents } from './agents.js';
import { registerAgents } from './agents-api.js';
import { ScreensaverLibrary } from './screensaver.js';
import { GooglePhotosAlbum } from './google-photos.js';
import { registerScreensaver } from './screensaver-api.js';
import { ImageGeneration } from './image-generation.js';
import { createOpenAIImageCreator, type OpenAIImageCreator } from './openai-images.js';
import {
  ImageGenerationRuntime,
  type ImageInstallerLauncher,
  type ImageWorkerLauncher,
} from './image-generation-runtime.js';
import {
  IMAGE_GENERATION_MODELS,
  IMAGE_GENERATION_PROVIDERS,
  OPENAI_IMAGE_MODELS,
  OPENAI_IMAGE_QUALITIES,
  type ImageGenerationModel,
  type ImageGenerationProvider,
  type OpenAIImageModel,
  type OpenAIImageQuality,
} from '../shared/types.js';

import {
  defaultDirectGuidance,
  DEFAULT_GUIDANCE,
  DIRECT_GUIDANCE_MAX_LENGTH,
  GUIDANCE_MAX_LENGTH,
  PERSONALITY_MAX_LENGTH,
  PERSONAL_CONTEXT_MAX_LENGTH,
  type ConversationGuidance,
  type HouseholdGuidance,
  type PersonalityView,
} from '../shared/personality.js';
import { liveConfiguration } from './live/configuration.js';
import { Announcer } from './announce.js';
import { announceTokenGuard, registerAnnounce } from './announce-api.js';
import { AnnounceRepository } from './announce-store.js';
import { synthesizeAnnouncement, LOCALIVE_ANNOUNCE_UNAVAILABLE } from './announce-speech.js';
import { PlayerOutputsRepository } from './player-outputs-store.js';
import { MIRROR_ROOM, playerOutputsProblem, roomKey } from '../shared/player-outputs.js';

type Role = 'admin' | 'kiosk';
interface Login {
  password: string;
}
const loginSchema = compile<Login>({
  type: 'object',
  additionalProperties: false,
  required: ['password'],
  properties: {
    password: { type: 'string', minLength: 1, maxLength: 256 },
  },
});
const profileName = {
  type: 'string',
  minLength: 1,
  maxLength: 80,
  pattern: '^(?=.*\\S)[^\\u0000-\\u001f\\u007f]+$',
};
/** Création : la mémoire est autorisée par défaut, comme avant ce réglage. */
const newProfileSchema = compile<{ name: string; memoryEnabled?: boolean }>({
  type: 'object',
  additionalProperties: false,
  required: ['name'],
  properties: { name: profileName, memoryEnabled: { type: 'boolean' } },
});
const nameSchema = compile<{ name: string }>({
  type: 'object',
  additionalProperties: false,
  required: ['name'],
  properties: {
    name: profileName,
  },
});
/** Jeton des déclencheurs externes (Home Assistant, baguette, bouton). */
const TRIGGER_TOKEN_SECRET = 'CORNELIUS_TRIGGER_TOKEN';
/** Routes appelées par une machine avec un jeton : ni cookie ni en-tête Origin. */
function triggerRoute(path: string): boolean {
  // Annonces : la seule route d'entrée ; le son et l'accusé restent réservés au miroir.
  return path.startsWith('/api/trigger/') || path === '/api/announce';
}
/**
 * Chemin tel que le routeur le comprend : sans la requête, et décodé. Le routeur décode les
 * `%xx` avant de chercher la route (`/%61pi/state` est servi par `/api/state`) : un contrôle
 * fait sur l'adresse brute se contourne. Null : encodage invalide.
 */
export function requestPath(url: string): string | null {
  try {
    return decodeURIComponent(url.split('?')[0]!);
  } catch {
    return null;
  }
}

export async function createApp(
  config: AppConfig,
  options: {
    timers?: boolean;
    now?: () => number;
    modelLauncher?: ModelLauncher;
    imageInstallerLauncher?: ImageInstallerLauncher;
    imageWorkerLauncher?: ImageWorkerLauncher;
    imageGenerationRoot?: string;
    /** Dossier des images de l’écran de veille (data/screensaver par défaut). */
    screensaverRoot?: string;
    /** Téléchargement de la collection de peintures (remplacé dans les tests). */
    screensaverFetch?: typeof fetch;
    memoryExtractor?: MemoryExtractor;
    homeAssistantSelectionFetch?: typeof fetch;
    /** Crée les images OpenAI (remplacé dans les tests, sans appel réseau). */
    openaiImageCreator?: (apiKey: string) => OpenAIImageCreator;
    /** Relance le serveur (fourni par server/index.ts ; absent des tests). */
    restart?: () => void;
    /** Envoi des e-mails (remplacé dans les tests, sans serveur SMTP réel). */
    mailTransport?: MailTransport;
  } = {},
) {
  const now = options.now ?? Date.now;
  const imageGenerationToken = config.imageGenerationToken || randomBytes(32).toString('base64url');
  const logs = new DiagnosticLog({
    file:
      config.databasePath === ':memory:'
        ? undefined
        : join(dirname(config.databasePath), 'logs', 'cornelius.log'),
    console: options.timers !== false,
    secrets: [
      config.openaiKey ?? '',
      config.localiveKey ?? '',
      config.liveServerKey ?? '',
      process.env.MISTRAL_API_KEY ?? '',
      process.env.XAI_API_KEY ?? '',
      process.env.CUSTOM_OPENAI_API_KEY ?? '',
      config.triggerToken ?? '',
      config.adminPassword,
      config.perceptionToken ?? '',
      imageGenerationToken,
      config.meteoConceptToken ?? '',
      config.primApiKey ?? '',
    ],
  });
  logs.write('info', 'local', 'Démarrage du serveur');
  let db;
  try {
    db = openDatabase(config.databasePath);
  } catch (error) {
    logs.write('error', 'local', 'Ouverture de SQLite impossible', { error });
    throw error;
  }
  const customProvider = new CustomProviderRepository(db);
  const profiles = new ProfileRepository(db);
  const trustedDevices = new TrustedDevices(db, now);
  // Cornelius portable : un tailscaled voisin, piloté depuis l'administration. Il relaie vers le
  // port HTTPS du réseau local quand il est ouvert, sinon vers le port HTTP de la boucle locale
  // (tailscaled partage alors le réseau de Cornelius : installation native, ou conteneur en
  // network_mode: service).
  const portable = new TailscalePortable(
    config.tailscaleSocket ?? null,
    config.tailscaleTarget ??
      (config.lan
        ? `https+insecure://127.0.0.1:${config.httpsPort ?? 3443}`
        : `http://127.0.0.1:${config.port ?? 3000}`),
    5000,
    portableOwnershipStore(db),
  );
  // Le mode réseau de tailscaled (TUN du noyau ou espace utilisateur) décide de la confiance dans
  // la boucle locale quand il relaie vers elle : il est lu avant de servir la première requête.
  if (portable.configured) await portable.status().catch(() => {});
  const adminPassword = new AdminPassword(db, config.adminPassword, DEFAULT_ADMIN_PASSWORD, now);
  const defaultPassword = () => adminPassword.isDefault();
  if (defaultPassword())
    logs.write('warn', 'local', 'Mot de passe administrateur par défaut', {
      conseil: 'Changez-le dans l’administration, sous Système → Accès et sécurité.',
    });
  // Clés des fournisseurs et jetons des modules : administration prioritaire sur .env.
  const preferences = new SessionPreferences(db);
  const localiveEnvUrl = config.localiveKey ? preferences.bindLocaliveEnv() : undefined;
  const localiveEnvKey = (url: string) => (url === localiveEnvUrl ? config.localiveKey : undefined);
  const envSecrets: Record<string, string | undefined> = {
    OPENAI_API_KEY: config.openaiKey,
    get LOCALIVE_API_KEY() {
      return localiveEnvKey(preferences.getLocalive().baseUrl);
    },
    // Une clé définie dans le fichier .env ne quitte jamais le serveur de ce même fichier.
    get [LIVE_SERVER_KEY]() {
      const account = preferences.getLiveAccount();
      return config.liveBaseUrl &&
        (account?.url ?? (preferences.getLiveBaseUrl() || config.liveBaseUrl)) ===
          config.liveBaseUrl
        ? config.liveServerKey
        : undefined;
    },
    CUSTOM_OPENAI_API_KEY: process.env.CUSTOM_OPENAI_API_KEY,
    CORNELIUS_METEO_CONCEPT_TOKEN: config.meteoConceptToken,
    CORNELIUS_PRIM_API_KEY: config.primApiKey,
    [TRIGGER_TOKEN_SECRET]: config.triggerToken,
  };
  const secretStore = new SecretStore(
    db,
    (name) => (name in envSecrets ? envSecrets[name] : process.env[name]),
    now,
  );
  for (const value of secretStore.values()) logs.addSecret(value);
  const openaiKey = () => secretStore.get('OPENAI_API_KEY');
  const customKey = () => secretStore.get('CUSTOM_OPENAI_API_KEY');
  const eraser = new PersonalDataEraser(db, config.databasePath, logs);
  normalizeOpening(preferences);
  const personality = new PersonalityRepository(db);
  const addonInstances = new AddonRepository(db);
  const actionRepository = new ActionRepository(db);
  const http = createHttpClient();
  // Modules installés depuis l'administration, chargés entre les livrés et le dossier local.
  let builtinIds: ReadonlySet<string> = new Set();
  const moduleStore = config.managedModulesDir
    ? new ModuleStore({
        directory: config.managedModulesDir,
        coreVersion,
        autoCheck: !!config.autoUpdateCheck,
        reservedIds: () => new Set([...reservedAddonIds, ...builtinIds]),
        logs,
      })
    : null;
  const {
    addons,
    rejected,
    origins: addonOrigins,
  } = await loadAddons({
    logs,
    externalRoot: config.modulesDir ?? null,
    managed: moduleStore?.plan() ?? [],
  });
  builtinIds = new Set(
    [...addonOrigins].filter(([, origin]) => origin === 'builtin').map(([id]) => id),
  );
  moduleStore?.setLoaded({
    loaded: new Map(
      addons.map((addon) => [
        addon.id,
        { version: addon.version, origin: addonOrigins.get(addon.id)! },
      ]),
    ),
    rejected,
    local: addons
      .filter((addon) => addonOrigins.get(addon.id) === 'local')
      .map((addon) => ({
        id: addon.id,
        name: addon.display?.name ?? addon.sourceLabel,
        version: addon.version,
      })),
    localDirectory:
      config.modulesDir && addons.some((addon) => addonOrigins.get(addon.id) === 'local')
        ? config.modulesDir
        : null,
  });
  const coreUpdater = new CoreUpdater({
    root: fileURLToPath(new URL('..', import.meta.url)),
    version: coreVersion,
    externallyManaged: !!config.updatesManagedExternally,
    systemd: startedBySystemd(),
    logs,
  });
  if (rejected.length > 0)
    logs.write('warn', 'addon', 'Modules ignorés au démarrage', {
      rejected: rejected.map((item) => item.name),
    });
  // Jetons déclarés par les modules : nom lu par le module, variable de .env, module.
  // Les secrets du cœur ne sont jamais prêtés à un module.
  const reservedSecrets = new Set([
    LIVE_SERVER_KEY,
    'OPENAI_API_KEY',
    'MISTRAL_API_KEY',
    'XAI_API_KEY',
    'LOCALIVE_API_KEY',
    'CUSTOM_OPENAI_API_KEY',
    'CORNELIUS_ADMIN_PASSWORD',
    'CORNELIUS_PERCEPTION_TOKEN',
    'CORNELIUS_IMAGE_GENERATION_TOKEN',
    TRIGGER_TOKEN_SECRET,
    MAIL_PASSWORD_SECRET,
  ]);
  const addonSecrets = new Map(
    addons.flatMap((addon) =>
      (addon.secrets ?? [])
        .filter((secret) => !reservedSecrets.has(secret.env))
        .map((secret) => [secret.name, { ...secret, addon }] as const),
    ),
  );
  // Un module désinstallé reste en mémoire jusqu’au redémarrage. Retirer ses champs
  // et refuser immédiatement toute nouvelle saisie, même depuis une page déjà ouverte.
  const moduleInstalled = (id: string) =>
    addonOrigins.get(id) !== 'repository' || !!moduleStore?.isLoadedInstall(id);
  const addonSecret = (name: string, instanceId?: string) => {
    const secret = addonSecrets.get(name);
    if (!secret) return undefined;
    if (instanceId && secret.perSource) {
      const sourceValue = secretStore.get(sourceSecretKey(instanceId, secret.name));
      if (sourceValue) return sourceValue;
    }
    return secretStore.get(secret.env);
  };
  // Fuseau du foyer donné aux modules ; un nom inconnu retombe sur celui de Paris.
  let timeZone = config.timeZone ?? defaultTimeZone;
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone });
  } catch {
    logs.write('warn', 'addon', 'Fuseau horaire inconnu, Europe/Paris utilisé', { timeZone });
    timeZone = defaultTimeZone;
  }
  const homeAssistant = new HomeAssistant(
    new HomeAssistantRepository(db),
    http,
    logs,
    undefined,
    timeZone,
  );
  const addonRuntime = new AddonRuntime({
    addons,
    instances: addonInstances,
    http,
    logs,
    now,
    secretSource: addonSecret,
    timeZone,
    homeAssistant,
  });
  const actionExecutor = new ActionExecutor(actionRepository, http, logs, Date.now, () =>
    actionSecrets(
      Object.fromEntries([...addonSecrets.keys()].map((name) => [name, addonSecret(name)])),
      process.env,
    ),
  );
  homeAssistant.start();
  const imageGeneration = new ImageGeneration(
    db,
    true,
    () => broadcastDevices(),
    logs,
    now,
    // À côté de la base, comme l’écran de veille : ce dossier est vidé au démarrage, et une
    // seconde instance (essai, base en mémoire) ne doit jamais purger les images du vrai miroir.
    config.databasePath === ':memory:'
      ? mkdtempSync(join(tmpdir(), 'cornelius-images-'))
      : join(dirname(config.databasePath), 'generated-images'),
  );
  // Raspberry Pi : pas de générateur local, les images passent par OpenAI.
  if (config.machine?.small) imageGeneration.restrictToOpenAI(smallMachineReason(config.machine));
  const mailRepository = new MailRepository(db, now);
  const mailer = new Mailer(
    mailRepository,
    () => secretStore.get(MAIL_PASSWORD_SECRET),
    imageGeneration,
    logs,
    now,
    options.mailTransport,
  );
  const alarms = new Alarms(new AlarmsRepository(db, now), timeZone, logs, now);
  const alarmTools = new AlarmTools(alarms, now);
  // Lecteur audio du miroir : la page doit être là pour jouer (contrôleur créé plus bas).
  const player = new Player({
    logs,
    now,
    // Enceintes de Home Assistant : mêmes règles qu’une commande (sélection, personnes reconnues).
    remote: {
      media: (entityId, action, signal, recognized) =>
        homeAssistant.media(entityId, action, signal, recognized),
      mediaVolume: (entityId, signal) => homeAssistant.mediaVolume(entityId, signal),
    },
    mirrorConnected: () => controller.isBrowserConnected(),
    // Reprendre : le module est encore chargé et sa source encore active.
    available: (request) =>
      !!addonRuntime.get(request.addonId) &&
      addonInstances
        .listInstances()
        .some(
          (instance) =>
            instance.enabled &&
            instance.addonId === request.addonId &&
            instance.ref === request.instanceRef,
        ),
  });
  homeAssistant.player = player;
  const agents = new Agents(new AgentRepository(db, now), new HermesClient(http, now), now);
  const initialKey = openaiKey();
  const voice = new VoiceSelection(preferences, secretStore, config.liveBaseUrl ?? '', logs);
  const usesCompatibleServer = () =>
    voice.provider === 'openai' && voice.endpoint().kind !== 'openai';
  const delegationModel = () => (usesCompatibleServer() ? controller.getDelegationModel() : '');
  const plainMemoryExtractor = (provider: MemoryFallback) => {
    if (provider === 'none') return null;
    const key = secretStore.get(provider === 'mistral' ? 'MISTRAL_API_KEY' : 'OPENAI_API_KEY');
    return !key
      ? null
      : provider === 'mistral'
        ? createMistralMemoryExtractor(key)
        : createMemoryExtractor(key);
  };
  const configuredMemoryExtractor = () => {
    const settings = customProvider.get();
    if (settings.memoryProvider !== 'custom') return plainMemoryExtractor(settings.memoryProvider);
    const fallback = plainMemoryExtractor(settings.memoryFallback);
    const key = customKey();
    if (!key || !settings.baseUrl || !settings.memoryModel) return fallback;
    return withMemoryFallback(
      createCompatibleMemoryExtractor(key, settings.baseUrl, settings.memoryModel),
      fallback,
    );
  };
  const homeSelector = new HomeAssistantSelector(() => {
    if (preferences.getOpenAIBlocked()) return null;
    const settings = customProvider.get();
    const key =
      settings.memoryProvider === 'custom'
        ? customKey()
        : secretStore.get(
            settings.memoryProvider === 'mistral' ? 'MISTRAL_API_KEY' : 'OPENAI_API_KEY',
          );
    return selectionProvider(settings, key);
  }, options.homeAssistantSelectionFetch);
  const makeImageCreator = options.openaiImageCreator ?? createOpenAIImageCreator;
  let openaiImageCreator = initialKey ? makeImageCreator(initialKey) : null;
  imageGeneration.useOpenAI({
    creator: () => openaiImageCreator,
    blocked: () => preferences.getOpenAIBlocked(),
  });
  // Sorties du lecteur : seules les enceintes encore cochées dans Home Assistant comptent.
  const playerOutputs = new PlayerOutputsRepository(db);
  const activeOutputs = () => {
    const allowed = new Set(homeAssistant.mediaPlayers().map((entity) => entity.id));
    const settings = playerOutputs.get();
    const outputs = settings.outputs.filter((output) => allowed.has(output.entityId));
    const fallback = outputs.find(
      (output) =>
        settings.defaultRoom !== null && roomKey(output.room) === roomKey(settings.defaultRoom),
    );
    return { outputs, fallback: fallback ?? null };
  };
  const playerOutputsBridge = {
    rooms: () => activeOutputs().outputs.map((output) => output.room),
    resolve: (room: string | null) => {
      const { outputs, fallback } = activeOutputs();
      if (room === null) return { speaker: fallback };
      if (roomKey(room) === roomKey(MIRROR_ROOM)) return { speaker: null };
      const match = outputs.find((output) => roomKey(output.room) === roomKey(room));
      if (match) return { speaker: match };
      return {
        error: outputs.length
          ? `Pas d’enceinte « ${room} ». Pièces possibles : ${[...outputs.map((output) => output.room), MIRROR_ROOM].join(', ')}.`
          : 'Aucune enceinte de Home Assistant n’est réglée : la lecture se fait sur le miroir.',
      };
    },
  };
  const live = new LiveTransport(
    voice.gateway(),
    () => preferences.getOpenAIBlocked(),
    logs,
    {
      addons: addonRuntime,
      actions: actionExecutor,
      homeAssistant,
      agents,
      imageGeneration,
      mail: mailer,
      alarms: alarmTools,
      player,
      playerOutputs: playerOutputsBridge,
      personality: (id) => personality.get(id),
      delegationModel,
      // Localive peut imposer la pause en cas de partage. Ne rien transmettre à OpenAI.
      waitForReply: () =>
        voice.provider === 'localive' || usesCompatibleServer()
          ? controller.isWaitForReply()
          : undefined,
      // Après redémarrage, la session peut aussi identifier Localive avant le prochain /models.
      isLocalive: () => usesCompatibleServer() && voice.models.current.localive,
      usesCompatibleServer,
      onLocaliveDetected: () => {
        if (usesCompatibleServer()) voice.models.markLocalive();
      },
    },
    now,
  );
  const initialProvider = preferences.getVoiceProvider();
  const voiceAvailable = voice.available();
  logs.write(
    !voiceAvailable ? 'warn' : 'info',
    initialProvider,
    preferences.getOpenAIBlocked()
      ? 'Connexions IA bloquées par l’administration'
      : voiceAvailable
        ? 'Fournisseur vocal configuré pour la prochaine conversation'
        : `Clé ${usesCompatibleServer() ? 'du serveur Live' : voiceProviderName(initialProvider)} absente`,
  );
  const voiceUsage = new VoiceUsage(
    db,
    now,
    () => timeZone,
    () => preferences.getVoiceProvider(),
  );
  // Chaque conversation ouverte chez le fournisseur s’ajoute au temps du jour, par fournisseur.
  const recordVoiceUsage = voiceUsageMeasure(
    voiceUsage,
    () => live.provider(),
    (error) =>
      logs.write('warn', 'mesure', 'Temps de conversation non enregistré', {
        error: error instanceof Error ? error.message : String(error),
      }),
  );
  const controller = new SessionController(profiles, live, now, preferences, (name, details) => {
    logs.write('info', 'mesure', name, details);
    recordVoiceUsage(name, details);
  });
  controller.setSetup({
    openaiKey: !!initialKey,
    mistralKey: !!secretStore.get('MISTRAL_API_KEY'),
    voiceKey: voice.available(),
    compatibleLive: usesCompatibleServer() || undefined,
  });
  const screensaver = new ScreensaverLibrary(
    db,
    options.screensaverRoot ??
      // À côté de la base (data/screensaver) ; une base en mémoire (tests) a son dossier jetable.
      (config.databasePath === ':memory:'
        ? mkdtempSync(join(tmpdir(), 'cornelius-screensaver-'))
        : join(dirname(config.databasePath), 'screensaver')),
    logs,
    now,
    options.screensaverFetch,
  );
  const googlePhotos = new GooglePhotosAlbum(db, options.screensaverFetch, now, (details) => {
    logs.write('warn', 'screensaver', 'Échec de lecture de l’album Google Photos', details);
  });
  if (options.timers !== false) googlePhotos.start();
  imageGeneration.onActivity((activity) => controller.setImageActivity(activity));
  const ambient = new AmbientModules(
    addonRuntime,
    () => controller.snapshot().state,
    () => controller.publish(),
    now,
  );
  controller.setAmbientProjection((state) => ambient.view(state));
  controller.setAlarmsProjection((state) => alarms.mirrorView(state));
  alarms.onChange(() => controller.publish());
  controller.setPlayerProjection(() => player.mirrorView());
  player.onChange(() => controller.publish());
  // Annonces vocales de Home Assistant : la voix du fournisseur choisi, jamais un autre.
  const announceRepository = new AnnounceRepository(db, now, () => timeZone);
  const announceProvider = () => {
    const id = preferences.getVoiceProvider();
    const unsupported =
      id === 'localive'
        ? LOCALIVE_ANNOUNCE_UNAVAILABLE
        : voice.key(id)
          ? null
          : `Clé ${usesCompatibleServer() ? 'du serveur Live' : voiceProviderName(id)} absente : le fournisseur vocal choisi ne peut pas lire l’annonce.`;
    return { id, unsupported };
  };
  const announcer = new Announcer({
    settings: () => announceRepository.get(),
    blocked: () => preferences.getOpenAIBlocked(),
    conversationActive: () =>
      ['connecting', 'ready', 'closing'].includes(controller.snapshot().state.session.phase),
    mirrorConnected: () => controller.isBrowserConnected(),
    provider: announceProvider,
    synthesize: (text) => {
      const id = preferences.getVoiceProvider();
      return synthesizeAnnouncement(text, {
        provider: id,
        key: voice.key(id),
        liveBaseUrl: voice.endpoint().effectiveBaseUrl,
        liveVoice: controller.getSpeechVoice(),
        xaiVoice: preferences.getXaiVoice(),
      });
    },
    record: (provider, characters) => announceRepository.add(provider, characters),
    logs,
  });
  controller.setAnnounceProjection(() => announcer.mirrorView());
  // Une enceinte qui joue baisse aussi pendant une annonce, comme la radio du miroir.
  let announcing = false;
  announcer.onChange(() => {
    controller.publish();
    const playing = announcer.mirrorView() !== null;
    if (playing === announcing) return;
    announcing = playing;
    void player.announcement(playing).catch(() => undefined);
  });
  // Une enceinte qui joue baisse pendant une conversation, puis retrouve son volume.
  let conversationOpen = false;
  controller.subscribe((event) => {
    const open = ['connecting', 'ready'].includes(event.state.session.phase);
    if (open === conversationOpen) return;
    conversationOpen = open;
    void player.conversation(open).catch(() => undefined);
  });
  controller.setBrowserAudioReady(false);
  live.attach(controller);
  agents.onCapabilitiesChanged = (profileId) => live.refreshAgentTools(profileId);
  agents.onConnectionChanged = (profileId) => controller.agentsChanged(profileId);
  homeAssistant.onAliasesChanged = () => controller.homeAssistantChanged();
  const memory = new PersonalMemory(
    new MemoryRepository(db, now),
    controller,
    options.memoryExtractor ?? configuredMemoryExtractor(),
    now,
    logs,
  );
  live.attachMemory(memory);
  secretStore.onChange((name) => {
    const value = secretStore.get(name);
    logs.addSecret(value);
    if (['OPENAI_API_KEY', 'CUSTOM_OPENAI_API_KEY', 'MISTRAL_API_KEY'].includes(name))
      homeSelector.cancel();
    if (name === 'OPENAI_API_KEY' || name === LIVE_SERVER_KEY) {
      voice.retireLegacyKey();
      voice.models.clear();
    }
    if (name === 'OPENAI_API_KEY') {
      openaiImageCreator = value ? makeImageCreator(value) : null;
      controller.setSetup({ openaiKey: !!value });
    }
    if (name === 'CUSTOM_OPENAI_API_KEY') {
      customProvider.clearModels();
      if (!options.memoryExtractor) memory.setExtractor(configuredMemoryExtractor());
    }
    if (name === 'LOCALIVE_API_KEY') voice.cancelLocalive();
    if (
      name === voiceProviderKey(voice.provider) ||
      (voice.provider === 'openai' && name === LIVE_SERVER_KEY)
    ) {
      live.setGateway(voice.gateway());
      controller.setSetup({ voiceKey: voice.available() });
    }
    if (name === 'OPENAI_API_KEY' || name === 'MISTRAL_API_KEY' || name === 'XAI_API_KEY') {
      if (!options.memoryExtractor) memory.setExtractor(configuredMemoryExtractor());
      controller.setSetup({
        mistralKey: !!secretStore.get('MISTRAL_API_KEY'),
        voiceKey: voice.available(),
      });
    }
    logs.write('info', 'local', value ? 'Clé enregistrée' : 'Clé retirée', {
      name,
      source: secretStore.source(name),
    });
    broadcastDevices();
  });
  let lastDeviceLog = '';
  let faceEnrolling = false;
  let voiceEnrolling = false;
  let imageGenerationRuntime!: ImageGenerationRuntime;
  const perception = new PerceptionBridge(
    db,
    controller,
    () => {
      const status = devices();
      const details = {
        connected: status.perception.connected,
        diagnostic: status.perception.diagnostic,
        cameraError: status.perception.camera.error,
      };
      const signature = JSON.stringify(details);
      if (signature !== lastDeviceLog) {
        lastDeviceLog = signature;
        logs.write(
          details.diagnostic || details.cameraError || !details.connected ? 'warn' : 'info',
          'perception',
          'État des périphériques locaux',
          details,
        );
      }
      broadcast({ schemaVersion: 1, type: 'devices', status }, true);
      if (kiosk?.socket.readyState === 1)
        kiosk.socket.send(JSON.stringify(perception.browserCameraConfig()));
      // Ne pas recharger le navigateur qui fournit les images du visage ou le son de la voix.
      const face = perception.enrollingFace();
      const voice = perception.enrollingVoice();
      if (face !== faceEnrolling || voice !== voiceEnrolling) {
        faceEnrolling = face;
        voiceEnrolling = voice;
        controller.publish();
      }
    },
    now,
    // Raspberry Pi : les visages sont cherchés sur une image réduite, reconnus sur l’image entière.
    config.machine?.small ? SMALL_MACHINE_DETECTION_WIDTH : null,
  );
  controller.setFaceEnrollmentProjection(() => perception.enrollingFace());
  controller.setVoiceEnrollmentProjection(() => perception.enrollingVoice());
  // Miroir et satellites entendent parfois le même « Cornelius » : le meilleur score l’emporte.
  const wakeArbiter = new WakeArbiter(
    () => perception.wakeStreamCount(),
    undefined,
    undefined,
    undefined,
    (error) => logs.write('error', 'session', 'Ouverture au mot d’appel en échec', { error }),
  );
  const satelliteStore = new SatelliteStore(db, now);
  const satellites = new SatelliteHub({
    store: satelliteStore,
    now,
    perception,
    arbiter: wakeArbiter,
    controller,
    logs,
    live,
    heartbeat: options.timers !== false,
  });
  const satelliteGestures = new SatelliteGestures({
    db,
    store: satelliteStore,
    hub: satellites,
    controller,
    home: homeAssistant,
  });
  satellites.onGesture((id, gesture, current) => satelliteGestures.receive(id, gesture, current));
  live.attachSatelliteOutput((satelliteId, pcm) => satellites.play(satelliteId, pcm));
  live.attachSatelliteVolume((satelliteId, args) =>
    setSatelliteVolume(satelliteStore, satellites, satelliteId, args),
  );
  // Un minuteur demandé dans la cuisine sonne dans la cuisine, si son satellite sait sonner.
  satellites.attachAlarms({
    ringingOn: (satelliteId) => alarms.ringingOn(satelliteId),
    sound: () => alarms.settings().sound,
    stopOn: (satelliteId) => alarms.stopOn(satelliteId),
    targetsChanged: () => alarms.setRingTargets((target) => satellites.rings(target)),
  });
  alarms.onChange(() => satellites.syncRing());
  const devices = () => {
    const local = perception.snapshot();
    return {
      presenceTimings: controller.getPresenceTimings(),
      machine: config.machine,
      apiConfigured: voice.available(),
      perceptionConfigured: !!config.perceptionToken,
      defaultPassword: defaultPassword(),
      enrolledFaces: local.enrolledProfileIds.length,
      network: config.lan
        ? {
            lan: true,
            urls: localAddresses().map((address) => `https://${address}:${config.httpsPort}`),
            fingerprint: config.tlsFingerprint ?? null,
            keyFingerprint: config.tlsKeyFingerprint ?? null,
            trustedDevices: trustedDevices.count(),
          }
        : { lan: false, urls: [], fingerprint: null, trustedDevices: 0 },
      imageGeneration: {
        ...imageGeneration.snapshot(),
        installations: imageGenerationRuntime?.snapshot() ?? undefined,
      },
      perception: {
        ...local,
        vision: { ...vision.snapshot(), downloads: downloads.snapshot() },
      },
    };
  };
  const downloads: ModelDownloads = new ModelDownloads(
    () => broadcastDevices(),
    () => {
      vision.modelInstalled();
      perception.syncCamera();
    },
    undefined,
    options.modelLauncher,
  );
  const vision = new VisionBridge(
    db,
    controller,
    () => {
      broadcastDevices();
    },
    now,
    undefined,
    (name, details) =>
      logs.write(name === 'vision_echec' ? 'warn' : 'info', 'mesure', name, details),
    () => downloads.isInstalled(),
  );
  downloads.setDevice(vision.snapshot().device);
  // Raspberry Pi : la description de la scène est trop lourde, seule la reconnaissance reste.
  if (config.machine?.small) vision.restrict(smallMachineReason(config.machine));
  imageGenerationRuntime = new ImageGenerationRuntime(
    imageGeneration,
    () => broadcastDevices(),
    imageGenerationToken,
    config.origins[0] ?? 'http://127.0.0.1:3000',
    options.imageGenerationRoot,
    options.imageInstallerLauncher,
    options.imageWorkerLauncher,
  );
  perception.useVision(vision);
  live.attachVision(vision);
  vision.attachAppender(live);
  // Mode voix : avec la reconnaissance, caméra allumée en permanence pour reconnaître la
  // personne dès « Cornelius » ; avec la seule vision locale, allumée pendant la conversation ;
  // sinon éteinte. Modes caméra : toujours allumée.
  perception.setCameraPolicy(() => {
    const session = controller.sessionState();
    if (session.mode !== 4) return true;
    // Reconnaissance par la caméra en veille, sauf option « caméra seulement au mot d’appel ».
    if (controller.isVoiceRecognitionEnabled() && !controller.isCameraOnWake()) return true;
    // La confirmation d’une voix reconnue doit aussi fonctionner quand la vision est éteinte.
    if (
      !vision.isEnabled() &&
      !controller.isVoiceRecognitionEnabled() &&
      !controller.isCameraOnWake() &&
      !controller.voiceNeedsCamera()
    )
      return false;
    // « Cornelius » entendu sans voix reconnue (membres) : la caméra cherche un visage connu.
    if (controller.isWakeCheckPending()) return true;
    // Une conversation de satellite se tient dans une autre pièce : la caméra n’a rien à voir.
    if (!['connecting', 'ready'].includes(session.phase) || session.satellite) return false;
    return true;
  });
  const app = Fastify({ logger: false, bodyLimit: 16_384, requestTimeout: 10_000 });
  // Sessions administrateur en mémoire (un redémarrage les ferme), avec une expiration
  // glissante : chaque requête authentifiée repousse la fin d’une heure. La table reste rangée
  // de la moins récemment utilisée à la plus récente : au-delà de maxAdminSessions, une
  // nouvelle connexion ferme la plus ancienne au lieu de refuser le bon mot de passe.
  const adminSessionSeconds = 3600;
  const maxAdminSessions = 64;
  const sessions = new Map<string, number>();
  const clients = new Map<
    WebSocket,
    { role: Role; sessionId: string | null; kioskId: string | null; remote: boolean }
  >();
  let kiosk: { socket: WebSocket; kioskId: string } | null = null;
  // Page du miroir qui a déclaré son média, pour distinguer une reconnexion d’un rechargement.
  let kioskPage: string | null = null;
  const cookieName = (role: Role) => `cornelius_${role}`;
  const adminCookie = cookieName('admin');
  const kioskCookie = cookieName('kiosk');

  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  await app.register(websocket, { options: { maxPayload: 256_000 } });

  function purgeSessions() {
    for (const [id, expiresAt] of sessions) if (expiresAt <= now()) sessions.delete(id);
  }

  function adminIdentity(request: FastifyRequest): string | null {
    const id = request.cookies[adminCookie];
    const expiresAt = id ? sessions.get(id) : undefined;
    if (!id || expiresAt === undefined || expiresAt <= now()) return null;
    return id;
  }

  /** Ouvre ou prolonge une session : une heure à partir de maintenant, côté serveur et cookie. */
  function extendAdminSession(id: string, request: FastifyRequest, reply: FastifyReply) {
    // Retirer puis remettre la place en fin de table : elle devient la plus récente.
    sessions.delete(id);
    sessions.set(id, now() + adminSessionSeconds * 1000);
    // La réponse d’ouverture d’un WebSocket ne transporte pas d’en-têtes : seul le serveur
    // prolonge alors la session.
    if (request.ws) return;
    reply.setCookie(adminCookie, id, {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: config.secureCookies || request.protocol === 'https' || viaPortable(request),
      maxAge: adminSessionSeconds,
    });
  }

  /** Ferme une session et les pages d’administration qui l’utilisent encore. */
  function closeAdminSession(id: string) {
    sessions.delete(id);
    for (const [socket, client] of clients)
      if (client.sessionId === id) socket.close(1008, 'Déconnexion');
  }

  // Le miroir est public sur le poste : ce cookie n’est qu’un identifiant de corrélation.
  function kioskIdentity(request: FastifyRequest, reply?: FastifyReply): string {
    const id = request.cookies[kioskCookie] || randomBytes(16).toString('base64url');
    // Renouvelé à chaque ouverture ou reconnexion : au bout d’un an, un miroir jamais éteint
    // perdait son identité, et une tablette redemandait le mot de passe.
    reply?.setCookie(kioskCookie, id, {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: config.secureCookies || request.protocol === 'https' || viaPortable(request),
      maxAge: 365 * 24 * 3600,
    });
    return id;
  }

  function clientActive(client: { role: Role; sessionId: string | null }): boolean {
    if (client.role === 'kiosk') return true;
    const expiresAt = client.sessionId ? sessions.get(client.sessionId) : undefined;
    return expiresAt !== undefined && expiresAt > now();
  }

  const requireAdmin = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const id = adminIdentity(request);
    if (id) return extendAdminSession(id, request, reply);
    await reply.code(401).send({ error: 'Connexion administrateur requise.' });
  };

  /**
   * La requête vient de la boucle locale. Une requête sans socket ne vient pas du réseau :
   * elle est injectée dans le processus (tests, WebSocket simulés).
   */
  function fromLoopback(request: FastifyRequest): boolean {
    if (viaPortable(request) || forwarded(request) || loopbackShared()) return false;
    const socket = request.raw.socket as { remoteAddress?: string } | undefined;
    return !socket || isLoopback(socket.remoteAddress);
  }
  /**
   * La requête a été relayée par un mandataire (`tailscale serve` pose toujours
   * X-Forwarded-For) : elle vient d'ailleurs, quel que soit son `Host`, que le client choisit
   * librement. Un processus local qui ajouterait cet en-tête ne ferait que perdre des droits.
   */
  function forwarded(request: FastifyRequest): boolean {
    return request.headers['x-forwarded-for'] !== undefined;
  }
  /**
   * tailscaled relaie vers la boucle locale de Cornelius (installation native, ou conteneur en
   * `network_mode: service:cornelius`) sans un TUN du noyau dont on soit sûr : en espace
   * utilisateur, une connexion directe d'un pair à l'adresse Tailscale du nœud
   * (`http://100.x.y.z:3000` ou `https://100.x.y.z:3443`) arrive depuis la boucle locale, sans
   * X-Forwarded-For, réseau local ouvert ou fermé. La boucle locale n'est alors plus la
   * machine : tout client passe par l'autorisation d'un appareil. Elle ne le redevient que si
   * tailscaled a dit utiliser un TUN du noyau (une connexion directe y garde l'adresse 100.x du
   * pair) ; tant qu'il n'a pas répondu, le mode est inconnu et la boucle locale reste partagée.
   * Une cible hors de la boucle locale (Tailscale dans son propre conteneur,
   * `cornelius-serveur:3443`) n'y touche pas.
   */
  function loopbackShared(): boolean {
    return portable.configured && portable.targetOnLoopback() && !portable.kernelTun();
  }
  /**
   * La requête arrive par Cornelius portable : son hôte est le nom de Cornelius sur le réseau
   * privé Tailscale. `tailscaled` la relaie depuis la boucle locale (ou depuis son conteneur) :
   * elle vient pourtant d'un téléphone. Elle n'est donc jamais traitée comme venant de la
   * machine, et passe par l'autorisation d'un appareil, comme un appareil du réseau local.
   */
  function viaPortable(request: FastifyRequest): boolean {
    const host = request.hostname.toLowerCase();
    return portable.hostnames().some((name) => name.toLowerCase() === host);
  }
  /**
   * La requête vient de l'ordinateur du miroir, qui n'a besoin d'aucune autorisation. Sans
   * confiance dans la boucle locale (CORNELIUS_TRUST_LOOPBACK=0), elle est traitée comme un
   * appareil du réseau local.
   */
  function fromMachine(request: FastifyRequest): boolean {
    return config.trustLoopback !== false && fromLoopback(request);
  }
  const lanPairingMessage =
    'Appareil non autorisé : connectez-vous une fois avec le mot de passe administrateur pour en faire un miroir.';
  /** Pages, fichiers de l'interface et connexion : servis à tout appareil du réseau local. */
  function lanPublic(path: string): boolean {
    if (['/api/health', '/api/auth', '/api/login', '/api/logout'].includes(path)) return true;
    return !(
      path.startsWith('/api/') ||
      path.startsWith('/events') ||
      path.startsWith('/audio') ||
      path.startsWith('/wake-audio') ||
      path.startsWith('/voice-audio') ||
      path.startsWith('/camera-stream')
    );
  }
  function lanAuthorized(request: FastifyRequest): boolean {
    return !!adminIdentity(request) || trustedDevices.has(request.cookies[kioskCookie]);
  }

  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Frame-Options', 'DENY');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    // Clients : la machine elle-même, et le réseau local quand il est ouvert. Une adresse
    // publique (port redirigé par un routeur) est toujours refusée.
    const lan = config.lan === true;
    // Cornelius portable : relayé par tailscaled depuis la boucle locale, même quand le réseau
    // local est fermé (CORNELIUS_LAN=0), ou depuis son conteneur (adresse privée) quand il est
    // ouvert. Son nom vient de tailscaled : il est accepté sans CORNELIUS_ALLOWED_HOSTS. Une
    // requête relayée depuis la boucle locale avec un autre nom passe aussi, mais comme un
    // appareil distant : elle demande une autorisation (voir forwarded).
    const remote = request.raw.socket?.remoteAddress;
    const relayedLocally = isLoopback(remote) && forwarded(request);
    const portableRelay =
      viaPortable(request) && (isLoopback(remote) || (lan && isPrivateAddress(remote)));
    if (
      !portableRelay &&
      !relayedLocally &&
      !fromLoopback(request) &&
      !(lan && isPrivateAddress(remote))
    )
      return reply.code(403).send({ error: 'Accès réservé au réseau local.' });
    if (!portableRelay && !allowedHostname(request.hostname, lan, config.allowedHosts ?? []))
      return reply.code(403).send({ error: 'Hôte non autorisé.' });
    // Tous les contrôles ci-dessous lisent le chemin décodé, celui que le routeur servira.
    const path = requestPath(request.url);
    if (path === null) return reply.code(400).send({ error: 'Adresse invalide.' });
    // Les images du satellite restent sur le réseau local, jamais via le relais portable.
    if (path === '/satellite-camera' && (portableRelay || forwarded(request)))
      return reply.code(403).send({ error: 'Caméra réservée au réseau local.' });
    // La perception et le générateur d'images tournent sur la machine : jamais par le réseau.
    if (
      (path.startsWith('/perception') || path.startsWith('/image-generation')) &&
      !fromLoopback(request)
    )
      return reply.code(403).send({ error: 'Réservé à cet ordinateur.' });
    // Déclencheurs externes (Home Assistant) : leur jeton remplace cookie et origine.
    if (triggerRoute(path)) return;
    // Le miroir n'a pas de mot de passe sur la machine. Depuis un autre appareil, ses données
    // (état, son, événements) demandent une session d'administration ou un appareil autorisé.
    if (!fromMachine(request) && !lanPublic(path) && !lanAuthorized(request))
      return reply.code(401).send({ error: lanPairingMessage });
    const origin = request.headers.origin;
    const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    // Même origine que la page (miroir ou administration ouverts depuis un autre appareil).
    // Par Cornelius portable, le navigateur parle HTTPS à tailscaled, qui peut relayer en HTTP.
    const sameOrigin =
      origin === `${request.protocol}://${request.host}` ||
      (portableRelay && origin === `https://${request.host}`);
    if (
      (origin && !config.origins.includes(origin) && !sameOrigin) ||
      ((mutation ||
        path.startsWith('/events') ||
        path.startsWith('/perception') ||
        path.startsWith('/audio') ||
        path.startsWith('/wake-audio') ||
        path.startsWith('/voice-audio') ||
        path.startsWith('/camera-stream')) &&
        !origin)
    ) {
      return reply.code(403).send({ error: 'Origine non autorisée.' });
    }
  });

  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/assets/') && reply.statusCode === 200)
      reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    return payload;
  });

  app.setErrorHandler((error, _request, reply) => {
    logs.write('error', 'local', 'Erreur de traitement HTTP', {
      requestId: _request.id,
      route: _request.routeOptions.url,
      error,
    });
    const statusCode = (error as { statusCode?: number }).statusCode;
    const status = statusCode && statusCode >= 400 && statusCode < 500 ? statusCode : 500;
    const messages: Record<number, string> = {
      413: 'Envoi trop volumineux.',
      429: 'Trop de demandes en peu de temps. Attendez une minute, puis réessayez.',
      500: 'Erreur interne.',
    };
    reply.code(status).send({ error: messages[status] ?? 'Requête invalide.' });
  });

  app.get(
    '/image-generation',
    {
      websocket: true,
      preValidation: async (request, reply) => {
        const allowed = equalSecret(
          String(request.headers.authorization ?? ''),
          'Bearer ' + imageGenerationToken,
        );
        if (!allowed) return reply.code(403).send({ error: 'Générateur non autorisé.' });
      },
    },
    (socket) => imageGeneration.connect(socket),
  );

  app.get<{ Params: { id: string } }>('/api/generated-images/:id.webp', async (request, reply) => {
    const file = imageGeneration.generatedFile(request.params.id);
    if (!file) return reply.code(404).send({ error: 'Image introuvable.' });
    return reply
      .type('image/webp')
      .header('Cache-Control', 'private, max-age=300')
      .send(readFileSync(file));
  });

  function currentKiosk(req: FastifyRequest): boolean {
    return !!kiosk && !!req.cookies[kioskCookie] && kiosk.kioskId === req.cookies[kioskCookie];
  }
  /** Seul l’onglet courant du miroir joue, accuse réception et commande ce qui s’y trouve. */
  const requireMirror = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!currentKiosk(req))
      await reply.code(409).send({ error: 'Un autre onglet affiche déjà le miroir.' });
  };
  registerPlayer(app, {
    player,
    logs,
    requireAdmin,
    kiosk: requireMirror,
  });
  const perceptionKeeper = new PerceptionKeeper(logs);
  registerHardware(app, {
    logs,
    live,
    controller,
    perception,
    perceptionKeeper,
    wakeArbiter,
    vision,
    downloads,
    requireAdmin,
    devices,
    currentKiosk,
    workerAuthorized: (req) =>
      !!config.perceptionToken &&
      equalSecret(String(req.headers.authorization ?? ''), 'Bearer ' + config.perceptionToken),
    faceForgotten: (profileId) => eraser.faceForgotten(profileId),
    voiceForgotten: (profileId) => eraser.voiceForgotten(profileId),
  });
  perception.onVoiceIdentified = (interactionId, profileId) =>
    controller.voiceIdentified(interactionId, profileId);

  registerHomeAssistant(
    app,
    homeAssistant,
    homeSelector,
    requireAdmin,
    { currentKiosk, controller },
    () => {
      homeSelector.cancel();
      ambient.invalidate(addonRuntime.homeAssistantChanged());
      controller.homeAssistantChanged();
    },
  );
  satelliteGestures.register(app, requireAdmin);
  registerAgents(app, agents, requireAdmin);
  registerScreensaver(app, screensaver, controller, requireAdmin, googlePhotos);
  const satellitePairing = new SatellitePairing(logs, now);
  registerSatellites(app, {
    store: satelliteStore,
    hub: satellites,
    pairing: satellitePairing,
    onRemove: (id) => satelliteGestures.forget(id),
    profiles,
    requireAdmin,
  });
  // L’outil vocal suit le serveur et la liste des destinataires : la conversation est relancée.
  let mailTools = JSON.stringify(mailer.tools(null));
  const mailChanged = () => {
    const next = JSON.stringify(mailer.tools(null));
    if (next === mailTools) return;
    mailTools = next;
    controller.restart('Réglage d’e-mail modifié.');
  };
  secretStore.onChange((name) => {
    if (name === MAIL_PASSWORD_SECRET) mailChanged();
  });
  registerMail(app, {
    mailer,
    store: mailRepository,
    profiles,
    secrets: secretStore,
    requireAdmin,
    onChanged: mailChanged,
  });
  // Activer ou couper les alarmes ajoute ou retire leurs outils : la conversation est relancée.
  let alarmsEnabled = alarms.settings().enabled;
  registerAlarms(app, {
    alarms,
    profiles,
    requireAdmin,
    kiosk: requireMirror,
    onSettingsChanged: () => {
      const enabled = alarms.settings().enabled;
      if (enabled === alarmsEnabled) return;
      alarmsEnabled = enabled;
      controller.restart('Réglage des alarmes modifié.');
    },
  });
  // Recherche quotidienne des mises à jour (Cornelius et dépôts), sans rien appliquer.
  let updateTimer: NodeJS.Timeout | null = null;
  if (config.autoUpdateCheck) {
    const checkUpdates = () => {
      void coreUpdater.check();
      void moduleStore?.checkAll();
      updateTimer = setTimeout(checkUpdates, 24 * 3_600_000);
      updateTimer.unref();
    };
    updateTimer = setTimeout(checkUpdates, 120_000);
    updateTimer.unref();
  }
  registerModuleStore(app, {
    store: moduleStore,
    core: coreUpdater,
    coreVersion,
    instances: addonInstances,
    secrets: secretStore,
    requireAdmin,
  });
  registerAddons(app, {
    runtime: addonRuntime,
    actions: actionExecutor,
    instances: addonInstances,
    actionRepository,
    profiles,
    logs,
    secrets: secretStore,
    rejectedAddons: rejected,
    moduleInstalled,
    canConfigureSecret: (id, name, env) => {
      const declared = addonSecrets.get(name);
      return declared?.addon.id === id && declared.env === env && moduleInstalled(id);
    },
    requireAdmin,
    onChanged: () => {
      ambient.tick();
      controller.publish();
    },
  });

  const imageGenerationSettings = compile<{
    enabled?: boolean;
    preload?: boolean;
    model?: ImageGenerationModel;
    sanaSteps?: 2 | 4;
    illustrateCards?: boolean;
    provider?: ImageGenerationProvider;
    openaiModel?: OpenAIImageModel;
    openaiQuality?: OpenAIImageQuality;
  }>({
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      enabled: { type: 'boolean' },
      preload: { type: 'boolean' },
      model: { enum: [...IMAGE_GENERATION_MODELS] },
      sanaSteps: { enum: [2, 4] },
      illustrateCards: { type: 'boolean' },
      provider: { enum: [...IMAGE_GENERATION_PROVIDERS] },
      openaiModel: { enum: [...OPENAI_IMAGE_MODELS] },
      openaiQuality: { enum: [...OPENAI_IMAGE_QUALITIES] },
    },
  });
  app.patch('/api/admin/image-generation', { preHandler: requireAdmin }, async (request, reply) => {
    if (!imageGenerationSettings(request.body))
      return reply.code(400).send({ error: 'Réglage de génération invalide.' });
    try {
      const enabledChanged =
        request.body.enabled !== undefined &&
        request.body.enabled !== imageGeneration.snapshot().enabled;
      // La description de l’outil change avec le moteur : la conversation en cours est relancée.
      const providerChanged =
        request.body.provider !== undefined &&
        request.body.provider !== imageGeneration.snapshot().provider &&
        imageGeneration.snapshot().enabled;
      if (request.body.provider !== undefined) imageGeneration.setProvider(request.body.provider);
      if (request.body.openaiModel !== undefined)
        imageGeneration.setOpenAIModel(request.body.openaiModel);
      if (request.body.openaiQuality !== undefined)
        imageGeneration.setOpenAIQuality(request.body.openaiQuality);
      if (request.body.model !== undefined) imageGeneration.setModel(request.body.model);
      if (request.body.sanaSteps !== undefined)
        imageGeneration.setSanaSteps(request.body.sanaSteps);
      if (request.body.illustrateCards !== undefined)
        imageGeneration.setIllustrateCards(request.body.illustrateCards);
      if (request.body.preload !== undefined) imageGeneration.setPreload(request.body.preload);
      if (request.body.enabled !== undefined) imageGeneration.setEnabled(request.body.enabled);
      imageGenerationRuntime.sync(request.body.model !== undefined);
      if (enabledChanged || providerChanged)
        controller.restart('Réglage de génération d’image modifié.');
      return {
        ...imageGeneration.snapshot(),
        installations: imageGenerationRuntime.snapshot(),
      };
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message });
    }
  });
  app.post(
    '/api/admin/image-generation/install',
    { preHandler: requireAdmin },
    async (_request, reply) => {
      try {
        imageGenerationRuntime.ensure(imageGeneration.snapshot().model);
        return {
          ...imageGeneration.snapshot(),
          installations: imageGenerationRuntime.snapshot(),
        };
      } catch (error) {
        return reply.code(409).send({ error: (error as Error).message });
      }
    },
  );

  app.addHook('onResponse', async (request, reply) => {
    const route = request.routeOptions.url ?? 'route inconnue';
    if (reply.statusCode < 400 && (request.method === 'GET' || route === '/api/client-logs'))
      return;
    logs.write(
      reply.statusCode >= 500 ? 'error' : reply.statusCode >= 400 ? 'warn' : 'info',
      'http',
      'Requête locale terminée',
      {
        requestId: request.id,
        method: request.method,
        route,
        // Adresse introuvable : le chemin demandé, sans ses paramètres, dit quel lien ou quel
        // fichier manque.
        ...(reply.statusCode === 404 ? { url: request.url.split('?')[0]!.slice(0, 300) } : {}),
        status: reply.statusCode,
        durationMs: Math.round(reply.elapsedTime),
      },
    );
  });
  app.get('/api/admin/logs', { preHandler: requireAdmin }, async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return logs.adminSnapshot();
  });
  type ClientLog = {
    event: string;
    stage: string;
    name?: string;
    message?: string;
    interactionId?: string;
  };
  const clientLogEntry = {
    type: 'object',
    additionalProperties: false,
    required: ['event', 'stage'],
    properties: Object.fromEntries(
      ['event', 'stage', 'name', 'message', 'interactionId'].map((key) => [
        key,
        { type: 'string', maxLength: 500 },
      ]),
    ),
  };
  // Le navigateur regroupe ses mesures : une ouverture de session n’épuise plus la limite.
  const clientLogSchema = compile<ClientLog | { entries: ClientLog[] }>({
    oneOf: [
      clientLogEntry,
      {
        type: 'object',
        additionalProperties: false,
        required: ['entries'],
        properties: {
          entries: { type: 'array', minItems: 1, maxItems: 50, items: clientLogEntry },
        },
      },
    ],
  });
  app.post(
    '/api/client-logs',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!clientLogSchema(request.body))
        return reply.code(400).send({ error: 'Diagnostic invalide.' });
      for (const entry of 'entries' in request.body ? request.body.entries : [request.body])
        logs.write(
          entry.event === 'error' ? 'error' : 'info',
          'navigateur',
          'Diagnostic navigateur',
          { ...entry },
        );
      return { ok: true };
    },
  );
  // webBuild : empreinte de l’interface servie, pour que le miroir se recharge après une mise à jour.
  const webBuild = webBuildReader(config.staticRoot);
  app.get('/api/health', async () => ({
    status: 'ok',
    version: coreVersion,
    webBuild: webBuild(),
  }));
  app.get<{ Querystring: { role?: string } }>('/api/auth', async (request, reply) => {
    if (request.query.role === 'admin') {
      const id = adminIdentity(request);
      if (id) extendAdminSession(id, request, reply);
      return { role: id ? ('admin' as const) : null };
    }
    const kioskId = kioskIdentity(request, reply);
    if (!fromMachine(request) && !adminIdentity(request) && !trustedDevices.has(kioskId))
      return { role: null };
    return { role: 'kiosk' as const };
  });
  app.post(
    '/api/login',
    { config: { rateLimit: { max: config.loginRateLimit ?? 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!loginSchema(request.body))
        return reply.code(400).send({ error: 'Mot de passe invalide.' });
      if (!adminPassword.verify(request.body.password)) {
        return reply.code(401).send({ error: 'Mot de passe incorrect.' });
      }
      // Depuis un autre appareil, le mot de passe par défaut serait devinable par quiconque
      // sur le réseau : il faut d'abord le changer, sur la machine elle-même.
      if (defaultPassword() && !fromMachine(request))
        return reply.code(403).send({
          error:
            'Le mot de passe par défaut est encore utilisé. Sur l’ordinateur du miroir, changez-le d’abord dans l’administration (Système → Accès et sécurité) ou dans un terminal avec npm run password.',
        });
      purgeSessions();
      const existing = request.cookies[adminCookie];
      if (existing) sessions.delete(existing);
      // Navigateurs oubliés, fenêtres privées : la session la moins récemment utilisée laisse
      // sa place, plutôt que de bloquer l’administration jusqu’à leur expiration.
      while (sessions.size >= maxAdminSessions) {
        const oldest = sessions.keys().next().value!;
        closeAdminSession(oldest);
        logs.write('info', 'local', 'Session administrateur la plus ancienne fermée', {
          limit: maxAdminSessions,
        });
      }
      extendAdminSession(randomBytes(32).toString('base64url'), request, reply);
      const kioskId = kioskIdentity(request, reply);
      // Se connecter depuis un autre appareil l'autorise aussi comme miroir.
      if (!fromMachine(request)) trustedDevices.add(kioskId);
      return { role: 'admin' as const };
    },
  );
  app.post<{ Body: { current?: unknown; next?: unknown } }>(
    '/api/admin/password',
    {
      preHandler: requireAdmin,
      config: { rateLimit: { max: config.loginRateLimit ?? 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const { current, next } = request.body ?? {};
      if (typeof current !== 'string' || !adminPassword.verify(current))
        return reply.code(403).send({ error: 'Mot de passe actuel incorrect.' });
      const error = newPasswordError(next, DEFAULT_ADMIN_PASSWORD);
      if (error) return reply.code(400).send({ error });
      adminPassword.set(next as string);
      logs.addSecret(next as string);
      // Les autres navigateurs connectés doivent se reconnecter avec le nouveau mot de passe.
      const keep = adminIdentity(request);
      for (const id of [...sessions.keys()]) if (id !== keep) closeAdminSession(id);
      logs.write('info', 'local', 'Mot de passe administrateur changé');
      broadcastDevices();
      return { ok: true, source: adminPassword.source() };
    },
  );
  app.post('/api/admin/restart', { preHandler: requireAdmin }, async (_request, reply) => {
    if (!options.restart)
      return reply.code(503).send({ error: 'Redémarrage indisponible pour ce serveur.' });
    logs.write('info', 'local', 'Redémarrage demandé depuis l’administration');
    // Laisser partir la réponse avant de fermer les connexions.
    setTimeout(options.restart, 300).unref?.();
    return { ok: true };
  });
  /** Clés connues des fournisseurs, puis jetons des modules. Jamais leur valeur. */
  function secretViews() {
    const boundUrl = preferences.getLiveAccount()?.url;
    const localiveUrl = preferences.getLocalive().baseUrl;
    const describe = (env: string) => ({
      env,
      configured: !!secretStore.get(env),
      source: secretStore.source(env),
      hint: secretStore.hint(env),
    });
    return [
      {
        ...describe('OPENAI_API_KEY'),
        label: 'Clé OpenAI',
        url: 'https://platform.openai.com/api-keys',
        note: null,
      },
      {
        ...describe('MISTRAL_API_KEY'),
        label: 'Clé Mistral',
        url: 'https://console.mistral.ai/api-keys',
        note: 'Accès Voice Agents nécessaire',
      },
      {
        ...describe('XAI_API_KEY'),
        label: 'Clé xAI',
        url: 'https://console.x.ai',
        note: 'Crédits prépayés',
      },
      {
        ...describe('LOCALIVE_API_KEY'),
        boundUrl: localiveUrl,
        envUrl: localiveEnvUrl,
        label: 'Jeton Localive',
        url: null,
        note: 'Facultatif. Uniquement si votre serveur Localive demande un jeton.',
      },
      {
        ...describe(LIVE_SERVER_KEY),
        boundUrl,
        label: 'Clé du serveur Live',
        url: null,
        note: 'Réservée au serveur de conversation personnalisé.',
      },
      {
        ...describe('CUSTOM_OPENAI_API_KEY'),
        label: 'Clé mémoire personnalisée',
        url: null,
        note: 'API compatible OpenAI',
      },
      {
        ...describe(MAIL_PASSWORD_SECRET),
        label: 'Mot de passe SMTP',
        url: null,
        note: 'Le mot de passe du compte d’envoi, ou un mot de passe d’application (Gmail, iCloud). Le reste se règle dans Modules → E-mail.',
      },
      {
        ...describe(TRIGGER_TOKEN_SECRET),
        label: 'Jeton de déclenchement',
        url: null,
        note: 'Obligatoire pour les annonces. Facultatif pour démarrer une conversation depuis le réseau local. Si un jeton est configuré, Home Assistant doit l’envoyer dans l’en-tête Authorization: Bearer pour les deux appels.',
      },
      ...[
        ...new Map(
          [...addonSecrets.values()]
            .filter(({ addon }) => moduleInstalled(addon.id))
            .map((secret) => [secret.env, secret]),
        ).values(),
      ].map((secret) => ({
        ...describe(secret.env),
        label: secret.label.replace(/^(un|une)\s+/u, '').replace(/^./u, (c) => c.toUpperCase()),
        url: secret.url ?? null,
        // Jeton facultatif : le module fonctionne sans, le dire à côté de la précision du module.
        note: secret.optional
          ? ['Facultatif', secret.note].filter(Boolean).join(' · ')
          : (secret.note ?? null),
      })),
    ];
  }
  app.get('/api/admin/custom-provider', { preHandler: requireAdmin }, async () =>
    customProvider.view(!!customKey()),
  );
  app.patch('/api/admin/custom-provider', { preHandler: requireAdmin }, async (request, reply) => {
    if (!validCustomProviderSettings(request.body))
      return reply.code(400).send({ error: 'Configuration du fournisseur invalide.' });
    customProvider.set(request.body);
    homeSelector.cancel();
    if (!options.memoryExtractor) memory.setExtractor(configuredMemoryExtractor());
    return customProvider.view(!!customKey());
  });
  const discoveryBlocked = { error: 'Autorisez les services IA pour lire la liste des modèles.' };
  const discoveryCancelled = { error: 'Les réglages ont changé. Relisez la liste des modèles.' };
  const modelPreview = compile<{ baseUrl?: string }>({
    type: 'object',
    additionalProperties: false,
    properties: { baseUrl: { type: 'string' } },
  });
  app.post(
    '/api/admin/custom-provider/models',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (preferences.getOpenAIBlocked()) return reply.code(409).send(discoveryBlocked);
      const key = customKey();
      if (!key) return reply.code(400).send({ error: 'Ajoutez d’abord la clé personnalisée.' });
      const body = request.body === undefined ? {} : request.body;
      if (!modelPreview(body)) return reply.code(400).send({ error: 'Adresse invalide.' });
      const baseUrl = body.baseUrl ?? customProvider.get().baseUrl;
      if (!baseUrl.trim())
        return reply.code(400).send({ error: 'Renseignez d’abord l’URL de base.' });
      const error = liveBaseUrlError(baseUrl);
      if (error) return reply.code(400).send({ error });
      try {
        const models = await customProvider.discover(key, baseUrl);
        return { ...customProvider.view(true), models };
      } catch (failure) {
        if (failure instanceof ModelDiscoveryCancelled)
          return reply.code(409).send(discoveryCancelled);
        return reply.code(502).send({ error: 'Impossible de lire les modèles du fournisseur.' });
      }
    },
  );
  const knownSecret = (env: string) => secretViews().some((secret) => secret.env === env);
  app.get('/api/admin/secrets', { preHandler: requireAdmin }, async () => ({
    secrets: secretViews(),
  }));
  const wrongServer = (name: string, url: unknown) =>
    (name === LIVE_SERVER_KEY && (!url || url !== preferences.getLiveAccount()?.url)) ||
    (name === 'LOCALIVE_API_KEY' && url !== preferences.getLocalive().baseUrl);
  const changedServer = {
    error: 'Le serveur a changé. Rechargez la page avant de modifier son accès.',
  };
  app.put<{ Params: { env: string }; Body: { value?: unknown; boundUrl?: unknown } }>(
    '/api/admin/secrets/:env',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!knownSecret(request.params.env)) return reply.code(404).send({ error: 'Clé inconnue.' });
      if (wrongServer(request.params.env, request.body?.boundUrl))
        return reply.code(409).send(changedServer);
      const error = secretValueError(request.body?.value);
      if (error) return reply.code(400).send({ error });
      secretStore.set(request.params.env, String(request.body!.value));
      return { secrets: secretViews() };
    },
  );
  app.delete<{ Params: { env: string }; Body: { boundUrl?: unknown } }>(
    '/api/admin/secrets/:env',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!knownSecret(request.params.env)) return reply.code(404).send({ error: 'Clé inconnue.' });
      if (wrongServer(request.params.env, request.body?.boundUrl))
        return reply.code(409).send(changedServer);
      secretStore.delete(request.params.env);
      return { secrets: secretViews() };
    },
  );
  // Cornelius portable : état, connexion au compte, publication sur le réseau privé, déconnexion.
  const portableReply = async (
    reply: { code(status: number): { send(body: unknown): unknown } },
    action: () => Promise<void>,
    wait?: (status: Awaited<ReturnType<TailscalePortable['status']>>) => boolean,
  ) => {
    try {
      await action();
    } catch (error) {
      logs.write('warn', 'local', 'Cornelius portable : action refusée', { error });
      return reply
        .code(502)
        .send({ error: error instanceof Error ? error.message : String(error) });
    }
    // Tailscale applique certaines actions avec un léger retard (lien de connexion, certificat) :
    // quelques secondes au plus, quelle que soit la lenteur de chaque lecture.
    const deadline = Date.now() + 5000;
    let status = await portable.status();
    while (wait && !wait(status) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      status = await portable.status();
    }
    return status;
  };
  app.get('/api/admin/portable', { preHandler: requireAdmin }, async () => portable.status());
  app.post('/api/admin/portable/connect', { preHandler: requireAdmin }, async (_request, reply) =>
    portableReply(
      reply,
      () => portable.connect(),
      (status) => !!status.authUrl || status.state === 'running',
    ),
  );
  app.post<{ Body: { on?: unknown } }>(
    '/api/admin/portable/serve',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const on = request.body?.on === true;
      return portableReply(
        reply,
        () => portable.setServing(on),
        (status) => status.serving === on,
      );
    },
  );
  app.post('/api/admin/portable/logout', { preHandler: requireAdmin }, async (_request, reply) =>
    portableReply(
      reply,
      () => portable.logout(),
      (status) => status.state !== 'running',
    ),
  );
  // Retire l'autorisation de tous les appareils du réseau : chacun devra se reconnecter.
  app.delete('/api/admin/trusted-devices', { preHandler: requireAdmin }, async () => {
    trustedDevices.clear();
    for (const [socket, client] of clients)
      if (client.role === 'kiosk' && client.remote) socket.close(1008, lanPairingMessage);
    broadcastDevices();
    return { ok: true };
  });
  app.post('/api/logout', async (request, reply) => {
    const id = request.cookies[adminCookie];
    if (id) closeAdminSession(id);
    reply.clearCookie(adminCookie, { path: '/' });
    return { ok: true };
  });
  // Le miroir montre la pièce occupée. Le profil de cette conversation reste côté serveur.
  function mirrorSnapshot(event = controller.snapshot()) {
    if (!event.state.session.satellite) return event;
    return {
      ...event,
      state: {
        ...event.state,
        activeProfile: null,
        dataProfileId: null,
        selection: 'household' as const,
      },
    };
  }
  app.get('/api/state', async () => mirrorSnapshot());
  app.post<{ Body: MirrorCommand }>(
    '/api/commands',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!validateMirrorCommand(request.body))
        return reply.code(400).send({ error: 'Commande invalide.' });
      try {
        controller.command(request.body);
      } catch (error) {
        return reply.code(400).send({ error: (error as Error).message });
      }
      return controller.snapshot();
    },
  );
  // Garde des appels de Home Assistant (déclencheur, annonces) : le jeton de déclenchement,
  // ou, sans jeton, le réseau local hors navigateur.
  const triggerGuard = async (request: FastifyRequest, reply: FastifyReply) => {
    const token = secretStore.get(TRIGGER_TOKEN_SECRET);
    if (token) {
      if (!equalSecret(String(request.headers.authorization ?? ''), 'Bearer ' + token))
        return reply.code(401).send({ error: 'Jeton de déclenchement invalide.' });
      return;
    }
    // Sans jeton, le réseau local suffit ; une page web ne doit pas pouvoir l'appeler à
    // l'insu de la personne : un navigateur envoie toujours Origin, pas Home Assistant.
    if (request.headers.origin)
      return reply.code(403).send({
        error: 'Sans jeton, le déclencheur refuse les appels venant d’un navigateur.',
      });
  };
  // Annonces : jeton obligatoire, contrairement au déclencheur « Démarrer » (announce-api.ts).
  const announceGuard = announceTokenGuard(() => secretStore.get(TRIGGER_TOKEN_SECRET));
  registerAnnounce(app, {
    announcer,
    repository: announceRepository,
    trigger: announceGuard,
    kiosk: requireMirror,
    requireAdmin,
    view: () => {
      const { id, unsupported } = announceProvider();
      return {
        ...announceRepository.get(),
        supported: !unsupported,
        reason: unsupported,
        tokenConfigured: Boolean(secretStore.get(TRIGGER_TOKEN_SECRET)),
        usage: announceRepository.usage(id),
      };
    },
  });
  // Enceintes du lecteur : les enceintes cochées dans Home Assistant, nommées par pièce.
  const playerOutputsView = () => ({
    ...playerOutputs.get(),
    available: homeAssistant.mediaPlayers(),
  });
  app.get('/api/admin/player-outputs', { preHandler: requireAdmin }, async () =>
    playerOutputsView(),
  );
  app.put('/api/admin/player-outputs', { preHandler: requireAdmin }, async (request, reply) => {
    const problem = playerOutputsProblem(request.body);
    if (problem) return reply.code(400).send({ error: problem });
    const body = request.body as Parameters<typeof playerOutputs.set>[0];
    const allowed = new Set(homeAssistant.mediaPlayers().map((entity) => entity.id));
    if (body.outputs.some((output) => !allowed.has(output.entityId)))
      return reply
        .code(400)
        .send({ error: 'Cochez d’abord l’enceinte dans la sélection Home Assistant.' });
    playerOutputs.set(body);
    return playerOutputsView();
  });
  // Déclencheur externe : même effet que le bouton Démarrer. Home Assistant l'appelle avec
  // le jeton CORNELIUS_TRIGGER_TOKEN (rest_command), par exemple au geste d'une baguette.
  void app.register(async (scope) => {
    // Le corps ne sert à rien ici : Home Assistant envoie son POST avec le type de contenu qu'il
    // veut (formulaire, JSON vide, aucun). Tout est accepté et ignoré, sans erreur 415 ou 400.
    scope.addContentTypeParser(
      ['application/json', 'text/plain', '*'],
      { parseAs: 'buffer', bodyLimit: 4096 },
      (_request, _body, done) => done(null, undefined),
    );
    scope.post(
      '/api/trigger/start',
      {
        config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
        preHandler: triggerGuard,
      },
      async () => {
        controller.command({ type: 'start' });
        const { session, diagnostic } = controller.snapshot().state;
        const started = ['connecting', 'ready'].includes(session.phase);
        // Raison lisible quand rien ne s'ouvre : Home Assistant peut l'afficher ou la journaliser.
        const reason = started
          ? null
          : session.phase === 'closing'
            ? 'Conversation en cours de fermeture : elle va se rouvrir.'
            : (diagnostic ??
              session.reason ??
              (session.mode === 4
                ? 'Démarrage impossible pour le moment.'
                : 'Personne n’est détecté devant le miroir.'));
        logs.write('info', 'session', 'Démarrage par un déclencheur externe', {
          started,
          phase: session.phase,
          reason,
        });
        return { started, phase: session.phase, reason };
      },
    );
  });

  const personalitySchema = compile<{ instructions: string; guidance?: HouseholdGuidance }>({
    type: 'object',
    additionalProperties: false,
    required: ['instructions'],
    properties: {
      instructions: { type: 'string', maxLength: PERSONALITY_MAX_LENGTH },
      guidance: {
        oneOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['direct'],
            properties: { direct: { type: 'string', maxLength: DIRECT_GUIDANCE_MAX_LENGTH } },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['conversation', 'actions'],
            properties: {
              conversation: { type: 'string', maxLength: GUIDANCE_MAX_LENGTH },
              actions: { type: 'string', maxLength: GUIDANCE_MAX_LENGTH },
            },
          },
        ],
      },
    },
  });
  const personalContextSchema = compile<{ context: string }>({
    type: 'object',
    additionalProperties: false,
    required: ['context'],
    properties: { context: { type: 'string', maxLength: PERSONAL_CONTEXT_MAX_LENGTH } },
  });
  const promptProvider = () => (live.usesLocalive() ? ('localive' as const) : voice.provider);
  const personalityView = (profileId: string | null): PersonalityView => {
    const preferences = personality.get(profileId);
    const tools = live.sessionTools(profileId);
    const delegationMode = controller.snapshot().state.delegationMode;
    const features = {
      provider: promptProvider(),
      webSearch: controller.isWebSearchEnabled(),
      voice: controller.getSpeechVoice(),
      delegationModel: delegationModel(),
      endPhrases: controller.getEndPhrases(),
    };
    const base = liveConfiguration(tools, undefined, delegationMode, features);
    const effective = liveConfiguration(tools, preferences, delegationMode, features);
    const preview = (title: string, config: typeof effective) =>
      config.delegation?.type === 'responses'
        ? [
            { title: title + ' : conversation', content: config.instructions ?? '' },
            {
              title: title + ' : recherches et actions',
              content: config.delegation.responses.instructions ?? '',
            },
          ]
        : [{ title: title + ' : conversation et outils', content: config.instructions ?? '' }];
    return {
      profileId,
      household: preferences.household,
      personal: preferences.personal,
      personalContext: preferences.personalContext,
      provider: features.provider,
      guidance: usesDelegation(features.provider)
        ? {
            conversation: preferences.guidance?.conversation || DEFAULT_GUIDANCE.conversation,
            actions: preferences.guidance?.actions || DEFAULT_GUIDANCE.actions,
          }
        : { direct: preferences.directGuidance || defaultDirectGuidance(features.provider) },
      prompts: [
        ...preview('Sans vos préférences', base),
        ...preview('Avec vos préférences enregistrées', effective),
      ],
    };
  };
  app.get<{ Params: { scope: string } }>(
    '/api/admin/personality/:scope',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const id = request.params.scope === 'household' ? null : request.params.scope;
      if (id !== null && !profiles.get(id))
        return reply.code(404).send({ error: 'Profil introuvable.' });
      return personalityView(id);
    },
  );
  app.put<{ Params: { scope: string } }>(
    '/api/admin/personality/:scope',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const id = request.params.scope === 'household' ? null : request.params.scope;
      if (id !== null && !profiles.get(id))
        return reply.code(404).send({ error: 'Profil introuvable.' });
      if (!personalitySchema(request.body) || (id !== null && request.body.guidance))
        return reply.code(400).send({
          error: 'Consignes invalides. Vérifiez la longueur des champs et le profil sélectionné.',
        });
      const instructions = request.body.instructions.trim();
      const previous = personality.get(id);
      const submitted = request.body.guidance;
      if (submitted && 'direct' in submitted === usesDelegation(promptProvider()))
        return reply.code(409).send({
          error:
            'Le mode de conversation a changé. Rechargez la page pour modifier les consignes du modèle actif.',
        });
      if (submitted && 'direct' in submitted) {
        const value = submitted.direct.trim();
        const direct = value === defaultDirectGuidance(promptProvider()) ? '' : value;
        if (instructions !== previous.household || direct !== (previous.directGuidance ?? '')) {
          personality.setHousehold(instructions, { direct });
          controller.personalityChanged(null);
        }
      } else if (submitted) {
        const override = (key: keyof ConversationGuidance) => {
          const value = submitted[key].trim();
          return value === DEFAULT_GUIDANCE[key] ? '' : value;
        };
        const guidance = { conversation: override('conversation'), actions: override('actions') };
        if (
          instructions !== previous.household ||
          guidance.conversation !== (previous.guidance?.conversation ?? '') ||
          guidance.actions !== (previous.guidance?.actions ?? '')
        ) {
          personality.setHousehold(instructions, guidance);
          controller.personalityChanged(null);
        }
      } else if (instructions !== (id === null ? previous.household : previous.personal)) {
        personality.set(id, instructions);
        controller.personalityChanged(id);
      }
      return personalityView(id);
    },
  );

  app.put<{ Params: { profileId: string } }>(
    '/api/admin/personality/:profileId/context',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const id = request.params.profileId;
      if (!profiles.get(id)) return reply.code(404).send({ error: 'Profil introuvable.' });
      if (!personalContextSchema(request.body))
        return reply.code(400).send({ error: 'Contexte invalide (4000 caractères maximum).' });
      const context = request.body.context.trim();
      if (context !== personality.get(id).personalContext) {
        personality.setContext(id, context);
        controller.personalContextChanged(id);
      }
      return personalityView(id);
    },
  );

  registerMemory(app, memory, controller, requireAdmin, eraser);
  app.get('/api/admin/profiles', { preHandler: requireAdmin }, async () => profiles.list());
  app.post('/api/admin/profiles', { preHandler: requireAdmin }, async (request, reply) => {
    if (!newProfileSchema(request.body))
      return reply.code(400).send({ error: 'Nom de profil invalide.' });
    if (profiles.list().length >= 32) return reply.code(400).send({ error: '32 profils maximum.' });
    const name = request.body.name.trim();
    const taken = profiles.sameName(name);
    if (taken) return reply.code(409).send({ error: duplicateNameMessage(taken.name, name) });
    const profile = profiles.create(name);
    if (request.body.memoryEnabled === false) {
      try {
        memory.repository.setEnabled(
          profile.id,
          false,
          memory.repository.policy(profile.id)!.version,
        );
      } catch (error) {
        // Sans le refus enregistré, le profil ne doit pas exister avec la mémoire active.
        profiles.delete(profile.id);
        throw error;
      }
    }
    controller.profilesChanged();
    perception.refreshProfiles();
    return reply.code(201).send(profile);
  });
  app.patch<{ Params: { id: string } }>(
    '/api/admin/profiles/:id',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!nameSchema(request.body))
        return reply.code(400).send({ error: 'Nom de profil invalide.' });
      if (!profiles.get(request.params.id))
        return reply.code(404).send({ error: 'Profil introuvable.' });
      const name = request.body.name.trim();
      // Les doublons créés avant cette règle restent possibles ; seul un nouveau est refusé.
      const taken = profiles.sameName(name, request.params.id);
      if (taken) return reply.code(409).send({ error: duplicateNameMessage(taken.name, name) });
      const profile = profiles.rename(request.params.id, name);
      controller.profilesChanged();
      perception.refreshProfiles();
      return profile;
    },
  );
  app.delete<{ Params: { id: string } }>(
    '/api/admin/profiles/:id',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!profiles.get(request.params.id))
        return reply.code(404).send({ error: 'Profil introuvable.' });
      memory.invalidate(request.params.id);
      agents.invalidate(request.params.id);
      for (const inst of addonInstances.listInstances()) {
        if (inst.profileId === request.params.id) secretStore.deleteForSource(inst.id);
      }
      profiles.delete(request.params.id);
      // Visage, souvenirs, contexte et jetons du profil quittent aussi les copies de sécurité.
      eraser.profileDeleted(request.params.id);
      controller.profilesChanged();
      perception.refreshProfiles();
      return { ok: true };
    },
  );
  const openaiBlockSchema = compile<{ blocked: boolean }>({
    type: 'object',
    additionalProperties: false,
    required: ['blocked'],
    properties: { blocked: { type: 'boolean' } },
  });
  app.post('/api/admin/openai', { preHandler: requireAdmin }, async (request, reply) => {
    if (!openaiBlockSchema(request.body))
      return reply.code(400).send({ error: 'Blocage invalide.' });
    const wasBlocked = preferences.getOpenAIBlocked();
    preferences.setOpenAIBlocked(request.body.blocked);
    if (request.body.blocked) {
      homeSelector.cancel();
      voice.clear();
      customProvider.clearModels();
      live.block();
    } else if (wasBlocked) controller.resumeAutomatic();
    controller.publish();
    // La génération d’image par OpenAI suit le même blocage.
    broadcastDevices();
    return controller.snapshot();
  });
  const privacySchema = compile<{ enabled: boolean }>({
    type: 'object',
    additionalProperties: false,
    required: ['enabled'],
    properties: { enabled: { type: 'boolean' } },
  });
  app.patch('/api/admin/privacy', { preHandler: requireAdmin }, async (request, reply) => {
    if (!privacySchema(request.body))
      return reply.code(400).send({ error: 'Réglage de confidentialité invalide.' });
    controller.setPrivacyMode(request.body.enabled);
    return controller.snapshot();
  });
  app.patch(
    '/api/admin/ambient-without-presence',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!privacySchema(request.body))
        return reply.code(400).send({ error: 'Réglage de l’affichage permanent invalide.' });
      controller.setAmbientWithoutPresence(request.body.enabled);
      return controller.snapshot();
    },
  );
  app.patch('/api/admin/presence-timings', { preHandler: requireAdmin }, async (request, reply) => {
    if (!isPresenceTimings(request.body))
      return reply.code(400).send({
        error:
          'Délais invalides : présence et regard de 0 à 5 s, départ de 0 à 30 s, perte du regard de 0 à 60 s.',
      });
    controller.setPresenceTimings(request.body);
    perception.refreshPresenceTimings();
    broadcastDevices();
    return controller.getPresenceTimings();
  });
  const delegationModeSchema = compile<{ mode: DelegationMode }>({
    type: 'object',
    additionalProperties: false,
    required: ['mode'],
    properties: { mode: { enum: [...DELEGATION_MODES] } },
  });
  app.patch('/api/admin/opening', { preHandler: requireAdmin }, async (request, reply) => {
    if (!isOpening(request.body))
      return reply.code(400).send({ error: 'Réglage d’ouverture invalide.' });
    controller.setOpening(request.body);
    perception.syncCamera();
    return controller.snapshot();
  });
  app.patch('/api/admin/delegation-mode', { preHandler: requireAdmin }, async (request, reply) => {
    if (!delegationModeSchema(request.body))
      return reply.code(400).send({ error: 'Mode de délégation invalide.' });
    controller.setDelegationMode(request.body.mode);
    return controller.snapshot();
  });
  const enabledSchema = compile<{ enabled: boolean }>({
    type: 'object',
    additionalProperties: false,
    required: ['enabled'],
    properties: { enabled: { type: 'boolean' } },
  });
  app.patch('/api/admin/logs/debug', { preHandler: requireAdmin }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!enabledSchema(request.body))
      return reply.code(400).send({ error: 'Option de débogage invalide.' });
    if (request.body.enabled) logs.debug.start(() => live.stopDebug());
    else logs.debug.stop();
    return logs.adminSnapshot();
  });
  app.patch('/api/admin/admission-sound', { preHandler: requireAdmin }, async (request, reply) => {
    if (!isAdmissionSound(request.body))
      return reply.code(400).send({ error: 'Réglage du son d’ouverture invalide.' });
    controller.setAdmissionSound(request.body);
    return controller.snapshot();
  });
  app.patch('/api/admin/web-search', { preHandler: requireAdmin }, async (request, reply) => {
    if (!enabledSchema(request.body))
      return reply.code(400).send({ error: 'Réglage de la recherche web invalide.' });
    controller.setWebSearchEnabled(request.body.enabled);
    return controller.snapshot();
  });
  app.patch('/api/admin/silence-close', { preHandler: requireAdmin }, async (request, reply) => {
    if (!isSilenceClose(request.body))
      return reply.code(400).send({ error: 'Fermeture après silence invalide : de 3 à 300 s.' });
    controller.setSilenceClose(request.body);
    return controller.snapshot();
  });
  app.get('/api/admin/voice-usage', { preHandler: requireAdmin }, async () => voiceUsage.view());
  const voicePriceSchema = compile<{
    perMinute: number | null;
    currency: '$' | '€';
    xaiPerMinute?: number | null;
  }>({
    type: 'object',
    additionalProperties: false,
    required: ['perMinute', 'currency'],
    properties: {
      perMinute: { anyOf: [{ type: 'number', minimum: 0, maximum: 10 }, { type: 'null' }] },
      xaiPerMinute: { anyOf: [{ type: 'number', minimum: 0, maximum: 10 }, { type: 'null' }] },
      currency: { enum: ['$', '€'] },
    },
  });
  app.patch(
    '/api/admin/voice-usage/price',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!voicePriceSchema(request.body))
        return reply
          .code(400)
          .send({ error: 'Prix par minute invalide : de 0 à 10, en $ ou en €.' });
      voiceUsage.setPrice(request.body.perMinute, request.body.currency, request.body.xaiPerMinute);
      return voiceUsage.view();
    },
  );
  app.patch('/api/admin/reply-close', { preHandler: requireAdmin }, async (request, reply) => {
    if (!enabledSchema(request.body))
      return reply.code(400).send({ error: 'Fermeture après la réponse invalide.' });
    controller.setReplyClose(request.body.enabled);
    return controller.snapshot();
  });
  app.patch('/api/admin/end-word', { preHandler: requireAdmin }, async (request, reply) => {
    if (!enabledSchema(request.body))
      return reply.code(400).send({ error: 'Fermeture sur un mot de fin invalide.' });
    controller.setEndWord(request.body.enabled);
    return controller.snapshot();
  });
  const endPhrasesSchema = compile<{ phrases: string[] }>({
    type: 'object',
    additionalProperties: false,
    required: ['phrases'],
    properties: {
      phrases: {
        type: 'array',
        maxItems: END_PHRASES_MAX,
        items: { type: 'string', minLength: 1, maxLength: END_PHRASE_MAX_LENGTH },
      },
    },
  });
  app.patch('/api/admin/end-word/phrases', { preHandler: requireAdmin }, async (request, reply) => {
    if (!endPhrasesSchema(request.body))
      return reply.code(400).send({
        error: `Formules de fin invalides : ${END_PHRASES_MAX} au plus, de 1 à ${END_PHRASE_MAX_LENGTH} caractères.`,
      });
    controller.setEndPhrases(request.body.phrases);
    return controller.snapshot();
  });
  app.patch('/api/admin/wait-for-reply', { preHandler: requireAdmin }, async (request, reply) => {
    if (!enabledSchema(request.body))
      return reply.code(400).send({ error: 'Réglage « Attendre la réponse » invalide.' });
    controller.setWaitForReply(request.body.enabled);
    return controller.snapshot();
  });
  const greetingSchema = compile<{ mode: GreetingMode }>({
    type: 'object',
    additionalProperties: false,
    required: ['mode'],
    properties: { mode: { enum: [...GREETING_MODES] } },
  });
  app.patch('/api/admin/greeting', { preHandler: requireAdmin }, async (request, reply) => {
    if (!greetingSchema(request.body)) return reply.code(400).send({ error: 'Accueil invalide.' });
    controller.setGreetingMode(request.body.mode);
    return controller.snapshot();
  });
  app.patch('/api/admin/cards', { preHandler: requireAdmin }, async (request, reply) => {
    if (!isCardSettings(request.body))
      return reply.code(400).send({ error: 'Réglage des cartes invalide.' });
    controller.setCardSettings(request.body);
    return controller.snapshot();
  });
  registerVoiceAdmin(app, {
    controller,
    secrets: secretStore,
    localiveEnvKey,
    preferences,
    logs,
    selection: voice,
    requireAdmin,
    refresh() {
      live.setGateway(voice.gateway());
      controller.setSetup({
        voiceKey: voice.available(),
        compatibleLive: usesCompatibleServer() || undefined,
      });
      broadcastDevices();
    },
  });
  app.patch<{ Body: { scale?: unknown } }>(
    '/api/admin/orb-scale',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!isOrbScale(request.body?.scale))
        return reply
          .code(400)
          .send({ error: `Taille de l’orbe invalide (${ORB_SCALE_MIN} à ${ORB_SCALE_MAX} %).` });
      controller.setOrbScale(request.body.scale);
      return controller.snapshot();
    },
  );
  app.patch(
    '/api/admin/advanced-audio-buffer',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!enabledSchema(request.body))
        return reply.code(400).send({ error: 'Réglage du tampon audio invalide.' });
      controller.setAdvancedAudioBuffer(request.body.enabled);
      return controller.snapshot();
    },
  );
  app.get(
    '/camera-stream',
    {
      websocket: true,
      preValidation: async (request, reply) => {
        const id = request.cookies[kioskCookie];
        if (
          !id ||
          kiosk?.kioskId !== id ||
          !clientActive(clients.get(kiosk.socket)!) ||
          perception.cameraSource() !== 'browser' ||
          !perception.browserCameraConfig().enabled
        )
          return reply.code(403).send({ error: 'Caméra réservée au miroir actif.' });
      },
    },
    (socket) => {
      const owner = kiosk!.socket;
      perception.browserCamera.connect(
        socket,
        () => kiosk?.socket === owner && !!clients.get(owner) && clientActive(clients.get(owner)!),
      );
    },
  );
  app.get<{ Querystring: { role?: string } }>(
    '/events',
    {
      websocket: true,
      preValidation: async (request, reply) => {
        if (request.query.role === 'admin') return requireAdmin(request, reply);
        kioskIdentity(request, reply);
      },
    },
    (socket, request) => {
      const role: Role = request.query.role === 'admin' ? 'admin' : 'kiosk';
      const sessionId = role === 'admin' ? adminIdentity(request) : null;
      const kioskId = role === 'kiosk' ? kioskIdentity(request) : null;
      logs.write('info', 'local', 'Navigateur connecté', { role });
      clients.set(socket, { role, sessionId, kioskId, remote: !fromMachine(request) });
      if (role === 'kiosk') {
        if (kiosk) {
          perception.browserCamera.close(1008);
          kiosk.socket.close(1008, 'Miroir ouvert dans un autre onglet');
        }
        // L’état audio appartient à la page : elle le renvoie dès l’ouverture (media_ready).
        kiosk = { socket, kioskId: kioskId! };
        controller.heartbeat();
      }
      // Native pong frames keep a background kiosk alive without relying on throttled JS timers.
      socket.on('pong', () => {
        const client = clients.get(socket);
        if (kiosk?.socket === socket && role === 'kiosk' && client && clientActive(client)) {
          controller.heartbeat();
        }
      });
      socket.on('message', (data) => {
        const client = clients.get(socket);
        if (!client || !clientActive(client)) return socket.close(1008, 'Connexion expirée');
        try {
          const message = JSON.parse(data.toString()) as {
            type?: string;
            ready?: unknown;
            page?: unknown;
          };
          if (
            message.type === 'media_ready' &&
            typeof message.ready === 'boolean' &&
            kiosk?.socket === socket &&
            role === 'kiosk'
          ) {
            // Une autre page (rechargement, nouvel onglet) ne possède pas le média de la
            // session en cours ; la même page reconnectée le garde.
            const page = typeof message.page === 'string' ? message.page.slice(0, 64) : null;
            if (page === null || page !== kioskPage) controller.setBrowserAudioReady(false);
            kioskPage = page;
            controller.setBrowserAudioReady(message.ready);
          }
          if (message.type === 'heartbeat' && kiosk?.socket === socket && role === 'kiosk')
            controller.heartbeat();
        } catch {
          socket.close(1003, 'Message invalide');
        }
      });
      socket.on('error', () => socket.close());
      socket.on('close', (code: number) => {
        logs.write('info', 'local', 'Navigateur déconnecté', { role, code });
        clients.delete(socket);
        if (kiosk?.socket === socket) {
          perception.browserCamera.close(code === 1008 ? 1008 : 1013);
          kiosk = null;
          // Le média WebRTC ne passe pas par ce WebSocket : une coupure réseau ou une
          // resynchronisation garde la conversation, et le délai navigateur (5 s) la ferme
          // si la page ne revient pas. Une fermeture voulue par la page la libère aussitôt.
          if (![1006, 1011, 1013].includes(code)) controller.setBrowserAudioReady(false);
          // Plus de miroir, plus de son : la lecture s’arrête, sauf si la page revient vite
          // (coupure réseau brève) ou si un autre onglet a déjà pris le relais. Une enceinte de
          // Home Assistant lit le flux elle-même : recharger le miroir ne la coupe pas.
          const grace = [1006, 1011, 1013].includes(code) ? 10_000 : 0;
          setTimeout(() => {
            if (!kiosk && !player.mirrorView()?.room) player.stop('déconnexion');
          }, grace).unref();
        }
      });
      socket.send(JSON.stringify(mirrorSnapshot()));
      if (role === 'kiosk') socket.send(JSON.stringify(perception.browserCameraConfig()));
      if (role === 'admin')
        socket.send(JSON.stringify({ schemaVersion: 1, type: 'devices', status: devices() }));
    },
  );

  function broadcastDevices() {
    broadcast({ schemaVersion: 1, type: 'devices', status: devices() }, true);
  }

  function broadcast(event: unknown, adminOnly = false) {
    const payload = JSON.stringify(event);
    for (const [socket, client] of clients) {
      if (adminOnly && client.role !== 'admin') continue;
      if (!clientActive(client)) {
        socket.close(1008, 'Connexion expirée');
        continue;
      }
      if (socket.readyState === 1) {
        if (socket.bufferedAmount > 128 * 1024) socket.close(1013, 'Resynchronisation nécessaire');
        else socket.send(payload);
      }
    }
  }
  let lastTransition = '';
  const unsubscribe = controller.subscribe((event) => {
    const details = {
      phase: event.state.session.phase,
      reason: event.state.session.reason,
      diagnostic: event.state.diagnostic,
      interactionId: event.interactionId,
      openaiBlocked: event.state.openaiBlocked,
      presenceHealth: event.state.presence.health,
    };
    const signature = JSON.stringify(details);
    if (signature !== lastTransition) {
      lastTransition = signature;
      logs.write(details.diagnostic ? 'warn' : 'info', 'session', 'État du contrôleur', details);
    }
    broadcast(mirrorSnapshot(event));
    ambient.tick();
    perception.syncCamera();
  });

  if (config.staticRoot && existsSync(config.staticRoot)) {
    await app.register(staticFiles, { root: config.staticRoot });
    app.get('/admin', async (_request, reply) => reply.sendFile('index.html'));
  } else {
    app.get('/', async () => ({
      message: 'Exécutez npm run build, ou ouvrez le serveur Vite (npm run dev:web).',
    }));
  }
  /** Ce que Cornelius dit de lui-même dans une conversation prête : alarmes, puis tâches Hermes. */
  const deliverNotices = () => {
    if (controller.sessionState().phase !== 'ready') return;
    const state = controller.snapshot().state;
    // Ce qui sonne, puis ce qui a été manqué : une annonce à la fois. Ce qui sonne dans une autre
    // pièce ne retient pas ce qu’il y a à dire ici.
    const here = state.session.satellite?.id ?? 'mirror';
    for (const notice of alarmTools.notices(state)) {
      if (notice.target !== here) continue;
      const outcome = live.deliverAlarmNotice(notice.key, notice.content, notice.target);
      if (outcome === 'delivered') notice.acknowledge?.();
      if (outcome !== 'seen') break;
    }
    const profileId = state.dataProfileId;
    if (!profileId) return;
    agents.resume(profileId, state.session.interactionId!);
    const task = agents.pendingDelivery(profileId);
    if (task && live.deliverAgentTask(profileId, task)) agents.markDelivered(task);
  };
  // Chaque service a son tour, même si un autre est en panne (disque plein, base verrouillée) :
  // une alarme doit sonner quoi qu’il arrive. La panne est dite au journal une fois par minute.
  const clockwork: [string, () => void][] = [
    ['conversation', () => controller.tick()],
    ['affichage permanent', () => ambient.tick()],
    ['perception', () => perception.tick()],
    ['vision', () => vision.tick()],
    ['mémoire', () => memory.tick()],
    ['agents', () => agents.tick()],
    ['alarmes', () => alarms.tick()],
    ['annonces', deliverNotices],
  ];
  const reportedAt = new Map<string, number>();
  const runClockwork = () => {
    for (const [service, run] of clockwork)
      try {
        run();
      } catch (error) {
        const at = Date.now();
        if (at - (reportedAt.get(service) ?? 0) < 60_000) continue;
        reportedAt.set(service, at);
        logs.write('error', 'local', 'Service interne en panne', { service, error });
      }
  };
  const controllerTimer = options.timers === false ? null : setInterval(runClockwork, 250);
  const heartbeatTimer =
    options.timers === false
      ? null
      : setInterval(() => {
          if (kiosk?.socket.readyState === 1) kiosk.socket.ping();
          broadcast(controller.keepalive());
        }, 1000);
  // Cornelius portable : le nom privé est connu dès le démarrage, puis suivi.
  const portableTimer =
    options.timers === false || !portable.configured
      ? null
      : setInterval(() => void portable.status().catch(() => {}), 30_000);
  if (portableTimer) void portable.status().catch(() => {});
  portableTimer?.unref();
  heartbeatTimer?.unref();
  controllerTimer?.unref();
  app.addHook('onClose', async () => {
    logs.debug.stop();
    homeSelector.cancel();
    voice.clear();
    if (updateTimer) clearTimeout(updateTimer);
    await googlePhotos.dispose();
    logs.write('info', 'local', 'Arrêt du serveur');
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (controllerTimer) clearInterval(controllerTimer);
    if (portableTimer) clearInterval(portableTimer);
    unsubscribe();
    ambient.dispose();
    homeAssistant.dispose();
    imageGenerationRuntime.dispose();
    imageGeneration.dispose();
    for (const socket of clients.keys()) socket.close(1001, 'Arrêt du serveur');
    await memory.dispose();
    controller.close('Arrêt du serveur.');
    await live.shutdown();
    await agents.dispose();
    downloads.dispose();
    satellites.dispose();
    satellitePairing.dispose();
    wakeArbiter.dispose();
    perceptionKeeper.dispose();
    perception.dispose();
    db.close();
  });
  return { app, controller, live, profiles, logs, memory, agents, alarms, player };
}
