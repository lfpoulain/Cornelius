import {
  DEFAULT_LIVE_BASE_URL,
  isOfficialLiveEndpoint,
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
  ) {}

  get provider() {
    return this.preferences.getVoiceProvider();
  }
  key(provider = this.provider) {
    return this.secrets.get(voiceProviderKey(provider));
  }
  available(provider = this.provider) {
    return !voiceProviderRequiresKey(provider) || !!this.key(provider);
  }

  /** Destination de l’option OpenAI et des serveurs compatibles historiques. */
  endpoint(): LiveEndpointView {
    const baseUrl = this.preferences.getLiveBaseUrl();
    const envBaseUrl = this.envBaseUrl;
    const effectiveBaseUrl = baseUrl || envBaseUrl || DEFAULT_LIVE_BASE_URL;
    return {
      baseUrl,
      envBaseUrl,
      effectiveBaseUrl,
      source: baseUrl ? 'admin' : envBaseUrl ? 'env' : 'default',
      models: this.models.current.models,
      kind: isOfficialLiveEndpoint(effectiveBaseUrl)
        ? 'openai'
        : this.models.current.localive
          ? 'localive'
          : 'compatible',
    };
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
