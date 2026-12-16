import { createHash } from 'node:crypto';
import {
  DEFAULT_LIVE_BASE_URL,
  LIVE_SERVER_KEY,
  isOfficialLiveEndpoint,
  normalizeLiveBaseUrl,
  type LiveEndpointView,
} from '../../shared/live-endpoint.js';
import { voiceProviderKey, voiceProviderRequiresKey } from '../../shared/voice-provider.js';
import type { LocaliveInfo } from '../../shared/localive.js';
import { createLiveGateway, type LiveGateway } from '../live/gateway.js';
import type { SessionPreferences } from '../storage.js';
import type { SecretStore } from '../secrets.js';
import type { DiagnosticLog } from '../logs.js';
import { ProviderModels } from '../provider-models.js';
import { createVoiceGateway } from './live-bridge.js';

function fingerprint(value: string | undefined) {
  return value ? createHash('sha256').update(value).digest('hex') : '';
}

/** La destination vocale ne change jamais les choix de mémoire ou d’image. */
export class VoiceSelection {
  readonly models = new ProviderModels(10_000);
  private localiveRequests = new AbortController();
  localiveInfo: LocaliveInfo | null = null;

  constructor(
    private readonly preferences: SessionPreferences,
    private readonly secrets: SecretStore,
    private readonly envBaseUrl: string,
    private readonly logs: DiagnosticLog,
  ) {
    // Seul un couple déjà enregistré dans l’administration est identifiable.
    // Une adresse ou une clé dans .env a pu changer entre deux démarrages.
    const account = preferences.getLiveAccount();
    const savedUrl = preferences.getLiveBaseUrl();
    const url = savedUrl || envBaseUrl || DEFAULT_LIVE_BASE_URL;
    if (!account) {
      const personal = !isOfficialLiveEndpoint(url);
      preferences.setLiveAccount(
        personal ? url : '',
        savedUrl &&
          personal &&
          secrets.source('OPENAI_API_KEY') === 'admin' &&
          !secrets.get(LIVE_SERVER_KEY)
          ? fingerprint(secrets.get('OPENAI_API_KEY'))
          : '',
      );
    } else if (
      url !== account.url &&
      !isOfficialLiveEndpoint(url) &&
      secrets.source(LIVE_SERVER_KEY) !== 'admin'
    ) {
      preferences.setLiveAccount(url);
    }
  }

  get provider() {
    return this.preferences.getVoiceProvider();
  }
  key(provider = this.provider) {
    if (provider === 'openai')
      return this.serverKey(
        this.preferences.getLiveBaseUrl() || this.envBaseUrl || DEFAULT_LIVE_BASE_URL,
      );
    return this.secrets.get(voiceProviderKey(provider));
  }
  available(provider = this.provider) {
    return !voiceProviderRequiresKey(provider) || !!this.key(provider);
  }

  serverKey(url: string) {
    if (isOfficialLiveEndpoint(url)) return this.secrets.get('OPENAI_API_KEY');
    const endpoint = this.endpoint();
    if (endpoint.customBaseUrl !== url) return undefined;
    return this.secrets.get(endpoint.legacyKey ? 'OPENAI_API_KEY' : LIVE_SERVER_KEY);
  }

  /** Destination de l’option OpenAI et des serveurs compatibles historiques. */
  endpoint(): LiveEndpointView {
    const baseUrl = this.preferences.getLiveBaseUrl();
    const envBaseUrl = this.envBaseUrl;
    const effectiveBaseUrl = baseUrl || envBaseUrl || DEFAULT_LIVE_BASE_URL;
    const account = this.preferences.getLiveAccount();
    const legacyKey =
      !!account?.legacyHash &&
      account.legacyHash === fingerprint(this.secrets.get('OPENAI_API_KEY')) &&
      !this.secrets.get(LIVE_SERVER_KEY);
    return {
      baseUrl,
      envBaseUrl,
      effectiveBaseUrl,
      ...(account?.url && { customBaseUrl: account.url }),
      ...(legacyKey && { legacyKey: true }),
      source: baseUrl ? 'admin' : envBaseUrl ? 'env' : 'default',
      models: this.models.current.models,
      kind: isOfficialLiveEndpoint(effectiveBaseUrl)
        ? 'openai'
        : this.models.current.localive
          ? 'localive'
          : 'compatible',
    };
  }

  /** Une nouvelle destination n’hérite ni du jeton précédent, ni de la clé OpenAI. */
  setEndpoint(baseUrl: string, key?: string) {
    const before = this.endpoint();
    const url = normalizeLiveBaseUrl(baseUrl) || this.envBaseUrl || DEFAULT_LIVE_BASE_URL;
    const changed = !isOfficialLiveEndpoint(url) && url !== before.customBaseUrl;
    if (changed && !key && this.secrets.source(LIVE_SERVER_KEY) === 'admin') return false;
    const save = () => {
      if (changed) this.preferences.setLiveAccount(url);
      this.preferences.setLiveBaseUrl(baseUrl);
    };
    if (key) this.secrets.setForServer(LIVE_SERVER_KEY, key, save);
    else save();
    if (url !== before.effectiveBaseUrl) this.models.clear();
    return true;
  }

  retireLegacyKey() {
    const account = this.preferences.getLiveAccount();
    if (account?.legacyHash) this.preferences.setLiveAccount(account.url);
  }

  get localiveSignal() {
    return this.localiveRequests.signal;
  }
  cancelLocalive() {
    this.localiveRequests.abort();
    this.localiveRequests = new AbortController();
    this.localiveInfo = null;
  }

  clear() {
    this.cancelLocalive();
    this.models.clear();
  }

  gateway(): LiveGateway | null {
    const provider = this.provider;
    const key = this.key(provider);
    if (provider === 'localive') {
      const { baseUrl, voice } = this.preferences.getLocalive();
      return createLiveGateway(key, this.logs, baseUrl, voice);
    }
    if (!key) return null;
    if (provider === 'openai')
      return createLiveGateway(key, this.logs, this.endpoint().effectiveBaseUrl);

    const { logs, preferences } = this;
    return createVoiceGateway(
      {
        async connect(config, emit, signal) {
          signal?.throwIfAborted();
          const adapter =
            provider === 'mistral'
              ? (await import('./mistral.js')).createMistralVoiceAdapter(key)
              : (await import('./grok.js')).createGrokVoiceAdapter(key, logs, {
                  voice: preferences.getXaiVoice(),
                });
          signal?.throwIfAborted();
          return adapter.connect(config, emit, signal);
        },
      },
      provider,
    );
  }
}
