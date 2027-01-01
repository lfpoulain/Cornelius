import type { LocaliveInfo, LocaliveSettingsView, LocaliveVoice } from '../shared/localive';
import type { VoiceUsageView } from '../shared/voice-usage';
import type { AnnounceSettings, AnnounceView } from '../shared/announce';
import type { PlayerOutputSettings, PlayerOutputsView } from '../shared/player-outputs';
import type { GooglePhotosSettings, GooglePhotosView } from '../shared/google-photos';
import type { CustomProviderSettings, CustomProviderView } from '../shared/custom-provider';
import type { Opening } from '../shared/opening';
import type {
  DevicesStatus,
  EnrollmentMode,
  MirrorCommand,
  Profile,
  StateEvent,
  VisionDevice,
  VisionMode,
  ImageGenerationModel,
  ImageGenerationProvider,
  OpenAIImageModel,
  OpenAIImageQuality,
  ImageGenerationStatus,
  SecretView,
} from '../shared/types';
import { VISION_MODEL } from '../shared/types';
import type { DelegationMode } from '../shared/delegation';
import type { LiveEndpointView } from '../shared/live-endpoint';
import type { PortableStatus } from '../shared/portable';
import type { CardSettings } from '../shared/cards';
import type { AdmissionSound } from '../shared/admission-sound';
import type { GreetingMode, SilenceClose } from '../shared/conversation';
import type {
  AddonCatalog,
  AddonConfigError,
  AddonInstanceInput,
  AddonInstancePatch,
  AddonInstanceView,
  AddonSearchResultView,
  AddonTestResult,
  ActionConfirmationView,
  ActionRunView,
  ActionTestResultView,
  HttpActionInput,
  HttpActionPatch,
  HttpActionView,
} from './components/admin/types';

import type {
  HomeAssistantCommand,
  HomeAssistantSelection,
  HomeAssistantView,
} from '../shared/home-assistant';
import type {
  HomeAssistantSelectionRequest,
  HomeAssistantSelectionResult,
} from '../shared/home-assistant-selection';
import type { AgentAdminView, AgentConnectionInput, AgentTaskView } from '../shared/agents';
import type { ToolResult } from '../shared/addons';
import type { MailRecipient, MailSettings, MailView } from '../shared/mail';
import type { AlarmRequest, AlarmSettings, AlarmsView } from '../shared/alarms';
import type { MemoryView, MemoryEdit } from '../shared/memory';
import type { HouseholdGuidance, PersonalityView } from '../shared/personality';
import type { PendingSatelliteView, SatelliteSettings, SatelliteView } from '../shared/satellites';
import type { ScreensaverImage, ScreensaverSettings, ScreensaverView } from '../shared/screensaver';
import type { CoreUpdateView, ModuleStoreView } from '../shared/module-store';

export type Role = 'admin' | 'kiosk';

/** Délai maximal d’une demande au serveur local, réponse comprise. */
export const REQUEST_TIMEOUT_MS = 15_000;
/**
 * Demandes qui attendent un service extérieur (test de source, agent, Home Assistant) : le
 * serveur leur laisse jusqu’à 20 s, le navigateur attend un peu plus.
 */
export const SLOW_REQUEST_TIMEOUT_MS = 45_000;

export const WRITE_TIMEOUT_MESSAGE =
  'Le serveur ne répond pas : la modification n’a peut-être pas été enregistrée.';
export const READ_TIMEOUT_MESSAGE = 'Le serveur ne répond pas. Réessayez dans un instant.';

export interface RequestOptions extends RequestInit {
  /** Délai maximal en millisecondes ; REQUEST_TIMEOUT_MS par défaut. */
  timeoutMs?: number;
}

/** Délai dépassé côté navigateur : la demande est peut-être arrivée au serveur. */
export class RequestTimeoutError extends Error {
  override name = 'TimeoutError';
}

/** Adresse WebSocket du serveur qui a servi cette page, chiffrée comme elle. */
export function webSocketUrl(path: string): string {
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${path}`;
}

/** AbortSignal.timeout manque aux navigateurs anciens : sans lui, pas de délai. */
export function timeoutSignal(timeoutMs: number): AbortSignal | undefined {
  return typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, ...init } = options;
  // Sans AbortSignal.any (navigateur ancien), la demande garde seulement le signal de l’appelant.
  const timeout = timeoutSignal(timeoutMs);
  const signal =
    timeout && init.signal
      ? typeof AbortSignal.any === 'function'
        ? AbortSignal.any([init.signal, timeout])
        : init.signal
      : (timeout ?? init.signal);
  try {
    const response = await fetch(path, {
      ...init,
      signal,
      credentials: 'same-origin',
      headers: {
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const message =
        body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
          ? body.error
          : `La demande a échoué (${response.status}).`;
      throw new Error(message);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (failure) {
    // Un abandon voulu par l’appelant garde son erreur ; seul le délai dépassé est traduit.
    if (timeout?.aborted && !init.signal?.aborted)
      throw new RequestTimeoutError(
        (init.method ?? 'GET').toUpperCase() === 'GET'
          ? READ_TIMEOUT_MESSAGE
          : WRITE_TIMEOUT_MESSAGE,
      );
    throw failure;
  }
}

const post = <T>(path: string, body: unknown, options: RequestOptions = {}) =>
  request<T>(path, { ...options, method: 'POST', body: JSON.stringify(body) });
const slow = { timeoutMs: SLOW_REQUEST_TIMEOUT_MS };

export const api = {
  voiceUsage: () => request<VoiceUsageView>('/api/admin/voice-usage'),
  playerOutputs: () => request<PlayerOutputsView>('/api/admin/player-outputs'),
  setPlayerOutputs: (settings: PlayerOutputSettings) =>
    request<PlayerOutputsView>('/api/admin/player-outputs', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  announce: () => request<AnnounceView>('/api/admin/announce'),
  setAnnounce: (settings: AnnounceSettings) =>
    request<AnnounceView>('/api/admin/announce', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  setVoicePrice: (perMinute: number | null, currency: '$' | '€', xaiPerMinute?: number | null) =>
    request<VoiceUsageView>('/api/admin/voice-usage/price', {
      method: 'PATCH',
      body: JSON.stringify({ perMinute, currency, xaiPerMinute }),
    }),
  agent: (profileId: string) =>
    request<AgentAdminView>('/api/admin/agents/' + encodeURIComponent(profileId)),
  saveAgent: (profileId: string, input: AgentConnectionInput) =>
    request<AgentAdminView>('/api/admin/agents/' + encodeURIComponent(profileId), {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  removeAgent: (profileId: string, revision: number) =>
    request<AgentAdminView>('/api/admin/agents/' + encodeURIComponent(profileId), {
      method: 'DELETE',
      body: JSON.stringify({ revision }),
    }),
  discoverAgent: (profileId: string) =>
    post<AgentAdminView>(
      '/api/admin/agents/' + encodeURIComponent(profileId) + '/discover',
      {},
      slow,
    ),
  refreshAgent: (profileId: string) =>
    post<AgentAdminView>(
      '/api/admin/agents/' + encodeURIComponent(profileId) + '/refresh',
      {},
      slow,
    ),
  messageAgent: (profileId: string, message: string, taskId: string | null) =>
    post<ToolResult>(
      '/api/admin/agents/' + encodeURIComponent(profileId) + '/message',
      { message, taskId },
      slow,
    ),
  stopAgent: (profileId: string, taskId: string) =>
    post<AgentTaskView>(
      '/api/admin/agents/' +
        encodeURIComponent(profileId) +
        '/tasks/' +
        encodeURIComponent(taskId) +
        '/stop',
      {},
    ),
  approveAgent: (profileId: string, taskId: string, requestId: string, choice: 'once' | 'deny') =>
    post<AgentTaskView>(
      '/api/admin/agents/' +
        encodeURIComponent(profileId) +
        '/tasks/' +
        encodeURIComponent(taskId) +
        '/approval',
      { requestId, choice },
    ),
  homeAssistant: () => request<HomeAssistantView>('/api/admin/home-assistant'),
  connectHomeAssistant: (input: { url: string; token?: string; revision: number }) =>
    request<HomeAssistantView>('/api/admin/home-assistant', {
      ...slow,
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  suggestHomeAssistant: (input: HomeAssistantSelectionRequest) =>
    post<HomeAssistantSelectionResult>('/api/admin/home-assistant/suggest', input, slow),
  selectHomeAssistant: (input: HomeAssistantSelection) =>
    request<HomeAssistantView>('/api/admin/home-assistant/selection', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  homeAssistantAccess: (input: {
    enabled?: boolean;
    knownPeopleOnly?: boolean;
    climateControl?: boolean;
    revision: number;
  }) =>
    request<HomeAssistantView>('/api/admin/home-assistant/access', {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  refreshHomeAssistant: () =>
    post<HomeAssistantView>('/api/admin/home-assistant/refresh', {}, slow),
  importHomeAssistantAssist: () =>
    post<{ selected: string[]; warning: string | null }>(
      '/api/admin/home-assistant/assist',
      {},
      slow,
    ),
  controlHomeAssistant: (input: HomeAssistantCommand) =>
    post<ToolResult>('/api/admin/home-assistant/control', input, slow),
  disconnectHomeAssistant: (revision: number) =>
    request<HomeAssistantView>('/api/admin/home-assistant', {
      method: 'DELETE',
      body: JSON.stringify({ revision }),
    }),
  memory: (profileId: string) =>
    request<MemoryView>('/api/admin/memory/' + encodeURIComponent(profileId)),
  memoryEnabled: (profileId: string, enabled: boolean, version: number) =>
    request<MemoryView>('/api/admin/memory/' + encodeURIComponent(profileId), {
      method: 'PATCH',
      body: JSON.stringify({ enabled, version }),
    }),
  editMemory: (profileId: string, id: string, edit: MemoryEdit) =>
    request<MemoryView>(
      '/api/admin/memory/' + encodeURIComponent(profileId) + '/' + encodeURIComponent(id),
      { method: 'PUT', body: JSON.stringify(edit) },
    ),
  forgetMemory: (profileId: string, id: string | null, version: number) =>
    request<MemoryView>(
      '/api/admin/memory/' +
        encodeURIComponent(profileId) +
        (id ? '/' + encodeURIComponent(id) : ''),
      { method: 'DELETE', body: JSON.stringify({ version }) },
    ),
  personality: (profileId: string | null) =>
    request<PersonalityView>(
      '/api/admin/personality/' + encodeURIComponent(profileId ?? 'household'),
    ),
  savePersonalContext: (profileId: string, context: string) =>
    request<PersonalityView>(
      '/api/admin/personality/' + encodeURIComponent(profileId) + '/context',
      {
        method: 'PUT',
        body: JSON.stringify({ context }),
      },
    ),
  savePersonality: (profileId: string | null, instructions: string, guidance?: HouseholdGuidance) =>
    request<PersonalityView>(
      '/api/admin/personality/' + encodeURIComponent(profileId ?? 'household'),
      {
        method: 'PUT',
        body: JSON.stringify({ instructions, guidance }),
      },
    ),
  blockOpenAI: (blocked: boolean) => post<StateEvent>('/api/admin/openai', { blocked }),
  privacy: (enabled: boolean) =>
    request<StateEvent>('/api/admin/privacy', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  ambientWithoutPresence: (enabled: boolean) =>
    request<StateEvent>('/api/admin/ambient-without-presence', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  auth: (role: Role) => request<{ role: Role | null }>(`/api/auth?role=${role}`),
  login: (password: string) => post<{ role: Role }>('/api/login', { password }),
  logout: () => post<void>('/api/logout', {}),
  state: () => request<StateEvent>('/api/state'),
  command: (command: MirrorCommand) => post<StateEvent>('/api/commands', command),
  opening: (opening: Opening) =>
    request<StateEvent>('/api/admin/opening', {
      method: 'PATCH',
      body: JSON.stringify(opening),
    }),
  delegationMode: (mode: DelegationMode) =>
    request<StateEvent>('/api/admin/delegation-mode', {
      method: 'PATCH',
      body: JSON.stringify({ mode }),
    }),
  cards: (settings: CardSettings) =>
    request<StateEvent>('/api/admin/cards', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),
  delegationModel: (model: string) =>
    request<StateEvent>('/api/admin/delegation-model', {
      method: 'PATCH',
      body: JSON.stringify({ model }),
    }),
  localive: () => request<LocaliveSettingsView>('/api/admin/localive'),
  inspectLocalive: (baseUrl: string, token?: string | null) =>
    post<LocaliveInfo>('/api/admin/localive', { baseUrl, token }, slow),
  useLocalive: (baseUrl: string, voice: LocaliveVoice, token?: string | null) =>
    request<LocaliveSettingsView>('/api/admin/localive', {
      ...slow,
      method: 'PUT',
      body: JSON.stringify({ baseUrl, voice, token }),
    }),
  liveEndpoint: () => request<LiveEndpointView>('/api/admin/live-endpoint'),
  saveLiveEndpoint: (baseUrl: string, key?: string) =>
    request<LiveEndpointView>('/api/admin/live-endpoint', {
      method: 'PATCH',
      body: JSON.stringify({ baseUrl, key, activate: true }),
    }),
  liveModels: () => post<LiveEndpointView>('/api/admin/live-endpoint/models', {}, slow),
  voiceProvider: (provider: string) =>
    request<StateEvent>('/api/admin/voice-provider', {
      method: 'PATCH',
      body: JSON.stringify({ provider }),
    }),
  xaiVoice: () => request<{ voice: string }>('/api/admin/xai-voice'),
  setXaiVoice: (voice: string) =>
    request<{ voice: string }>('/api/admin/xai-voice', {
      method: 'PATCH',
      body: JSON.stringify({ voice }),
    }),
  speechVoice: (voice: string) =>
    request<StateEvent>('/api/admin/voice', {
      method: 'PATCH',
      body: JSON.stringify({ voice }),
    }),
  orbScale: (scale: number) =>
    request<StateEvent>('/api/admin/orb-scale', {
      method: 'PATCH',
      body: JSON.stringify({ scale }),
    }),
  // Google répond parfois en plus de quinze secondes.
  googlePhotos: () => request<GooglePhotosView>('/api/admin/screensaver/google-photos'),
  saveGooglePhotos: (settings: GooglePhotosSettings) =>
    request<GooglePhotosView>('/api/admin/screensaver/google-photos', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  refreshGooglePhotos: () =>
    post<GooglePhotosView>('/api/admin/screensaver/google-photos/refresh', {}, slow),
  screensaverImages: () =>
    request<{ images: ScreensaverImage[]; fallback?: ScreensaverImage[] }>('/api/screensaver'),
  screensaver: () => request<ScreensaverView>('/api/admin/screensaver'),
  screensaverSettings: (settings: ScreensaverSettings) =>
    request<StateEvent>('/api/admin/screensaver', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),
  addScreensaverImage: (file: File) =>
    request<ScreensaverView>('/api/admin/screensaver/images', {
      method: 'POST',
      body: file,
      // Le fichier brut : son type et son nom remplacent l’en-tête JSON par défaut.
      headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
      timeoutMs: SLOW_REQUEST_TIMEOUT_MS,
    }),
  removeScreensaverImages: (ids: string[]) =>
    post<ScreensaverView>('/api/admin/screensaver/images/remove', { ids }),
  installScreensaverCollection: () =>
    post<ScreensaverView>('/api/admin/screensaver/collection', {}),
  advancedAudioBuffer: (enabled: boolean) =>
    request<StateEvent>('/api/admin/advanced-audio-buffer', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  admissionSound: (settings: AdmissionSound) =>
    request<StateEvent>('/api/admin/admission-sound', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),
  webSearch: (enabled: boolean) =>
    request<StateEvent>('/api/admin/web-search', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  greeting: (mode: GreetingMode) =>
    request<StateEvent>('/api/admin/greeting', {
      method: 'PATCH',
      body: JSON.stringify({ mode }),
    }),
  silenceClose: (settings: SilenceClose) =>
    request<StateEvent>('/api/admin/silence-close', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),
  replyClose: (enabled: boolean) =>
    request<StateEvent>('/api/admin/reply-close', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  endWord: (enabled: boolean) =>
    request<StateEvent>('/api/admin/end-word', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  endPhrases: (phrases: string[]) =>
    request<StateEvent>('/api/admin/end-word/phrases', {
      method: 'PATCH',
      body: JSON.stringify({ phrases }),
    }),
  waitForReply: (enabled: boolean) =>
    request<StateEvent>('/api/admin/wait-for-reply', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  visionMode: (mode: VisionMode) =>
    request<{ ok: boolean }>('/api/admin/vision', {
      method: 'PATCH',
      body: JSON.stringify({ mode }),
    }),
  installVision: () =>
    request<{ ok: boolean }>('/api/admin/vision/model', {
      method: 'PATCH',
      body: JSON.stringify({ model: VISION_MODEL }),
    }),
  visionDevice: (device: VisionDevice) =>
    request<{ ok: boolean }>('/api/admin/vision/device', {
      method: 'PATCH',
      body: JSON.stringify({ device }),
    }),
  imageGeneration: (patch: {
    enabled?: boolean;
    preload?: boolean;
    model?: ImageGenerationModel;
    sanaSteps?: 2 | 4;
    illustrateCards?: boolean;
    provider?: ImageGenerationProvider;
    openaiModel?: OpenAIImageModel;
    openaiQuality?: OpenAIImageQuality;
  }) =>
    request<ImageGenerationStatus>('/api/admin/image-generation', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  installImageGeneration: () =>
    post<ImageGenerationStatus>('/api/admin/image-generation/install', {}),
  addProfile: (name: string, memoryEnabled = true) =>
    post<Profile>('/api/admin/profiles', { name, memoryEnabled }),
  renameProfile: (id: string, name: string) =>
    request<Profile>(`/api/admin/profiles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteProfile: (id: string) =>
    request<void>(`/api/admin/profiles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  /** Lecture ponctuelle de l’état des périphériques, dont les visages mémorisés. */
  devices: () => request<DevicesStatus>('/api/admin/devices'),
  enrollFace: (id: string, mode: EnrollmentMode) =>
    post<{ ok: boolean }>(`/api/admin/profiles/${encodeURIComponent(id)}/enroll`, { mode }),
  cancelEnrollment: () => request<{ ok: boolean }>('/api/admin/enrollment', { method: 'DELETE' }),
  customProvider: () => request<CustomProviderView>('/api/admin/custom-provider'),
  saveCustomProvider: (settings: CustomProviderSettings) =>
    request<CustomProviderView>('/api/admin/custom-provider', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),
  discoverCustomProviderModels: (baseUrl: string) =>
    post<CustomProviderView>('/api/admin/custom-provider/models', { baseUrl }, slow),
  secrets: () => request<{ secrets: SecretView[] }>('/api/admin/secrets'),
  saveSecret: (env: string, value: string, boundUrl?: string) =>
    request<{ secrets: SecretView[] }>(`/api/admin/secrets/${encodeURIComponent(env)}`, {
      method: 'PUT',
      body: JSON.stringify({ value, boundUrl }),
    }),
  deleteSecret: (env: string, boundUrl?: string) =>
    request<{ secrets: SecretView[] }>(`/api/admin/secrets/${encodeURIComponent(env)}`, {
      method: 'DELETE',
      ...(boundUrl && { body: JSON.stringify({ boundUrl }) }),
    }),
  alarms: () => request<AlarmsView>('/api/admin/alarms'),
  saveAlarmSettings: (settings: Partial<AlarmSettings>) =>
    request<AlarmsView>('/api/admin/alarms/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  createAlarm: (input: Omit<AlarmRequest, 'target'>) =>
    post<AlarmsView>('/api/admin/alarms', input),
  stopAlarm: (id: string) =>
    post<AlarmsView>(`/api/admin/alarms/${encodeURIComponent(id)}/stop`, {}),
  stopPlayer: () => post<{ ok: boolean }>('/api/admin/player/stop', {}),
  deleteAlarm: (id: string) =>
    request<AlarmsView>(`/api/admin/alarms/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  mail: () => request<MailView>('/api/admin/mail'),
  saveMailSettings: (settings: Partial<MailSettings>) =>
    request<MailView>('/api/admin/mail/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  saveMailPassword: (value: string) =>
    request<MailView>('/api/admin/mail/password', {
      method: 'PUT',
      body: JSON.stringify({ value }),
    }),
  deleteMailPassword: () => request<MailView>('/api/admin/mail/password', { method: 'DELETE' }),
  addMailRecipient: (input: Pick<MailRecipient, 'name' | 'address' | 'profileId'>) =>
    post<MailView>('/api/admin/mail/recipients', input),
  updateMailRecipient: (id: string, input: Pick<MailRecipient, 'name' | 'address' | 'profileId'>) =>
    request<MailView>(`/api/admin/mail/recipients/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  deleteMailRecipient: (id: string) =>
    request<MailView>(`/api/admin/mail/recipients/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  /** Connexion seule (null) ou e-mail d’essai à un destinataire : le serveur SMTP peut tarder. */
  testMail: (recipientId: string | null) =>
    post<{ ok: boolean; summary: string; mail: MailView }>(
      '/api/admin/mail/test',
      { recipientId },
      slow,
    ),
  changePassword: (current: string, next: string) =>
    post<{ ok: boolean }>('/api/admin/password', { current, next }),
  restartServer: () => post<{ ok: boolean }>('/api/admin/restart', {}),
  satellites: () =>
    request<{ satellites: SatelliteView[]; pending?: PendingSatelliteView[] }>(
      '/api/admin/satellites',
    ),
  acceptSatellite: (requestId: string, name: string) =>
    post<{ satellite: SatelliteView }>(
      '/api/admin/satellites/pending/' + encodeURIComponent(requestId) + '/accept',
      { name },
    ),
  identifySatellite: (requestId: string) =>
    post<{ ok: boolean }>(
      '/api/admin/satellites/pending/' + encodeURIComponent(requestId) + '/identify',
      {},
    ),
  rejectSatellite: (requestId: string) =>
    request<{ ok: boolean }>('/api/admin/satellites/pending/' + encodeURIComponent(requestId), {
      method: 'DELETE',
    }),
  createSatellite: (name: string) =>
    post<{ satellite: SatelliteView; token: string }>('/api/admin/satellites', { name }),
  updateSatellite: (
    id: string,
    patch: Partial<SatelliteSettings> & { name?: string; profileId?: string | null },
  ) =>
    request<{ satellite: SatelliteView }>('/api/admin/satellites/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  renewSatelliteToken: (id: string) =>
    post<{ token: string }>('/api/admin/satellites/' + encodeURIComponent(id) + '/token', {}),
  removeSatellite: (id: string) =>
    request<{ ok: boolean }>('/api/admin/satellites/' + encodeURIComponent(id), {
      method: 'DELETE',
    }),
  forgetTrustedDevices: () =>
    request<{ ok: boolean }>('/api/admin/trusted-devices', { method: 'DELETE' }),
  portable: () => request<PortableStatus>('/api/admin/portable'),
  connectPortable: () => post<PortableStatus>('/api/admin/portable/connect', {}, slow),
  servePortable: (on: boolean) => post<PortableStatus>('/api/admin/portable/serve', { on }, slow),
  logoutPortable: () => post<PortableStatus>('/api/admin/portable/logout', {}),
  // Reconnaissance du locuteur.
  enrollVoice: (id: string) =>
    post<{ ok: boolean }>(`/api/admin/profiles/${encodeURIComponent(id)}/voice`, {}),
  cancelVoiceEnrollment: () =>
    request<{ ok: boolean }>('/api/admin/voice-enrollment', { method: 'DELETE' }),
  forgetVoice: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/profiles/${encodeURIComponent(id)}/voice`, {
      method: 'DELETE',
    }),
  setVoiceSettings: (threshold: number, margin: number, cameraConfirms: boolean) =>
    request<{ ok: boolean }>('/api/admin/voice-recognition', {
      method: 'PUT',
      body: JSON.stringify({ threshold, margin, cameraConfirms }),
    }),
  forgetFace: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/profiles/${encodeURIComponent(id)}/face`, {
      method: 'DELETE',
    }),
  moduleStore: () => request<ModuleStoreView>('/api/admin/module-store'),
  /** Le dépôt est lu et téléchargé avant d’être gardé : quelques secondes. */
  addModuleRepository: (url: string, branch: string | null) =>
    post<ModuleStoreView>('/api/admin/module-store/repositories', { url, branch }, slow),
  removeModuleRepository: (id: string) =>
    request<ModuleStoreView>('/api/admin/module-store/repositories/' + encodeURIComponent(id), {
      method: 'DELETE',
    }),
  checkModuleRepository: (id: string) =>
    post<ModuleStoreView>(
      '/api/admin/module-store/repositories/' + encodeURIComponent(id) + '/check',
      {},
      slow,
    ),
  checkModuleRepositories: () =>
    post<ModuleStoreView>('/api/admin/module-store/check', {}, { timeoutMs: 120_000 }),
  updateModuleRepository: (id: string) =>
    post<ModuleStoreView>(
      '/api/admin/module-store/repositories/' + encodeURIComponent(id) + '/update',
      {},
    ),
  installModule: (repository: string, module: string) =>
    post<ModuleStoreView>('/api/admin/module-store/install', { repository, module }),
  uninstallModule: (id: string) =>
    post<ModuleStoreView>(
      '/api/admin/module-store/modules/' + encodeURIComponent(id) + '/uninstall',
      {},
    ),
  coreUpdate: () => request<CoreUpdateView>('/api/admin/core-update'),
  /** `git fetch` vers le dépôt de Cornelius : jusqu’à une minute et demie. */
  checkCoreUpdate: () =>
    post<CoreUpdateView>('/api/admin/core-update/check', {}, { timeoutMs: 100_000 }),
  applyCoreUpdate: (commit: string) =>
    post<CoreUpdateView>('/api/admin/core-update/apply', { commit }, { timeoutMs: 100_000 }),
  addons: () => request<AddonCatalog>('/api/admin/addons'),
  createAddonInstance: (input: AddonInstanceInput) =>
    post<AddonInstanceView>('/api/admin/addons/instances', input),
  updateAddonInstance: (id: string, input: AddonInstancePatch) =>
    request<AddonInstanceView>(`/api/admin/addons/instances/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteAddonInstance: (id: string) =>
    request<void>(`/api/admin/addons/instances/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  testAddonInstance: (id: string) =>
    post<AddonTestResult>(`/api/admin/addons/instances/${encodeURIComponent(id)}/test`, {}, slow),
  validateAddonConfig: (addonId: string, config: Record<string, unknown>) =>
    post<{ errors: AddonConfigError[] }>(
      `/api/admin/addons/${encodeURIComponent(addonId)}/validate`,
      { config },
    ),
  searchAddon: (
    addonId: string,
    input: { kind: string; query?: string; values?: Record<string, unknown> },
  ) =>
    post<{ results: AddonSearchResultView[] }>(
      `/api/admin/addons/${encodeURIComponent(addonId)}/search`,
      input,
      slow,
    ),
  actions: () => request<HttpActionView[]>('/api/admin/actions'),
  createAction: (input: HttpActionInput) => post<HttpActionView>('/api/admin/actions', input),
  updateAction: (id: string, patch: HttpActionPatch) =>
    request<HttpActionView>(`/api/admin/actions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteAction: (id: string) =>
    request<void>(`/api/admin/actions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  testAction: (id: string) =>
    post<ActionTestResultView>(`/api/admin/actions/${encodeURIComponent(id)}/test`, {}, slow),
  actionConfirmations: () => request<ActionConfirmationView[]>('/api/admin/actions/confirmations'),
  actionRuns: () => request<ActionRunView[]>('/api/admin/actions/runs'),
  rejectActionConfirmation: (id: string) =>
    post<{ ok: boolean }>(`/api/admin/actions/confirmations/${encodeURIComponent(id)}/reject`, {}),
  approveActionConfirmation: (id: string) =>
    post<{ ok: boolean }>(`/api/admin/actions/confirmations/${encodeURIComponent(id)}/approve`, {}),
};

export function errorMessage(error: unknown): string {
  if (error instanceof RequestTimeoutError) return error.message;
  // DOMException n’hérite pas d’Error partout : le nom suffit à reconnaître ces erreurs.
  const name =
    typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : '';
  if (name === 'TimeoutError') return WRITE_TIMEOUT_MESSAGE;
  if (name === 'AbortError') return 'Demande interrompue avant la réponse du serveur.';
  if (error instanceof SyntaxError)
    return 'Réponse illisible du serveur. Réessayez, puis consultez le Journal si cela persiste.';
  return error instanceof TypeError
    ? 'Le serveur est injoignable. Vérifiez la connexion locale.'
    : error instanceof Error
      ? error.message
      : 'Une erreur est survenue. Réessayez.';
}
