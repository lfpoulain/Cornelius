import { cleanEndPhrases } from './live/conversation-end.js';
import type { LocaliveSettings } from '../shared/localive.js';
import type { VoiceProvider } from '../shared/voice-provider.js';
import { DEFAULT_CARD_SETTINGS, type CardSettings } from '../shared/cards.js';
import { ORB_SCALE_DEFAULT } from '../shared/display.js';
import { DEFAULT_LIVE_VOICE, type LiveVoice } from '../shared/voices.js';
import { DEFAULT_SCREENSAVER, type ScreensaverSettings } from '../shared/screensaver.js';
import { openingFromSettings, settingsForOpening, type Opening } from '../shared/opening.js';
import {
  DEFAULT_PRESENCE_TIMINGS,
  isPresenceTimings,
  type PresenceTimings,
} from '../shared/presence-timings.js';
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_DELEGATION_MODE,
  isDelegationMode,
  type DelegationMode,
} from '../shared/delegation.js';
import { isDelegationModel } from '../shared/live-endpoint.js';
import {
  DEFAULT_ADMISSION_SOUND,
  isAdmissionSound,
  type AdmissionSound,
} from '../shared/admission-sound.js';
import {
  DEFAULT_GREETING_MODE,
  DEFAULT_SILENCE_CLOSE,
  isGreetingMode,
  isSilenceClose,
  type GreetingMode,
  type SilenceClose,
} from '../shared/conversation.js';
import { validators } from '../shared/validation.js';
import { validateObservation } from '../shared/commands.js';
import type {
  DisplayCard,
  ImageGenerationActivity,
  MirrorCommand,
  MirrorSetup,
  MirrorState,
  PerceptionObservation,
  Profile,
  Scope,
  SessionMode,
  SessionState,
  StateEvent,
  VoiceActivity,
} from '../shared/types.js';
import type { ProfileRepository } from './storage.js';

export interface SessionPreferencesStore {
  getPresenceTimings?(): PresenceTimings;
  setPresenceTimings?(settings: PresenceTimings): void;
  getOpenAIBlocked?(): boolean;
  getManualStop(): boolean;
  setManualStop(stopped: boolean): void;
  getPrivacyMode?(): boolean;
  setPrivacyMode?(enabled: boolean): void;
  getAmbientWithoutPresence?(): boolean;
  setAmbientWithoutPresence?(enabled: boolean): void;
  getSessionMode?(): SessionMode;
  setSessionMode?(mode: SessionMode): void;
  getWakeWordEnabled?(): boolean;
  setWakeWordEnabled?(enabled: boolean): void;
  getAdvancedAudioBuffer?(): boolean;
  setAdvancedAudioBuffer?(enabled: boolean): void;
  getOrbScale?(): number;
  setOrbScale?(scale: number): void;
  getVoiceProvider?(): VoiceProvider;
  setVoiceProvider?(provider: VoiceProvider, settings?: LocaliveSettings): void;
  getSpeechVoice?(): LiveVoice;
  setSpeechVoice?(voice: LiveVoice): void;
  getCardSettings?(): CardSettings;
  setCardSettings?(settings: CardSettings): void;
  getDelegationMode?(): DelegationMode;
  setDelegationMode?(mode: DelegationMode): void;
  getDelegationModel?(): string;
  setDelegationModel?(model: string): void;
  getAdmissionSound?(): AdmissionSound;
  setAdmissionSound?(settings: AdmissionSound): void;
  getWebSearchEnabled?(): boolean;
  setWebSearchEnabled?(enabled: boolean): void;
  getGreetingMode?(): GreetingMode;
  setGreetingMode?(mode: GreetingMode): void;
  getKnownPeopleOnly?(): boolean;
  setKnownPeopleOnly?(enabled: boolean): void;
  getSilenceClose?(): SilenceClose;
  setSilenceClose?(settings: SilenceClose): void;
  getReplyClose?(): boolean;
  setReplyClose?(enabled: boolean): void;
  getEndWord?(): boolean;
  setEndWord?(enabled: boolean): void;
  getEndPhrases?(): string[];
  setEndPhrases?(phrases: string[]): void;
  getWaitForReply?(): boolean;
  setWaitForReply?(enabled: boolean): void;
  getVoiceRecognition?(): boolean;
  setVoiceRecognition?(enabled: boolean): void;
  getCameraOnWake?(): boolean;
  setCameraOnWake?(enabled: boolean): void;
  getCameraConfirms?(): boolean;
  getScreensaver?(): ScreensaverSettings;
  setScreensaver?(settings: ScreensaverSettings): void;
}

export interface SessionTransport {
  unavailableReason?(): string | null;
  open(scope: Scope): void;
  close(interactionId: string): void;
  /** Provider charges for wall-clock session duration, so idle time must always be bounded. */
  meteredByDuration?(): boolean;
  /** Session déjà ouverte : ajoute les informations personnelles sans la recréer (mode 1). */
  identify?(scope: Scope): void;
  /** Une admission est probable : préparer les connexions réseau, sans créer de session. */
  prewarm?(): void;
}

const limits = {
  sensorMs: 2000,
  browserMs: 5000,
  connectionMs: 5000,
  closeMs: 5000,
  // Lectures caméra ratées tolérées avant de déclarer la caméra indisponible.
  cameraFaultMs: 1000,
  // Images sans regard ignorées (clignement, flou) pendant la confirmation du regard.
  gazeFlickerMs: 300,
};
// Une deuxième personne doit être vue sur deux observations consécutives (mode vie privée).
const privacyConfirmFrames = 2;
const voiceOutputGraceMs = 900;
/**
 * Fermeture après la première réponse : calme à attendre une fois la réponse finie, pour qu’un
 * outil qui se termine ne ferme pas la conversation avant la suite de la réponse.
 */
const replyCloseGraceMs = 2_000;
/**
 * Mot de fin : calme à attendre après la dernière réponse de Cornelius (« avec plaisir »), puis
 * délai maximal au-delà duquel la conversation se ferme même si la pièce reste bruyante.
 */
const endWordGraceMs = 2_000;
const endWordMaxMs = 10_000;
/** Outil ou délégation en cours après le mot de fin : fermeture forcée seulement au-delà. */
const endWordBusyMaxMs = 30_000;
/**
 * Travail de Cornelius sans aucun signe depuis ce délai : sa fin n’est jamais arrivée (réponse
 * perdue, outil muet). Le silence recompte alors, sinon la conversation resterait ouverte, et
 * facturée, sans limite. Plus long que l’outil le plus lent : une image, trois minutes.
 */
const assistantBusyMaxMs = 4 * 60_000;
// Mode voix : délai laissé à la caméra pour reconnaître la personne après le mot d’appel.
const voiceIdentityWindowMs = 8000;
// La première image peut tarder, mais une caméra rallumée en pleine discussion ne doit pas
// attribuer les données du nouveau visage à la conversation anonyme déjà en cours.
const voiceIdentityMaxMs = 15_000;

/**
 * Chemins d’ouverture : présence (automatic), bouton (manual), mot d’appel (wake), et reprise
 * de la même conversation après un changement de contexte (resume).
 */
type OpenSource = 'automatic' | 'manual' | 'wake' | 'resume' | 'satellite';
const satelliteMembersDiagnostic =
  'Satellite : l’ouverture est réservée aux membres. La caméra ne vérifie le visage qu’après l’ouverture.';
const unknownVoiceDiagnostic =
  'Mot d’appel sans suite : ni la voix ni le visage d’un membre du foyer n’ont été reconnus.';
/** Caméra seulement au mot d’appel, membres : délai laissé au visage quand la voix ne suffit pas. */
const wakeCheckMs = 6000;
const privacyDiagnostic = 'Mode vie privée : plusieurs personnes détectées.';
const mirrorClosedDiagnostic = 'Ouvrez le miroir pour démarrer une session.';
const voiceInactiveDiagnostic =
  'Activez la voix sur le miroir pour autoriser le microphone et le son.';
const refusedResultPrefix = 'Résultat refusé : ';
const unknownPersonDiagnostic =
  'Personne non reconnue : seules les personnes du foyer ouvrent une conversation.';

/** The sole authority for session admission, identity and display ownership. */
export class SessionController {
  readonly bootId = randomUUID();
  private sequence = 0;
  private publishedState = '';
  private listeners = new Set<(event: StateEvent) => void>();
  private session: SessionState = {
    phase: 'idle',
    reason: null,
    mode: 3,
    interactionId: null,
    profileEpoch: 0,
    contextVersion: 0,
    startedAt: null,
    readyAt: null,
    manualStop: false,
    microphoneEnabled: false,
    satellite: null,
  };
  private profile: Profile | null = null;
  private selection: MirrorState['selection'] = 'household';
  private cards: DisplayCard[] = [];
  private ambientProjection: ((state: MirrorState) => MirrorState['ambientDisplays']) | null = null;

  setAmbientProjection(project: (state: MirrorState) => MirrorState['ambientDisplays']): void {
    this.ambientProjection = project;
  }
  private alarmsProjection: ((state: MirrorState) => MirrorState['alarms']) | null = null;
  setAlarmsProjection(project: (state: MirrorState) => MirrorState['alarms']): void {
    this.alarmsProjection = project;
  }
  private playerProjection: (() => MirrorState['player']) | null = null;
  /** Ce qui joue sur le miroir, diffusé avec l’état (lecteur audio des modules). */
  setPlayerProjection(project: () => MirrorState['player']): void {
    this.playerProjection = project;
  }
  private announceProjection: (() => MirrorState['announcement']) | null = null;
  /** Annonce vocale que le miroir doit lire, diffusée avec l’état. */
  setAnnounceProjection(project: () => MirrorState['announcement']): void {
    this.announceProjection = project;
  }
  private faceEnrollmentProjection: (() => boolean) | null = null;
  /** Un visage est en cours d’enregistrement : le miroir ne se recharge pas pendant ce temps. */
  setFaceEnrollmentProjection(project: () => boolean): void {
    this.faceEnrollmentProjection = project;
  }
  private voiceEnrollmentProjection: (() => boolean) | null = null;
  setVoiceEnrollmentProjection(project: () => boolean): void {
    this.voiceEnrollmentProjection = project;
  }
  private voice: VoiceActivity = { phase: 'idle', startedAt: 0, endsAt: null };
  private voiceSignals: MirrorState['voiceSignals'];
  private voiceMicrophone: MirrorState['voiceMicrophone'];
  private setup: MirrorSetup = { openaiKey: false, perception: false };

  /**
   * Configuration du premier lancement (clé présente, service de perception connecté), diffusée
   * au miroir comme à l’administration pour qu’aucun écran ne se dise prêt à tort.
   */
  setSetup(patch: Partial<MirrorSetup>): void {
    const next = { ...this.setup, ...patch };
    if (
      next.openaiKey === this.setup.openaiKey &&
      next.mistralKey === this.setup.mistralKey &&
      next.voiceKey === this.setup.voiceKey &&
      next.compatibleLive === this.setup.compatibleLive &&
      next.perception === this.setup.perception
    )
      return;
    this.setup = next;
    this.publish();
  }
  private webSearchActive = false;
  private imageActivity: ImageGenerationActivity | null = null;
  private observation: PerceptionObservation | null = null;
  private rawObservation: PerceptionObservation | null = null;
  private perceptionListeners = new Set<() => void>();
  subscribePerception(listener: () => void): () => void {
    this.perceptionListeners.add(listener);
    return () => this.perceptionListeners.delete(listener);
  }
  memoryObservedAt(): number | null {
    return this.rawObservation?.observedAt ?? null;
  }
  memoryProfileId(): string | null {
    const profile = this.dataProfile();
    if (!profile) return null;
    // Sur un satellite, le profil vaut uniquement pour cette conversation.
    if (this.satelliteSession()) return profile.id;
    const input = this.rawObservation;
    if (
      !input ||
      input.health !== 'ok' ||
      !input.presence ||
      this.now() - input.observedAt >= limits.sensorMs ||
      input.people.length !== 1 ||
      input.people[0]!.profileId !== profile.id
    )
      return null;
    return profile.id;
  }
  private retiredProducers = new Set<string>();
  // Visage suivi qui porte le profil automatique, et dernière fois qu’il a été reconnu.
  private profileTrackId: string | null = null;
  private profileSeenAt: number | null = null;
  private cameraFaultSince: number | null = null;
  private crowdedFrames = 0;
  // Fin prévue de la dernière réponse de Cornelius (réflexion ou parole) dans la session.
  private assistantActiveUntil = 0;
  private presentSince: number | null = null;
  private presenceStable = false;
  private absenceSince: number | null = null;
  private engagedSince: number | null = null;
  private disengagedSince: number | null = null;
  private engagementId: string | null = null;
  private reengagementRequired = false;
  private consumedTrigger: string | null = null;
  private browserAudioReady = true;
  private browserSeenAt: number | null = null;
  private closingAt: number | null = null;
  private started = false;
  private controlReady = false;
  /** Réouverture demandée à la fin de la clôture en cours, et par quel chemin. */
  private reopenAfterClose: OpenSource | null = null;
  private diagnostic: string | null = null;
  private handledCalls = new Set<string>();
  private privacyMode = false;
  /** Affichage permanent du foyer même sans présence détectée (#91). */
  private ambientWithoutPresence = false;
  private wakeWordEnabled = false;
  private advancedAudioBuffer = false;
  private orbScale = ORB_SCALE_DEFAULT;
  private voiceProvider: VoiceProvider = 'openai';
  private screensaver: ScreensaverSettings = { ...DEFAULT_SCREENSAVER };
  private screensaverImages = { count: 0, revision: '' };
  private speechVoice: LiveVoice = DEFAULT_LIVE_VOICE;
  private cardSettings: CardSettings = { ...DEFAULT_CARD_SETTINGS };
  private admissionSound: AdmissionSound = { ...DEFAULT_ADMISSION_SOUND };
  private webSearch = true;
  private greeting: GreetingMode = DEFAULT_GREETING_MODE;
  private knownPeopleOnly = false;
  private silenceClose: SilenceClose = { ...DEFAULT_SILENCE_CLOSE };
  // Fin de parole du satellite de la conversation en cours (null : celle du foyer).
  private satelliteSilenceMs: number | null = null;
  private voiceRecognition = false;
  /** Caméra seulement au mot d’appel : éteinte en veille avec « Cornelius ». */
  private cameraOnWake = false;
  /** Mode « la voix ouvre, la caméra confirme » : les données personnelles attendent le visage. */
  private cameraConfirms = false;
  /** Identité donnée par la voix seule, pas encore confirmée par le visage : données retenues. */
  private identityProvisional = false;
  /** Profil choisi par la voix pour la conversation en cours. */
  private voiceProfileId: string | null = null;
  /** Mot d’appel en attente d’un visage reconnu (voix non reconnue), jusqu’à cette date. */
  private wakeCheckUntil: number | null = null;
  private replyClose = false;
  /** Localive : pause du micro jusqu’à la fin de la lecture. */
  private waitForReply = false;
  // Fermeture après la première réponse : la personne a parlé, puis Cornelius lui a répondu.
  private userTurnHeard = false;
  private replyHeard = false;
  private endWord = false;
  private endPhrases: string[] = [];
  // Mot de fin : la personne a clos l’échange, la conversation se ferme dès que Cornelius se tait.
  private endRequestedAt: number | null = null;
  // Depuis quand Cornelius se tait, après la demande de fin.
  private endQuietSince: number | null = null;
  // Fin sur silence devant le miroir : seul un regard détourné puis revenu rouvre la conversation.
  private gazeBreakRequired = false;
  // Mode voix : fin de la fenêtre pendant laquelle la caméra peut rattacher un profil.
  private voiceIdentityUntil: number | null = null;
  /** Première image de la caméra reçue depuis l’ouverture : le délai de reconnaissance part d’elle. */
  private voiceIdentityCameraSeen = false;
  private delegationMode = DEFAULT_DELEGATION_MODE;
  /** Modèle de délégation imposé ; vide : celui du mode. */
  private delegationModel = '';
  private wakeWordReady = false;
  private wakeWordDetail: string | null = 'Modèle Cornelius indisponible.';
  private silenceSince: number | null = null;
  private userSpeaking = false;
  private assistantBusy = false;
  /** Dernier signe du travail en cours de Cornelius. */
  private assistantBusyAt = 0;
  private assistantOutputUntil: number | null = null;
  private timings: PresenceTimings = { ...DEFAULT_PRESENCE_TIMINGS };
  private engagementAt: number | null = null;
  private measuredPresence: number | null = null;
  private startupPresenceAt: number | null = null;
  private startupEngagementAt: number | null = null;
  private startupWakeAt: number | null = null;

  constructor(
    private readonly profiles: ProfileRepository,
    private readonly transport: SessionTransport,
    private readonly now: () => number = Date.now,
    private readonly preferences?: SessionPreferencesStore,
    private readonly measure?: (name: string, details: Record<string, unknown>) => void,
  ) {
    this.session.manualStop = preferences?.getManualStop() ?? false;
    this.session.mode = preferences?.getSessionMode?.() ?? 3;
    this.privacyMode = preferences?.getPrivacyMode?.() ?? false;
    this.ambientWithoutPresence = preferences?.getAmbientWithoutPresence?.() ?? false;
    this.wakeWordEnabled =
      this.session.mode === 4 || (preferences?.getWakeWordEnabled?.() ?? false);
    if (this.session.mode === 4) preferences?.setWakeWordEnabled?.(true);
    this.advancedAudioBuffer = preferences?.getAdvancedAudioBuffer?.() ?? false;
    this.orbScale = preferences?.getOrbScale?.() ?? ORB_SCALE_DEFAULT;
    this.voiceProvider = preferences?.getVoiceProvider?.() ?? 'openai';
    this.screensaver = { ...(preferences?.getScreensaver?.() ?? DEFAULT_SCREENSAVER) };
    this.speechVoice = preferences?.getSpeechVoice?.() ?? DEFAULT_LIVE_VOICE;
    this.cardSettings = preferences?.getCardSettings?.() ?? { ...DEFAULT_CARD_SETTINGS };
    this.admissionSound = { ...(preferences?.getAdmissionSound?.() ?? DEFAULT_ADMISSION_SOUND) };
    this.webSearch = preferences?.getWebSearchEnabled?.() ?? true;
    this.greeting = preferences?.getGreetingMode?.() ?? DEFAULT_GREETING_MODE;
    this.knownPeopleOnly = preferences?.getKnownPeopleOnly?.() ?? false;
    this.silenceClose = { ...(preferences?.getSilenceClose?.() ?? DEFAULT_SILENCE_CLOSE) };
    this.voiceRecognition = preferences?.getVoiceRecognition?.() ?? false;
    this.cameraOnWake = preferences?.getCameraOnWake?.() ?? false;
    this.cameraConfirms = preferences?.getCameraConfirms?.() ?? false;
    this.replyClose = preferences?.getReplyClose?.() ?? false;
    this.endWord = preferences?.getEndWord?.() ?? false;
    this.endPhrases = cleanEndPhrases(preferences?.getEndPhrases?.() ?? []);
    this.waitForReply = preferences?.getWaitForReply?.() ?? false;
    this.delegationMode = preferences?.getDelegationMode?.() ?? DEFAULT_DELEGATION_MODE;
    this.delegationModel = preferences?.getDelegationModel?.() ?? '';
    this.timings = { ...(preferences?.getPresenceTimings?.() ?? DEFAULT_PRESENCE_TIMINGS) };
  }

  subscribe(listener: (event: StateEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  scope(): Scope {
    return {
      interactionId: this.session.interactionId,
      profileEpoch: this.session.profileEpoch,
      contextVersion: this.session.contextVersion,
    };
  }

  private current(scope: Scope): boolean {
    return (
      scope.interactionId !== null &&
      scope.interactionId === this.session.interactionId &&
      scope.profileEpoch === this.session.profileEpoch &&
      scope.contextVersion === this.session.contextVersion
    );
  }

  private sensorHealthy(): boolean {
    return (
      !this.satelliteSession() &&
      !!this.observation &&
      this.observation.health === 'ok' &&
      this.now() - this.observation.observedAt < limits.sensorMs
    );
  }

  private browserHealthy(): boolean {
    return this.browserSeenAt !== null && this.now() - this.browserSeenAt < limits.browserMs;
  }

  /** Regard affiché : lissé sur le délai de confirmation pour ne pas clignoter à chaque image. */
  private isEngaged(): boolean {
    if (!this.sensorHealthy() || this.engagementId === null) return false;
    if (this.observation?.engaged) return true;
    return (
      this.disengagedSince !== null && this.now() - this.disengagedSince < this.timings.engagementMs
    );
  }

  private absenceDelay(): number {
    // Une occultation perd à la fois le visage et le regard. Pendant une conversation, dans
    // tous les modes caméra, le profil et le cycle tiennent au moins le délai de désengagement.
    return ['connecting', 'ready'].includes(this.session.phase)
      ? Math.max(this.timings.absenceMs, this.timings.disengagementMs)
      : this.timings.absenceMs;
  }

  private absenceExpired(now: number): boolean {
    return this.absenceSince !== null && now - this.absenceSince >= this.absenceDelay();
  }

  /** Lecture légère de la session pour les chemins fréquents (audio, événements Live). */
  sessionState(): Readonly<SessionState> {
    return this.session;
  }

  isOpenAIBlocked(): boolean {
    return this.preferences?.getOpenAIBlocked?.() ?? false;
  }

  isBrowserConnected(): boolean {
    return this.browserHealthy();
  }

  isAdvancedAudioBuffer(): boolean {
    return this.advancedAudioBuffer;
  }

  isWebSearchEnabled(): boolean {
    return this.webSearch;
  }

  /** Mot de fin : l’outil conversation__end est proposé à la session. */
  isEndWordEnabled(): boolean {
    return this.endWord;
  }

  /** Formules de fin propres au foyer, en plus de « merci », « c’est tout »… */
  getEndPhrases(): string[] {
    return [...this.endPhrases];
  }

  isWaitForReply(): boolean {
    return this.waitForReply;
  }

  greetingMode(): GreetingMode {
    return this.greeting;
  }

  isVoiceRecognitionEnabled(): boolean {
    return this.voiceRecognition;
  }

  isCameraOnWake(): boolean {
    return this.cameraOnWake;
  }

  isCameraConfirms(): boolean {
    return this.cameraConfirms;
  }

  /** La caméra accompagne la voix reconnue pendant la conversation, même après confirmation. */
  voiceNeedsCamera(): boolean {
    return this.voiceProfileId !== null && (this.cameraConfirms || this.identityProvisional);
  }

  /** Une conversation peut déjà avoir transmis le contexte personnel au fournisseur. */
  cameraConfirmationConflict(enabled: boolean): string | null {
    return enabled !== this.cameraConfirms && !['idle', 'blocked'].includes(this.session.phase)
      ? 'Terminez la conversation avant de changer la confirmation par le visage.'
      : null;
  }

  setCameraConfirms(enabled: boolean): void {
    const conflict = this.cameraConfirmationConflict(enabled);
    if (conflict) throw new Error(conflict);
    this.cameraConfirms = enabled;
  }

  /**
   * Profil pour les données personnelles (mémoire, agents, courriels, rappels, commandes d'un
   * membre). En mode « la caméra confirme », une identité donnée par la voix seule est provisoire :
   * le prénom et le style restent, mais les données attendent que la caméra confirme le visage.
   */
  dataProfile(): Readonly<Profile> | null {
    return this.identityProvisional ? null : this.profile;
  }

  /** Un mot d’appel attend la caméra pour savoir si c’est un membre du foyer. */
  isWakeCheckPending(): boolean {
    return this.wakeCheckUntil !== null && this.now() <= this.wakeCheckUntil;
  }

  /**
   * Cornelius salue-t-il à l’ouverture ? Oui, sauf en mode voix classique où la demande suit
   * le mot d’appel d’un trait. Avec « caméra seulement au mot d’appel » (étape 4 aussi), il salue
   * comme avant l’option : la personne dit « Cornelius » et attend son « Bonjour ».
   */
  greetsAfterWake(): boolean {
    return this.session.mode !== 4 || this.cameraOnWake;
  }

  // Accesseurs légers : `snapshot()` relit les profils en base et clone tout l’état, ce qui
  // est trop cher pour lire un seul champ à chaque appel d’outil ou événement Live.
  /** Profil actif de la conversation, tel que publié dans `activeProfile`. */
  activeProfile(): Readonly<Profile> | null {
    return this.profile;
  }

  /** Cartes affichées, celle du dessus en premier, telles que publiées dans `cards`. */
  displayedCards(): readonly Readonly<DisplayCard>[] {
    const now = this.now();
    return this.cards.filter((card) => card.expiresAt > now && this.current(card));
  }

  voicePhase(): VoiceActivity['phase'] {
    return this.voice.phase;
  }

  getDelegationMode(): DelegationMode {
    return this.delegationMode;
  }

  /** La veille écoute « Cornelius » : un arrêt manuel ne l’éteint pas, le mot le lève. */
  isWakeListening(): boolean {
    return (
      this.wakeWordEnabled && this.wakeWordReady && ['idle', 'blocked'].includes(this.session.phase)
    );
  }

  /** Santé caméra et cycle de regard tels que publiés, sans projection complète de l’état. */
  presenceScope(): { healthy: boolean; engagementId: string | null } {
    // Mode voix : la caméra n’est saine que pendant une conversation qui l’a allumée.
    const healthy = this.sensorHealthy();
    return { healthy, engagementId: healthy ? this.engagementId : null };
  }

  snapshot(): StateEvent {
    const now = this.now();
    const healthy = this.sensorHealthy();
    const voice = this.session.mode === 4;
    // Mode voix : aucune minuterie de présence ; l’image courante suffit à l’affichage.
    const engaged = voice ? healthy && this.observation!.engaged : this.isEngaged();
    const visibleCards = this.cards.filter((card) => card.expiresAt > now && this.current(card));
    const state: MirrorState = {
      setup: { ...this.setup },
      openaiBlocked: this.isOpenAIBlocked(),
      privacyMode: this.privacyMode,
      privacyBlocked: this.crowdedPrivacy(),
      ambientWithoutPresence: this.ambientWithoutPresence,
      advancedAudioBuffer: this.advancedAudioBuffer,
      orbScale: this.orbScale,
      screensaver: {
        ...this.screensaver,
        imageCount: this.screensaverImages.count,
        revision: this.screensaverImages.revision,
      },
      speechVoice: this.speechVoice,
      voiceProvider: this.voiceProvider,
      cardSettings: { ...this.cardSettings },
      admissionSound: { ...this.admissionSound },
      delegationMode: this.delegationMode,
      delegationModel: this.delegationModel,
      webSearchEnabled: this.webSearch,
      greeting: this.greeting,
      knownPeopleOnly: this.knownPeopleOnly,
      silenceClose: { ...this.silenceClose },
      replyClose: this.replyClose,
      endWord: this.endWord,
      endPhrases: [...this.endPhrases],
      waitForReply: this.waitForReply,
      voiceRecognition: this.voiceRecognition,
      opening: this.opening(),
      wakeWord: {
        enabled: this.wakeWordEnabled,
        ready: this.wakeWordReady,
        detail: this.wakeWordDetail,
      },
      browserConnected: this.browserHealthy(),
      browserAudioReady: this.browserHealthy() && this.browserAudioReady,
      session: { ...this.session },
      presence: {
        state:
          healthy &&
          (voice
            ? this.observation!.presence
            : this.presentSince !== null && now - this.presentSince >= this.timings.presenceMs)
            ? engaged
              ? 'engaged'
              : 'present'
            : 'absent',
        health: healthy ? 'ok' : 'unavailable',
        peopleCount: healthy ? this.observation!.people.length : 0,
        recognizedProfileIds: healthy
          ? [
              ...new Set(
                this.observation!.people.flatMap((person) =>
                  person.profileId ? [person.profileId] : [],
                ),
              ),
            ]
          : [],
        // L'engagement est global : on l'attribue à la personne active, sinon à l'unique personne.
        people: healthy
          ? this.observation!.people.map((person) => ({
              trackId: person.trackId,
              profileId: person.profileId,
              engaged:
                engaged &&
                (this.profile
                  ? person.profileId === this.profile.id
                  : this.observation!.people.length === 1),
            }))
          : [],
        engagementId: healthy ? this.engagementId : null,
        observedAt: this.observation?.observedAt ?? null,
      },
      activeProfile: this.profile,
      dataProfileId: this.dataProfile()?.id ?? null,
      selection: this.selection,
      profiles: this.profiles.list(),
      cards: visibleCards,
      ambientDisplays: [],
      voice: this.voice,
      voiceMicrophone: this.voiceMicrophone,
      voiceSignals: this.voiceSignals,
      webSearchActive: this.webSearchActive,
      imageGeneration: this.imageActivity ? { ...this.imageActivity } : null,
      diagnostic: this.diagnostic,
    };
    // La voix complète le prénom à l’écran, jamais la liste des visages reconnus ni
    // l’observation qui donne accès aux informations personnelles.
    const only = voice && state.presence.peopleCount === 1 ? state.presence.people[0] : null;
    if (
      only?.profileId === null &&
      ['connecting', 'ready', 'closing'].includes(this.session.phase) &&
      this.voiceProfileId !== null &&
      this.profile?.id === this.voiceProfileId &&
      this.selection === 'automatic'
    ) {
      only.profileId = this.voiceProfileId;
      only.engaged = engaged;
    }
    state.ambientDisplays = this.ambientProjection?.(state) ?? [];
    const alarms = this.alarmsProjection?.(state);
    if (alarms) state.alarms = alarms;
    if (this.playerProjection) state.player = this.playerProjection() ?? null;
    if (this.announceProjection) state.announcement = this.announceProjection() ?? null;
    if (this.faceEnrollmentProjection) state.faceEnrollment = this.faceEnrollmentProjection();
    if (this.voiceEnrollmentProjection) state.voiceEnrollment = this.voiceEnrollmentProjection();
    return structuredClone({
      schemaVersion: 1,
      type: 'state',
      bootId: this.bootId,
      sequence: this.sequence,
      sentAt: now,
      ...this.scope(),
      state,
    });
  }

  publish(): void {
    const event = this.snapshot();
    // Sensor timestamps change on every observation, without changing the displayed state.
    const signature = JSON.stringify({
      ...event.state,
      presence: { ...event.state.presence, observedAt: null },
    });
    if (signature === this.publishedState) return;
    this.publishedState = signature;
    event.sequence = ++this.sequence;
    // Un abonné en panne (mémoire sur un disque plein) ne prive pas le miroir de son état.
    const failures: unknown[] = [];
    for (const listener of this.listeners)
      try {
        listener(event);
      } catch (error) {
        failures.push(error);
      }
    if (failures.length) throw failures[0];
  }

  keepalive() {
    return {
      schemaVersion: 1,
      type: 'heartbeat',
      bootId: this.bootId,
      sequence: this.sequence,
      sentAt: this.now(),
    } as const;
  }

  heartbeat(): void {
    this.browserSeenAt = this.now();
  }

  setBrowserAudioReady(ready: boolean): void {
    if (this.browserAudioReady === ready) return;
    this.browserAudioReady = ready;
    // Une conversation de satellite ne passe pas par le navigateur : recharger le miroir ou
    // l’ouvrir dans un autre onglet ne la coupe pas (comme dans tick()).
    if (!ready) {
      if (!this.satelliteSession()) this.close('Préparation du microphone sur le miroir.');
    } else this.resumeAutomatic();
    this.publish();
  }

  /**
   * Rouvre la conversation en cours avec un contexte à jour (outils, profil, réglages). C’est
   * la même conversation : elle reprend même quand le mot d’appel est exigé.
   */
  restart(reason: string): void {
    if (!['connecting', 'ready'].includes(this.session.phase)) return;
    this.reopenAfterClose = 'resume';
    this.close(reason);
  }

  /** « Démarrer » ou « Cornelius » : une demande explicite lève l’arrêt manuel. */
  private clearManualStop(): void {
    this.preferences?.setManualStop(false);
    this.session.manualStop = false;
    this.reengagementRequired = false;
  }

  /** Réarme l’admission après un déblocage ou une préparation, sans annuler un arrêt manuel. */
  resumeAutomatic(): void {
    this.consumedTrigger = null;
    if (this.session.phase === 'closing') this.reopenAfterClose ??= 'automatic';
    else this.maybeOpen();
    this.publish();
  }

  /**
   * Écarte les observations tardives d’un worker remplacé. La liste est bornée : une
   * perception qui redémarre en boucle ne doit pas la faire grossir sans fin.
   */
  private retireProducer(producerBootId: string): void {
    this.retiredProducers.add(producerBootId);
    if (this.retiredProducers.size > 64)
      this.retiredProducers.delete(this.retiredProducers.values().next().value!);
  }

  observe(input: PerceptionObservation): boolean {
    const now = this.now();
    if (
      !validateObservation(input) ||
      input.observedAt > now + 100 ||
      now - input.observedAt >= limits.sensorMs ||
      this.retiredProducers.has(input.producerBootId)
    )
      return false;
    const previous = this.observation;
    if (previous?.producerBootId === input.producerBootId && input.sequence <= previous.sequence)
      return false;
    // Conversation dans une autre pièce : ce que voit la caméra du miroir ne la concerne pas.
    // La présence reprend avec les observations suivantes, une fois la conversation finie.
    if (this.satelliteSession()) return true;
    if (this.session.mode === 4) {
      this.observeVoiceMode(input, previous, now);
      return true;
    }
    this.rawObservation = structuredClone(input);
    for (const listener of this.perceptionListeners) listener();
    if (previous && previous.producerBootId !== input.producerBootId) {
      this.retireProducer(previous.producerBootId);
      this.resetPresence();
      this.close('Perception redémarrée.');
      this.changeProfile(null, 'household', false);
    }
    if (input.health !== 'ok') {
      this.cameraFaultSince ??= now;
      if (
        previous?.health === 'ok' &&
        previous.producerBootId === input.producerBootId &&
        now - this.cameraFaultSince < limits.cameraFaultMs
      ) {
        // Une lecture caméra ratée isolée ne retire ni la présence ni la conversation.
        this.observation = { ...previous, sequence: input.sequence };
        return true;
      }
      this.observation = structuredClone(input);
      this.resetPresence();
      this.close('Caméra indisponible.');
      this.changeProfile(null, 'household', false);
      this.publish();
      return true;
    }
    this.cameraFaultSince = null;
    // Une image sans détection ne doit pas éteindre l'orbe : on garde la dernière
    // observation complète pendant une courte grâce avant d'annoncer l'absence.
    if (input.presence) this.absenceSince = null;
    else if (previous?.presence || this.absenceSince !== null) this.absenceSince ??= now;
    else this.absenceSince = null;
    if (
      input.presence &&
      this.presentSince !== null &&
      now - this.presentSince >= this.timings.presenceMs
    )
      this.presenceStable = true;
    const held =
      this.presenceStable &&
      !input.presence &&
      previous !== null &&
      this.absenceSince !== null &&
      now - this.absenceSince < this.absenceDelay();
    this.observation = held
      ? {
          ...structuredClone(input),
          presence: true,
          engaged: previous!.engaged,
          people: previous!.people,
        }
      : structuredClone(input);
    if (this.observation.presence) this.presentSince ??= now;
    else {
      this.presentSince = null;
      this.presenceStable = false;
    }
    const stable = this.presentSince !== null && now - this.presentSince >= this.timings.presenceMs;
    // Le regard suit le signal réel ; le départ utilise son propre délai.
    if (input.presence && input.engaged && input.people.length > 0) {
      this.disengagedSince = null;
      // Après une fin sur silence, le regard qui n’a pas quitté le miroir ne compte pas.
      if (!this.gazeBreakRequired) {
        this.engagedSince ??= now;
        if (stable && now - this.engagedSince >= this.timings.engagementMs) {
          this.engagementId ??= randomUUID();
          this.engagementAt ??= now;
        }
      }
    } else {
      this.disengagedSince ??= now;
      // Une image isolée sans regard (clignement, flou) ne relance pas la confirmation.
      if (now - this.disengagedSince >= limits.gazeFlickerMs) {
        this.engagedSince = null;
        this.gazeBreakRequired = false;
      }
    }
    const people = this.observation.people;
    // Mode vie privée : une deuxième personne confirmée ferme la session immédiatement.
    this.crowdedFrames = this.privacyMode && people.length > 1 ? this.crowdedFrames + 1 : 0;
    if (
      this.crowdedFrames >= privacyConfirmFrames &&
      ['connecting', 'ready', 'closing'].includes(this.session.phase)
    ) {
      this.resetPresence();
      this.close('Mode vie privée : plusieurs personnes.');
    }
    if (this.absenceExpired(now)) this.departure();
    else if (this.selection !== 'explicit') {
      this.selectProfile(people, stable, now);
      this.confirmVoiceProfile(input.people);
    }
    if (
      input.people.length > 0 &&
      this.session.phase === 'idle' &&
      !this.session.manualStop &&
      this.browserHealthy() &&
      this.browserAudioReady
    )
      this.transport.prewarm?.();
    this.maybeOpen();
    this.publish();
    return true;
  }

  /**
   * Mode voix : la caméra, allumée seulement pendant la conversation, sert la vision, la mémoire
   * et la reconnaissance au mot d’appel. Elle n’ouvre ni ne ferme jamais la conversation.
   */
  private observeVoiceMode(
    input: PerceptionObservation,
    previous: PerceptionObservation | null,
    now: number,
  ): void {
    if (previous && previous.producerBootId !== input.producerBootId) {
      // Chaque conversation rallume la caméra : les images d’avant ne reviennent jamais.
      this.retireProducer(previous.producerBootId);
    }
    this.rawObservation = structuredClone(input);
    this.observation = structuredClone(input);
    for (const listener of this.perceptionListeners) listener();
    const running = ['connecting', 'ready'].includes(this.session.phase);
    const people = input.health === 'ok' ? input.people : [];
    // Mot d’appel en attente : un membre du foyer reconnu par la caméra ouvre la conversation.
    if (this.isWakeCheckPending() && this.isWakeListening() && !this.crowdedPrivacy()) {
      const member = people
        .map((person) => (person.profileId ? this.profiles.get(person.profileId) : undefined))
        .find((profile) => profile);
      if (member) {
        this.wakeCheckUntil = null;
        this.changeProfile(member, 'automatic', false);
        this.wakeDetected();
        return;
      }
    }
    // La caméra s’allume avec la conversation et met une à plusieurs secondes à démarrer :
    // le délai pour reconnaître la personne compte à partir de sa première image.
    if (
      running &&
      input.health === 'ok' &&
      this.voiceIdentityUntil !== null &&
      !this.voiceIdentityCameraSeen
    ) {
      this.voiceIdentityCameraSeen = true;
      this.voiceIdentityUntil = Math.min(this.voiceIdentityUntil, now + voiceIdentityWindowMs);
    }
    // Vie privée : une conversation rattachée à une personne se ferme devant plusieurs personnes.
    this.crowdedFrames =
      this.privacyMode && running && this.profile !== null && people.length > 1
        ? this.crowdedFrames + 1
        : 0;
    if (this.crowdedFrames >= privacyConfirmFrames) {
      this.crowdedFrames = 0;
      this.close('Mode vie privée : plusieurs personnes.');
    } else if (
      this.voiceRecognition &&
      running &&
      this.profile === null &&
      this.selection !== 'explicit' &&
      this.voiceIdentityUntil !== null &&
      now <= this.voiceIdentityUntil &&
      people.length === 1 &&
      people[0]!.profileId !== null
    ) {
      // Une seule personne, reconnue : ses sources, sa mémoire et ses agents rejoignent la session.
      const profile = this.profiles.get(people[0]!.profileId);
      if (profile) {
        this.voiceIdentityUntil = null;
        this.changeProfile(profile, 'automatic');
      }
    }
    // Caméra seulement au mot d’appel : hors conversation, ses dernières images (le temps qu’elle
    // s’éteigne) ne montrent personne, au lieu d’une « Personne inconnue » sans profil.
    if (this.cameraOnWake && this.session.phase === 'idle' && this.observation)
      this.observation = { ...this.observation, presence: false, people: [] };
    this.confirmVoiceProfile(people);
    this.publish();
  }

  private confirmVoiceProfile(people: PerceptionObservation['people']): void {
    if (
      this.identityProvisional &&
      this.profile !== null &&
      ['connecting', 'ready'].includes(this.session.phase) &&
      !this.crowdedPrivacy() &&
      people.some((person) => person.profileId === this.profile!.id)
    ) {
      this.identityProvisional = false;
      this.transport.identify?.(this.scope());
    }
  }

  /** Profil automatique : la personne reconnue, en tolérant un nouveau suivi du même visage. */
  private selectProfile(
    people: PerceptionObservation['people'],
    stable: boolean,
    now: number,
  ): void {
    const active = this.profile
      ? people.find((person) => person.profileId === this.profile!.id)
      : undefined;
    if (active) {
      // La première personne reconnue garde son profil, même si une deuxième apparaît.
      this.profileTrackId = active.trackId;
      this.profileSeenAt = now;
      return;
    }
    if (
      people.length === 0 ||
      // Le visage suivi a été perdu et un visage encore inconnu apparaît : la reconnaissance
      // a le délai de départ pour le confirmer avant que le profil soit retiré. Le même
      // suivi sans identité signifie au contraire une contradiction ou un maintien expiré.
      (this.profile !== null &&
        this.profileSeenAt !== null &&
        now - this.profileSeenAt < this.timings.absenceMs &&
        people.every(
          (person) => person.profileId === null && person.trackId !== this.profileTrackId,
        ))
    )
      return;
    if (people.length > 1) {
      this.changeProfile(null, 'household');
      return;
    }
    if (!stable) return;
    const person = people[0]!;
    const profile = person.profileId ? this.profiles.get(person.profileId) : null;
    this.changeProfile(profile, profile ? 'automatic' : 'household');
    if (profile) {
      this.profileTrackId = person.trackId;
      this.profileSeenAt = now;
    }
  }

  /** Départ confirmé : retire la présence et le profil, et ferme tous les modes caméra. */
  private departure(): void {
    if (this.rawObservation && !this.rawObservation.presence)
      this.observation = structuredClone(this.rawObservation);
    if (this.diagnostic === unknownPersonDiagnostic) this.diagnostic = null;
    this.resetPresence();
    this.close('Fin de présence.');
    this.changeProfile(null, 'household', false);
  }

  private resetPresence(): void {
    this.presentSince = null;
    this.presenceStable = false;
    this.measuredPresence = null;
    this.absenceSince = null;
    this.engagedSince = null;
    this.disengagedSince = null;
    this.engagementId = null;
    this.engagementAt = null;
    this.reengagementRequired = false;
    this.gazeBreakRequired = false;
    this.consumedTrigger = null;
    this.crowdedFrames = 0;
  }

  command(command: MirrorCommand): void {
    switch (command.type) {
      case 'start':
        if (['connecting', 'ready'].includes(this.session.phase)) break;
        this.clearManualStop();
        this.consumedTrigger = null;
        if (this.session.phase === 'closing') this.reopenAfterClose = 'manual';
        else this.maybeOpen('manual');
        break;
      case 'stop':
        this.session.manualStop = true;
        this.reopenAfterClose = null;
        this.close('Arrêt manuel.');
        this.preferences?.setManualStop(true);
        break;
      case 'select_profile': {
        if (this.satelliteSession()) break;
        const profile = command.profileId ? this.profiles.get(command.profileId) : null;
        if (command.profileId && !profile) throw new Error('Profil introuvable.');

        this.changeProfile(profile, 'explicit');
        this.maybeOpen();
        break;
      }
    }
    this.publish();
  }

  private changeProfile(
    profile: Profile | null,
    selection: MirrorState['selection'],
    restart = true,
  ): void {
    this.selection = selection;
    if (profile?.id !== this.voiceProfileId) {
      this.voiceProfileId = null;
      this.identityProvisional = false;
    }
    if (this.profile?.id === profile?.id) return;
    this.profileTrackId = null;
    this.profileSeenAt = null;
    const running = ['connecting', 'ready', 'closing'].includes(this.session.phase);
    // Le satellite, comme le miroir en modes 1 et 4, peut être identifié sans redémarrage.
    const softIdentify =
      (this.satelliteSession() || this.session.mode === 1 || this.session.mode === 4) &&
      ['connecting', 'ready'].includes(this.session.phase) &&
      this.profile === null &&
      profile !== null &&
      selection === 'automatic';
    this.profile = profile;
    this.cards = [];
    if (softIdentify) {
      this.transport.identify?.(this.scope());
      return;
    }
    this.session.profileEpoch++;
    this.session.contextVersion++;
    if (running && restart) {
      // Une autre personne : la réouverture suit les règles d’ouverture, comme une arrivée.
      this.reopenAfterClose = 'automatic';
      this.close('Changement de profil.');
    }
  }

  agentsChanged(profileId: string): void {
    this.profileContextChanged(profileId, 'Connexion à l’agent modifiée.');
  }

  homeAssistantChanged(): void {
    this.profileContextChanged(null, 'Autorisations Home Assistant modifiées.');
  }

  personalContextChanged(profileId: string): void {
    this.profileContextChanged(profileId, 'Contexte personnel modifié.');
  }

  personalityChanged(profileId: string | null): void {
    this.profileContextChanged(profileId, 'Personnalisation de Cornelius modifiée.');
  }

  memoryChanged(profileId: string): void {
    this.profileContextChanged(profileId, 'Mémoire personnelle modifiée.');
  }

  private profileContextChanged(profileId: string | null, reason: string): void {
    if (profileId !== null && profileId !== this.profile?.id) return;
    this.session.contextVersion++;
    this.restart(reason);
    this.publish();
  }

  profilesChanged(): void {
    if (this.profile) {
      const current = this.profiles.get(this.profile.id);
      if (!current) this.changeProfile(null, 'household');
      else if (current.name !== this.profile.name) {
        this.profile = current;
        this.session.contextVersion++;
        this.cards = [];
        this.restart('Profil modifié.');
      }
    }
    this.publish();
  }

  getPresenceTimings(): PresenceTimings {
    return { ...this.timings };
  }

  setPresenceTimings(settings: PresenceTimings): void {
    if (!isPresenceTimings(settings)) throw new Error('Délais de présence invalides.');
    this.preferences?.setPresenceTimings?.(settings);
    this.timings = { ...settings };
    this.tick();
  }
  setAmbientWithoutPresence(enabled: boolean): void {
    this.preferences?.setAmbientWithoutPresence?.(enabled);
    this.ambientWithoutPresence = enabled;
    this.publish();
  }
  setPrivacyMode(enabled: boolean): void {
    this.privacyMode = enabled;
    this.preferences?.setPrivacyMode?.(enabled);
    // La vie privée s'applique tout de suite : une deuxième personne ferme la session.
    if (enabled && !this.satelliteSession() && (this.observation?.people.length ?? 0) > 1)
      this.close('Mode vie privée : plusieurs personnes.');
    this.publish();
  }

  setSessionMode(mode: SessionMode): void {
    if (this.session.mode === mode) return;
    if (this.session.mode === 4 && mode !== 4) {
      // Les images d’une conversation vocale ne prolongent pas une présence en mode caméra.
      this.observation = null;
      this.rawObservation = null;
      this.voiceIdentityUntil = null;
    }
    this.session = { ...this.session, mode };
    this.preferences?.setSessionMode?.(mode);
    if (mode === 4) {
      if (!this.wakeWordEnabled) this.preferences?.setWakeWordEnabled?.(true);
      this.wakeWordEnabled = true;
      this.profile = null;
      this.selection = 'household';
      this.cards = [];
      this.session = {
        ...this.session,
        profileEpoch: this.session.profileEpoch + 1,
        contextVersion: this.session.contextVersion + 1,
      };
      this.observation = null;
      this.rawObservation = null;
      this.resetPresence();
    }
    this.reengagementRequired = false;
    this.consumedTrigger = null;
    if (['connecting', 'ready', 'closing'].includes(this.session.phase)) {
      this.reopenAfterClose = null;
      this.close('Mode de session modifié.');
    }
    this.publish();
  }

  setWakeWordEnabled(enabled: boolean): void {
    if (this.session.mode === 4 && !enabled) return;
    if (this.wakeWordEnabled === enabled) return;
    this.preferences?.setWakeWordEnabled?.(enabled);
    this.wakeWordEnabled = enabled;
    this.consumedTrigger = null;
    if (['connecting', 'ready', 'closing'].includes(this.session.phase)) {
      this.reopenAfterClose = null;
      this.close('Réglage du mot d’appel modifié.');
    } else this.maybeOpen();
    this.publish();
  }

  /** Module « Cartes » : s’applique aussitôt aux cartes affichées. */
  setCardSettings(settings: CardSettings): void {
    this.preferences?.setCardSettings?.(settings);
    this.cardSettings = { ...settings };
    this.cards = this.cards.slice(0, settings.maxCards);
    // Les cartes visibles prennent la nouvelle durée, comptée depuis leur apparition.
    for (const card of this.cards) card.expiresAt = card.createdAt + settings.lifetimeMs;
    this.publish();
  }

  setVoiceProvider(provider: VoiceProvider, settings?: LocaliveSettings): void {
    this.preferences?.setVoiceProvider?.(provider, settings);
    this.voiceProvider = provider;
    this.publish();
  }
  /** Voix de la prochaine conversation : celle en cours garde la sienne (fixée à l’ouverture). */
  setSpeechVoice(voice: LiveVoice): void {
    if (this.speechVoice === voice) return;
    this.preferences?.setSpeechVoice?.(voice);
    this.speechVoice = voice;
    this.publish();
  }
  getSpeechVoice(): LiveVoice {
    return this.speechVoice;
  }
  getDelegationModel(): string {
    return this.delegationModel;
  }

  setOrbScale(scale: number): void {
    if (this.orbScale === scale) return;
    this.preferences?.setOrbScale?.(scale);
    this.orbScale = scale;
    this.publish();
  }

  setScreensaver(settings: ScreensaverSettings): void {
    this.preferences?.setScreensaver?.(settings);
    this.screensaver = { ...settings };
    this.publish();
  }

  /** Images de l’écran de veille ajoutées ou retirées : le miroir relit la liste. */
  setScreensaverImages(count: number, revision: string): void {
    if (this.screensaverImages.count === count && this.screensaverImages.revision === revision)
      return;
    this.screensaverImages = { count, revision };
    this.publish();
  }

  setAdvancedAudioBuffer(enabled: boolean): void {
    if (this.advancedAudioBuffer === enabled) return;
    this.preferences?.setAdvancedAudioBuffer?.(enabled);
    this.advancedAudioBuffer = enabled;
    this.publish();
  }

  setAdmissionSound(settings: AdmissionSound): void {
    if (!isAdmissionSound(settings)) throw new Error('Son d’ouverture invalide.');
    this.preferences?.setAdmissionSound?.(settings);
    this.admissionSound = { ...settings };
    this.publish();
  }

  /** Module « Web » : l’outil natif de la délégation est retiré ou rendu à la session suivante. */
  setWebSearchEnabled(enabled: boolean): void {
    if (this.webSearch === enabled) return;
    this.preferences?.setWebSearchEnabled?.(enabled);
    this.webSearch = enabled;
    // Les outils d’une session Live sont fixés à sa création : la rouvrir avec la nouvelle liste.
    this.session.contextVersion++;
    this.restart('Recherche web modifiée.');
    this.publish();
  }

  setGreetingMode(mode: GreetingMode): void {
    if (!isGreetingMode(mode)) throw new Error('Accueil invalide.');
    if (this.greeting === mode) return;
    this.preferences?.setGreetingMode?.(mode);
    this.greeting = mode;
    this.publish();
  }

  setKnownPeopleOnly(enabled: boolean): void {
    if (this.knownPeopleOnly === enabled) return;
    this.preferences?.setKnownPeopleOnly?.(enabled);
    this.knownPeopleOnly = enabled;
    this.consumedTrigger = null;
    if (this.diagnostic === unknownPersonDiagnostic) this.diagnostic = null;
    if (
      enabled &&
      ['connecting', 'ready'].includes(this.session.phase) &&
      (this.satelliteSession() || this.session.mode === 4
        ? this.profile === null
        : !this.knownPersonPresent())
    ) {
      this.reopenAfterClose = null;
      this.close('Ouverture réservée aux personnes reconnues.');
    } else this.maybeOpen();
    this.publish();
  }

  setSilenceClose(settings: SilenceClose): void {
    if (!isSilenceClose(settings)) throw new Error('Fermeture après silence invalide.');
    this.preferences?.setSilenceClose?.(settings);
    this.silenceClose = { ...settings };
    // Une conversation déjà prête démarre sa minuterie dès l’activation.
    if (
      settings.enabled &&
      this.session.phase === 'ready' &&
      this.silenceSince === null &&
      !this.userSpeaking &&
      !this.assistantBusy &&
      this.assistantOutputUntil === null
    )
      this.silenceSince = this.now();
    this.publish();
  }

  setReplyClose(enabled: boolean): void {
    this.preferences?.setReplyClose?.(enabled);
    this.replyClose = enabled;
    this.publish();
  }

  /** Une conversation déjà ouverte garde ses outils : le réglage vaut pour la suivante. */
  setEndWord(enabled: boolean): void {
    this.preferences?.setEndWord?.(enabled);
    this.endWord = enabled;
    if (!enabled) this.endRequestedAt = null;
    this.publish();
  }

  setEndPhrases(phrases: readonly string[]): void {
    const cleaned = cleanEndPhrases(phrases);
    this.preferences?.setEndPhrases?.(cleaned);
    this.endPhrases = cleaned;
    this.publish();
  }

  /**
   * La personne a clos l’échange (« merci », « c’est tout ») : la conversation se ferme dès que
   * Cornelius a fini de répondre, même si quelqu’un parle encore dans la pièce.
   */
  requestEnd(scope: Scope): boolean {
    if (!this.endWord || !this.current(scope) || this.session.phase !== 'ready') return false;
    if (this.endRequestedAt === null) {
      this.endRequestedAt = this.now();
      this.endQuietSince = null;
    }
    return true;
  }

  /**
   * Une nouvelle demande suit le mot de fin (« merci… ah, et la météo ? ») : la fin demandée est
   * oubliée, la conversation se termine ensuite comme d’habitude (silence ou réponse).
   */
  cancelEnd(scope: Scope): boolean {
    if (this.endRequestedAt === null || !this.current(scope)) return false;
    this.endRequestedAt = null;
    this.endQuietSince = null;
    return true;
  }

  /** S’applique à la conversation suivante, comme la voix. */
  setWaitForReply(enabled: boolean): void {
    this.preferences?.setWaitForReply?.(enabled);
    this.waitForReply = enabled;
    this.publish();
  }

  /**
   * Applique l’ouverture choisie (déclencheur et public) en une fois. L’ordre évite une
   * ouverture intermédiaire : le public est fixé avant que le mot d’appel ne soit retiré.
   */
  setOpening(opening: Opening): void {
    const target = settingsForOpening(opening);
    const sequence = this.sequence;
    const cameraChanged = this.cameraOnWake !== (target.cameraOnWake === true);
    if (cameraChanged) {
      this.cameraOnWake = target.cameraOnWake === true;
      this.preferences?.setCameraOnWake?.(this.cameraOnWake);
    }
    this.setSessionMode(target.mode);
    this.setKnownPeopleOnly(target.knownPeopleOnly);
    this.setVoiceRecognition(target.voiceRecognition);
    this.setWakeWordEnabled(target.wakeWord);
    // En mode vocal, la caméra peut changer seule, sans publication par les autres réglages.
    if (cameraChanged && this.sequence === sequence) this.publish();
  }

  opening(): Opening {
    return openingFromSettings({
      mode: this.session.mode,
      knownPeopleOnly: this.knownPeopleOnly,
      wakeWord: this.wakeWordEnabled,
      voiceRecognition: this.voiceRecognition,
      cameraOnWake: this.cameraOnWake,
    });
  }

  setVoiceRecognition(enabled: boolean): void {
    if (this.voiceRecognition === enabled) return;
    this.preferences?.setVoiceRecognition?.(enabled);
    this.voiceRecognition = enabled;
    this.publish();
  }

  /** Une personne reconnue est devant le miroir et un profil est actif. */
  private knownPersonPresent(): boolean {
    return (
      this.profile !== null &&
      !!this.observation?.people.some((person) => person.profileId !== null)
    );
  }

  setDelegationMode(mode: DelegationMode): void {
    if (!isDelegationMode(mode)) throw new Error('Mode de délégation invalide.');
    if (this.delegationMode === mode) return;
    this.preferences?.setDelegationMode?.(mode);
    this.delegationMode = mode;
    // Live cannot change the delegated model in place. Retire old tool results too.
    this.session.contextVersion++;
    if (['connecting', 'ready', 'closing'].includes(this.session.phase)) {
      this.reopenAfterClose = null;
      this.close('Mode de délégation modifié.');
    }
    this.publish();
  }

  /** Modèle de délégation imposé (vide : celui du mode) ; termine la conversation en cours. */
  setDelegationModel(model: string): void {
    if (!isDelegationModel(model)) throw new Error('Modèle de délégation invalide.');
    if (this.delegationModel === model) return;
    this.preferences?.setDelegationModel?.(model);
    this.delegationModel = model;
    this.session.contextVersion++;
    if (['connecting', 'ready', 'closing'].includes(this.session.phase)) {
      this.reopenAfterClose = null;
      this.close('Modèle de délégation modifié.');
    }
    this.publish();
  }

  setWakeWordAvailability(ready: boolean, detail: string | null): void {
    if (this.wakeWordReady === ready && this.wakeWordDetail === detail) return;
    this.wakeWordReady = ready;
    this.wakeWordDetail = detail;
    this.publish();
  }

  /**
   * Reconnaissance du locuteur : la voix qui a dit « Cornelius » choisit le profil
   * avant l’ouverture. Un choix explicite et un visage reconnu devant le miroir l’emportent.
   * La voix seule ne suffit jamais à alimenter la mémoire du miroir.
   */
  private applyVoiceSpeaker(speaker: { profileId: string | null } | undefined): void {
    if (!speaker?.profileId || this.selection === 'explicit') return;
    if (['connecting', 'ready', 'closing'].includes(this.session.phase)) return;
    if (this.session.mode !== 4 && this.observation?.people.some((person) => person.profileId))
      return;
    const profile = this.profiles.get(speaker.profileId);
    if (profile) this.selectVoiceProfile(profile);
  }

  private selectVoiceProfile(profile: Profile): void {
    // changeProfile peut transmettre le contexte au fournisseur immédiatement. Le choix de
    // confidentialité doit déjà s’appliquer quand le transport consulte dataProfile().
    this.voiceProfileId = profile.id;
    this.identityProvisional = this.cameraConfirms;
    this.changeProfile(profile, 'automatic', false);
  }

  /**
   * Confirmation sur les premières secondes de la demande : une conversation encore anonyme
   * reçoit le profil reconnu, sans redémarrer, dans les modes qui le permettent (1 et 4).
   */
  voiceIdentified(interactionId: string, profileId: string | null): void {
    if (!profileId || interactionId !== this.session.interactionId) return;
    if (this.satelliteSession() || !['connecting', 'ready'].includes(this.session.phase)) return;
    if (this.profile !== null || this.selection === 'explicit' || this.crowdedPrivacy()) return;
    if (this.session.mode !== 1 && this.session.mode !== 4) return;
    const profile = this.profiles.get(profileId);
    if (!profile) return;
    this.selectVoiceProfile(profile);
    this.publish();
  }

  wakeDetected(onAccepted?: () => void, speaker?: { profileId: string | null }): boolean {
    if (!this.wakeWordEnabled || !this.wakeWordReady) return false;
    this.applyVoiceSpeaker(speaker);
    // Caméra seulement au mot d’appel, réservé aux membres : sans voix reconnue (aucune voix
    // mémorisée, voix trop basse, reconnaissance absente), la caméra s’allume et un visage
    // reconnu peut encore ouvrir la conversation (voir observeVoiceMode et tick).
    if (
      this.session.mode === 4 &&
      this.knownPeopleOnly &&
      this.profile === null &&
      !['connecting', 'ready', 'closing'].includes(this.session.phase)
    ) {
      this.wakeCheckUntil = this.now() + wakeCheckMs;
      this.publish();
      return false;
    }
    this.wakeCheckUntil = null;
    // Dire « Cornelius » est une demande explicite, comme « Démarrer » : elle lève l’arrêt
    // manuel. Sans cela, un arrêt depuis l’administration rendait le mot d’appel muet pour de
    // bon, y compris après redémarrage, sans aucun signe sur le miroir.
    if (this.session.manualStop && !['connecting', 'ready'].includes(this.session.phase))
      this.clearManualStop();
    const before = this.session.interactionId;
    const previousWakeAt = this.startupWakeAt;
    this.startupWakeAt = this.now();
    this.maybeOpen('wake');
    const accepted = this.session.phase === 'connecting' && this.session.interactionId !== before;
    if (accepted) {
      try {
        onAccepted?.();
      } catch {
        // A lost browser notification must not block the accepted session.
      }
    } else {
      this.startupWakeAt = previousWakeAt;
      this.clearUnadmittedSpeaker();
    }
    this.publish();
    return accepted;
  }

  /** Une identité proposée pour un mot d’appel refusé ne vaut pas pour le suivant. */
  private clearUnadmittedSpeaker(): void {
    if (
      this.session.interactionId === null &&
      this.selection === 'automatic' &&
      (this.session.mode === 4 || this.voiceProfileId !== null)
    )
      this.changeProfile(null, 'household', false);
  }

  /**
   * « Cornelius » entendu par un satellite : la conversation s’ouvre dans sa pièce, sans
   * navigateur, au nom du profil rattaché au satellite, ou anonyme. Faux si une
   * conversation est déjà en cours, ou si l’ouverture est réservée aux membres du foyer et que
   * le satellite n’est rattaché à personne. La caméra n’intervient qu’après l’ouverture.
   */
  satelliteWake(satellite: {
    id: string;
    name: string;
    profileId?: string | null;
    /** Fin de parole propre au satellite ; null ou absent : celle du foyer. */
    silenceCloseMs?: number | null;
  }): boolean {
    if (!this.isWakeListening()) return false;
    const profile = satellite.profileId ? this.profiles.get(satellite.profileId) : null;
    if ((this.session.mode === 2 || this.knownPeopleOnly) && !profile) {
      this.diagnostic = satelliteMembersDiagnostic;
      this.publish();
      return false;
    }
    if (this.session.manualStop) this.clearManualStop();
    const unavailable = this.transport.unavailableReason?.();
    if (unavailable) {
      this.session.phase = 'blocked';
      this.session.reason = unavailable;
      this.publish();
      return false;
    }
    if (this.diagnostic === satelliteMembersDiagnostic) this.diagnostic = null;
    this.startupWakeAt = this.now();
    this.changeProfile(profile, profile ? 'explicit' : 'household', false);
    this.satelliteSilenceMs = satellite.silenceCloseMs ?? null;
    this.admit('satellite', 'satellite:' + satellite.id, {
      id: satellite.id,
      name: satellite.name,
    });
    this.publish();
    return this.session.phase === 'connecting';
  }

  /** Images du satellite uniquement. Vrai quand la recherche doit s’arrêter pour cet échange. */
  satelliteFaces(
    id: string,
    interactionId: string,
    people: PerceptionObservation['people'],
  ): boolean {
    if (
      this.session.satellite?.id !== id ||
      this.session.interactionId !== interactionId ||
      !['connecting', 'ready'].includes(this.session.phase) ||
      this.profile ||
      this.selection !== 'household'
    )
      return true;
    if (people.length !== 1) return this.privacyMode && people.length > 1;
    const profileId = people[0]!.profileId;
    const profile = profileId && this.profiles.get(profileId);
    if (!profile) return false;
    this.changeProfile(profile, 'automatic');
    this.publish();
    return true;
  }

  /** Ne révoque pas un profil choisi dans les réglages de la pièce. */
  satelliteFaceForgotten(profileId: string): void {
    if (
      !this.satelliteSession() ||
      this.selection !== 'automatic' ||
      this.profile?.id !== profileId
    )
      return;
    this.changeProfile(null, 'household', false);
    this.close('Visage reconnu sur le satellite oublié.');
    this.publish();
  }

  /** Le satellite de la conversation s’est déconnecté : elle s’arrête avec lui. */
  satelliteGone(id: string): void {
    if (this.session.satellite?.id !== id) return;
    this.close('Satellite déconnecté.');
    this.publish();
  }

  private satelliteSession(): boolean {
    return (
      !!this.session.satellite && ['connecting', 'ready', 'closing'].includes(this.session.phase)
    );
  }

  /** Clé du cycle d'ouverture propre au mode, pour ne pas rouvrir en boucle devant la même personne. */
  private triggerKey(source: OpenSource = 'automatic'): string | null {
    // Sans caméra en veille, seule une demande explicite (mot d’appel, bouton, reprise) ouvre.
    if (this.session.mode === 4)
      return source === 'automatic' ? null : source === 'wake' ? 'wakeword' : source;
    if (!this.sensorHealthy() || !this.observation?.presence) return null;
    if (this.observation.people.length === 0) return null;
    if (this.reengagementRequired && this.engagementId === null) return null;
    // Option « personnes reconnues » : un inconnu ne déclenche rien (le mode 2 l’exige déjà).
    if (this.knownPeopleOnly && !this.knownPersonPresent()) return null;
    if (this.session.mode === 1)
      return this.presentSince === null || this.now() - this.presentSince < this.timings.presenceMs
        ? null
        : `presence:${this.presentSince}`;
    if (this.session.mode === 2)
      return this.profile === null ||
        this.presentSince === null ||
        this.now() - this.presentSince < this.timings.presenceMs
        ? null
        : `identified:${this.profile.id}:${this.presentSince}`;
    return this.engagementId === null ? null : `engaged:${this.engagementId}`;
  }

  /** Plusieurs personnes devant la caméra alors que le mode vie privée l’interdit. */
  private crowdedPrivacy(): boolean {
    if (!this.privacyMode || this.satelliteSession()) return false;
    // Au mot d’appel, l’image peut être masquée à l’écran en veille. Une image de groupe
    // récente bloque l’accès dès la première détection, sans attendre la fermeture de session.
    if (this.session.mode === 4)
      return this.sensorHealthy() && (this.rawObservation?.people.length ?? 0) > 1;
    return (this.observation?.people.length ?? 0) > 1;
  }

  /**
   * Efface un diagnostic d’admission dont la cause a disparu (miroir rouvert, voix activée,
   * personne seule). Sans cela il restait publié jusqu’à la prochaine conversation, et un
   * déclencheur externe le renvoyait comme raison d’un refus qui n’en dépendait plus.
   */
  private settleDiagnostic(): void {
    if (
      (this.diagnostic === privacyDiagnostic && !this.crowdedPrivacy()) ||
      (this.diagnostic === mirrorClosedDiagnostic && this.browserHealthy()) ||
      (this.diagnostic === voiceInactiveDiagnostic &&
        (!this.browserHealthy() || this.browserAudioReady))
    )
      this.diagnostic = null;
  }

  private maybeOpen(source: OpenSource = 'automatic'): void {
    this.settleDiagnostic();
    if (['connecting', 'ready', 'closing'].includes(this.session.phase) || this.session.manualStop)
      return;
    // Le mot d’appel est exigé (toujours vrai sans caméra en veille) : la présence seule n’ouvre pas.
    if (this.wakeWordEnabled && source === 'automatic') return;
    if (this.crowdedPrivacy()) {
      this.diagnostic = privacyDiagnostic;
      return;
    }
    // Le bouton Démarrer et le déclencheur externe suivent le même public que le mot.
    // Le mot d’appel, lui, peut déjà avoir sélectionné un membre par la voix ou le visage.
    if (this.session.mode === 4 && this.knownPeopleOnly && !this.profile) {
      this.diagnostic = unknownPersonDiagnostic;
      return;
    }
    const trigger = this.triggerKey(source);
    if (
      this.knownPeopleOnly &&
      this.session.mode !== 4 &&
      this.sensorHealthy() &&
      (this.observation?.people.length ?? 0) > 0
    ) {
      if (!this.knownPersonPresent()) this.diagnostic = unknownPersonDiagnostic;
      else if (this.diagnostic === unknownPersonDiagnostic) this.diagnostic = null;
    }
    if (trigger === null || (source === 'automatic' && this.consumedTrigger === trigger)) return;
    if (!this.browserHealthy()) {
      this.diagnostic = mirrorClosedDiagnostic;
      return;
    }
    if (!this.browserAudioReady) {
      this.diagnostic = voiceInactiveDiagnostic;
      return;
    }
    const unavailable = this.transport.unavailableReason?.();
    if (unavailable) {
      this.session.phase = 'blocked';
      this.session.reason = unavailable;
      return;
    }
    this.admit(source, trigger);
  }

  /** Ouvre la conversation : nouvelle interaction, transport ouvert (miroir ou satellite). */
  private admit(
    source: OpenSource,
    trigger: string,
    satellite: { id: string; name: string } | null = null,
  ): void {
    const id = randomUUID();
    if (source !== 'wake' && source !== 'satellite') this.startupWakeAt = null;
    // Only the first admission in this presence cycle measures detection latency.
    // A manual restart or profile change must not reuse an old detection timestamp.
    // Un satellite ne dépend pas de la présence devant le miroir : son cycle reste intact.
    this.startupPresenceAt =
      !satellite && this.measuredPresence !== this.presentSince ? this.presentSince : null;
    this.startupEngagementAt = this.startupPresenceAt !== null ? this.engagementAt : null;
    if (!satellite) {
      this.measuredPresence = this.presentSince;
      this.consumedTrigger = trigger;
      this.reengagementRequired = false;
    }
    if (this.startupPresenceAt !== null)
      this.measure?.('detection_admission', {
        durationMs: this.now() - this.startupPresenceAt,
        interactionId: id,
        mode: this.session.mode,
      });
    this.diagnostic = null;
    this.handledCalls.clear();
    this.webSearchActive = false;
    this.measure?.('ouverture', {
      interactionId: id,
      mode: this.session.mode,
      source,
      trigger,
      peopleCount: this.observation?.people.length ?? 0,
      recognized: this.observation?.people.filter((person) => person.profileId).length ?? 0,
      selection: this.selection,
      profileId: this.profile?.id ?? null,
      ...(satellite ? { satellite: satellite.name } : {}),
    });
    this.session = {
      ...this.session,
      phase: 'connecting',
      reason: null,
      failure: null,
      interactionId: id,
      startedAt: this.now(),
      readyAt: null,
      microphoneEnabled: false,
      contextVersion: this.session.contextVersion + 1,
      satellite,
    };
    this.started = false;
    this.controlReady = false;
    this.assistantActiveUntil = 0;
    this.resetSilence();
    // Mode voix : la caméra s’allume avec la conversation et peut reconnaître la personne.
    this.voiceIdentityUntil =
      this.session.mode === 4 && this.voiceRecognition && !satellite
        ? this.session.startedAt! + voiceIdentityMaxMs
        : null;
    this.voiceIdentityCameraSeen = false;
    try {
      this.transport.open(this.scope());
    } catch {
      this.fail('Connexion indisponible.');
    }
  }

  sessionStarted(scope: Scope): void {
    if (!this.current(scope) || this.session.phase !== 'connecting') return;
    this.started = true;
    this.markReady();
  }

  controlAttached(scope: Scope): void {
    if (!this.current(scope) || this.session.phase !== 'connecting') return;
    this.controlReady = true;
    this.markReady();
  }

  private markReady(): void {
    // A callback may arrive after a deadline but before the scheduled watchdog.
    this.tick();
    if (this.session.phase !== 'connecting') return;
    if (this.started && this.controlReady) {
      this.session.phase = 'ready';
      this.session.readyAt = this.now();
      this.session.microphoneEnabled = true;
      if (this.silenceTracking()) this.silenceSince = this.session.readyAt;
      const details = { interactionId: this.session.interactionId, mode: this.session.mode };
      this.measure?.('admission_pret', {
        ...details,
        durationMs: this.session.readyAt - this.session.startedAt!,
      });
      if (this.startupWakeAt !== null)
        this.measure?.('wake_pret', {
          ...details,
          durationMs: this.session.readyAt - this.startupWakeAt,
        });
      this.startupWakeAt = null;
      if (this.startupPresenceAt !== null)
        this.measure?.('detection_pret', {
          ...details,
          durationMs: this.session.readyAt - this.startupPresenceAt,
        });
      if (this.startupEngagementAt !== null)
        this.measure?.('engagement_pret', {
          ...details,
          durationMs: this.session.readyAt - this.startupEngagementAt,
        });
    }
    this.publish();
  }

  private resetSilence(): void {
    this.silenceSince = null;
    this.userTurnHeard = false;
    this.replyHeard = false;
    this.endRequestedAt = null;
    this.endQuietSince = null;
    this.userSpeaking = false;
    this.assistantBusy = false;
    this.assistantOutputUntil = null;
  }

  close(reason: string): void {
    this.voiceMicrophone = undefined;
    this.resetSilence();
    if (this.voice.phase !== 'idle')
      this.voice = { phase: 'idle', startedAt: this.now(), endsAt: null };
    this.cards = [];
    this.webSearchActive = false;
    this.session.microphoneEnabled = false;
    if (!['connecting', 'ready'].includes(this.session.phase)) return;
    this.session.phase = 'closing';
    this.session.reason = reason;
    this.closingAt = this.now();
    try {
      this.transport.close(this.session.interactionId!);
    } catch {
      /* The close watchdog releases the local session if acknowledgement is lost. */
    }
  }

  /**
   * Panne, et non fin voulue : sa raison reste affichée, sur le miroir et dans l’administration.
   * Sans cela, une clé refusée ou un crédit épuisé éteignait l’orbe sans un mot.
   */
  fail(reason: string, provider = true): void {
    const { phase, readyAt, satellite } = this.session;
    if (phase === 'connecting' || phase === 'ready')
      this.session.failure = {
        reason,
        at: this.now(),
        opened: readyAt !== null,
        provider,
        satellite: satellite?.name ?? null,
      };
    this.close(reason);
  }

  sessionClosed(interactionId: string): void {
    if (interactionId !== this.session.interactionId) return;
    this.measureClosure();
    this.release();
    this.publish();
  }

  /** Conversation fermée, acquittée ou libérée par le chien de garde : mesurée une fois. */
  private measureClosure(): void {
    const { interactionId, startedAt, readyAt } = this.session;
    if (!interactionId) return;
    try {
      this.measure?.('cloture', {
        seconds: Math.ceil((this.now() - (startedAt ?? this.now())) / 1000),
        reason: this.session.reason,
        interactionId,
        // Une création refusée par le fournisseur n’a jamais été prête : rien à compter.
        ready: readyAt !== null && readyAt !== undefined,
      });
    } catch {
      // Une mesure qui échoue (base pleine ou verrouillée) n’empêche jamais la libération.
    }
  }

  /** Retour au repos après la clôture confirmée ou abandonnée ; relance si elle était demandée. */
  private release(reason?: string): void {
    const released = this.session.satellite;
    this.voiceSignals = undefined;
    this.voiceMicrophone = undefined;
    this.voice = { phase: 'idle', startedAt: this.now(), endsAt: null };
    this.resetSilence();
    this.session = {
      ...this.session,
      phase: 'idle',
      ...(reason ? { reason } : {}),
      interactionId: null,
      startedAt: null,
      readyAt: null,
      microphoneEnabled: false,
      satellite: null,
    };
    this.cards = [];
    // Un résultat refusé concernait cette conversation : il ne dit plus rien une fois finie.
    if (this.diagnostic?.startsWith(refusedResultPrefix)) this.diagnostic = null;
    this.webSearchActive = false;
    this.closingAt = null;
    this.voiceIdentityUntil = null;
    // Une conversation de satellite ne se rouvre pas d’elle-même : « Cornelius » suffit.
    const reopen = released ? null : this.reopenAfterClose;
    this.reopenAfterClose = null;
    // Une reprise conserve l’identité et ses restrictions. À la fin de la conversation, une
    // identité vocale provisoire ne doit jamais se transformer en profil confirmé.
    // Le profil d’un satellite rattaché ne vaut que pour sa conversation.
    if (
      released ||
      (reopen !== 'resume' &&
        (this.identityProvisional || (this.session.mode === 4 && this.selection === 'automatic')))
    )
      this.changeProfile(null, 'household', false);
    if (reopen !== 'resume') this.voiceProfileId = null;
    if (reopen) {
      this.consumedTrigger = null;
      this.maybeOpen(reopen);
      if (reopen === 'resume') this.clearUnadmittedSpeaker();
    }
  }

  /** Image en cours de création, signalée par un encart sur le miroir (pas une carte). */
  setImageActivity(activity: ImageGenerationActivity | null): void {
    this.imageActivity = activity ? { ...activity } : null;
    this.publish();
  }

  setWebSearchActive(scope: Scope, active: boolean): boolean {
    if (!this.current(scope) || this.webSearchActive === active) return false;
    this.webSearchActive = active;
    this.publish();
    return true;
  }

  showCard(
    scope: Scope,
    callId: string,
    content: unknown,
    validUntil: number,
    replace = false,
    mediaPlayerId?: string,
  ): boolean {
    if (!validators.lunaCard(content)) {
      this.diagnostic = refusedResultPrefix + 'périmé, déjà traité ou hors du profil actif.';
      this.publish();
      return false;
    }
    // Seul le serveur peut associer un lecteur à une carte déjà validée.
    return this.pushCard(
      scope,
      callId,
      mediaPlayerId ? { ...content, mediaPlayerId } : content,
      validUntil,
      replace,
    );
  }

  showImageCard(scope: Scope, callId: string, content: unknown, validUntil: number): boolean {
    if (!validators.imageCard(content)) {
      this.diagnostic = refusedResultPrefix + 'image générée invalide.';
      this.publish();
      return false;
    }
    return this.pushCard(scope, callId, content, validUntil, false, []);
  }

  /** Une illustration est liée à la carte principale qui l’a déclenchée. */
  showIllustrationCard(
    scope: Scope,
    callId: string,
    sourceCardId: string,
    content: unknown,
    validUntil: number,
  ): boolean {
    if (!validators.imageCard(content)) return false;
    return this.pushCard(scope, callId, content, validUntil, false, [], undefined, sourceCardId);
  }

  holdCardForIllustration(scope: Scope, cardId: string, until: number): number | null {
    if (!this.current(scope) || this.session.phase !== 'ready' || !Number.isFinite(until))
      return null;
    const card = this.cards[0];
    if (!card || card.id !== cardId || card.expiresAt <= this.now()) return null;
    const originalExpiry = card.expiresAt;
    card.expiresAt = Math.max(card.expiresAt, until);
    this.publish();
    return originalExpiry;
  }

  releaseCardIllustration(scope: Scope, cardId: string, originalExpiry: number, shown: boolean) {
    if (!this.current(scope)) return;
    const card = this.cards.find((entry) => entry.id === cardId);
    if (!card) return;
    card.expiresAt = shown
      ? Math.max(originalExpiry, this.now() + this.cardSettings.lifetimeMs)
      : originalExpiry;
    this.publish();
  }

  /** Retire une carte de la conversation en cours (doublon d’une carte de module). */
  removeCard(scope: Scope, cardId: string): boolean {
    if (!this.current(scope)) return false;
    const remaining = this.cards.filter((card) => card.id !== cardId);
    if (remaining.length === this.cards.length) return false;
    this.cards = remaining;
    this.publish();
    return true;
  }

  /** Citations OpenAI, rattachées uniquement à la carte de cette délégation. */
  setCardWebSources(scope: Scope, cardId: string, sources: DisplayCard['sources']): void {
    if (!this.current(scope) || this.session.phase !== 'ready') return;
    const card = this.cards.find((entry) => entry.id === cardId && entry.expiresAt > this.now());
    if (!card || !this.current(card)) return;
    card.sources = [...card.sources.filter((source) => !source.url), ...sources];
    this.publish();
  }

  /** Carte spécialisée remplie depuis un snapshot : la nouvelle carte remplace la même source. */
  showModuleCard(
    scope: Scope,
    callId: string,
    content: unknown,
    validUntil: number,
    sourceTitles: Record<string, string> = {},
  ): boolean {
    if (!validators.moduleCard(content)) {
      this.diagnostic = refusedResultPrefix + 'carte de module invalide.';
      this.publish();
      return false;
    }
    const key = `${content.addonId}::${content.instanceRef ?? ''}`;
    return this.pushCard(
      scope,
      callId,
      content,
      validUntil,
      false,
      content.sources.map((id) => ({ id, title: sourceTitles[id] ?? id })),
      (card) =>
        card.content.cardType === 'module' &&
        `${card.content.addonId}::${card.content.instanceRef ?? ''}` === key,
    );
  }

  private pushCard(
    scope: Scope,
    callId: string,
    content: unknown,
    validUntil: number,
    replace: boolean,
    sources?: { id: string; title: string }[],
    supersedes?: (card: DisplayCard) => boolean,
    afterCardId?: string,
  ): boolean {
    const contentSources =
      content !== null &&
      typeof content === 'object' &&
      'sources' in content &&
      Array.isArray((content as { sources?: unknown }).sources)
        ? ((content as { sources: string[] }).sources ?? [])
        : [];
    if (
      !this.current(scope) ||
      // Voix seule : la conversation d’un satellite n’affiche rien sur le miroir.
      this.session.satellite ||
      this.session.phase !== 'ready' ||
      this.handledCalls.has(callId) ||
      !Number.isFinite(validUntil) ||
      validUntil <= this.now() ||
      (afterCardId !== undefined &&
        (this.cards[0]?.id !== afterCardId || this.cards[0].expiresAt <= this.now()))
    ) {
      this.diagnostic = refusedResultPrefix + 'périmé, déjà traité ou hors du profil actif.';
      this.publish();
      return false;
    }
    this.handledCalls.add(callId);
    if (this.handledCalls.size > 256) {
      this.close('Limite d’outils atteinte.');
      this.publish();
      return false;
    }
    const remaining = supersedes ? this.cards.filter((card) => !supersedes(card)) : this.cards;
    const card: DisplayCard = {
      id: randomUUID(),
      ...scope,
      profileId: this.profile?.id ?? null,
      createdAt: this.now(),
      expiresAt: Math.min(validUntil, this.now() + this.cardSettings.lifetimeMs),
      content: structuredClone(content) as DisplayCard['content'],
      sources: sources ?? contentSources.map((id) => ({ id, title: id })),
      ...(content !== null &&
      typeof content === 'object' &&
      'stale' in content &&
      typeof (content as { stale: unknown }).stale === 'boolean'
        ? { stale: (content as { stale: boolean }).stale }
        : {}),
    };
    this.cards = afterCardId
      ? [remaining[0]!, card, ...remaining.slice(1)].slice(0, this.cardSettings.maxCards)
      : [card, ...(replace ? [] : remaining)].slice(0, this.cardSettings.maxCards);
    this.diagnostic = null;
    this.publish();
    return true;
  }

  /** Suivi de la parole : pour la fin sur silence ou la fermeture après la première réponse. */
  silenceTracking(): boolean {
    return this.silenceClosing() || this.replyClose || this.endWord;
  }

  /** Fin sur silence : toujours en mode voix, sur option dans les modes caméra. */
  private silenceClosing(): boolean {
    return (
      this.session.mode === 4 ||
      this.silenceClose.enabled ||
      this.satelliteSession() ||
      this.transport.meteredByDuration?.() === true
    );
  }

  private silenceDelay(): number {
    if (this.satelliteSession() && this.satelliteSilenceMs !== null) return this.satelliteSilenceMs;
    return this.silenceClose.delayMs;
  }

  /** Parole locale détectée (VAD) : le silence ne compte qu’après la fin de la phrase. */
  setUserSpeech(scope: Scope, speaking: boolean): boolean {
    if (!this.current(scope) || this.session.phase !== 'ready' || !this.silenceTracking())
      return false;
    if (this.userSpeaking === speaking) return true;
    this.userSpeaking = speaking;
    if (speaking) {
      this.silenceSince = null;
      this.userTurnHeard = true;
    } else if (!this.assistantBusy && this.assistantOutputUntil === null)
      this.silenceSince = this.now();
    return true;
  }

  setAssistantBusy(scope: Scope, busy: boolean): boolean {
    if (!this.current(scope) || this.session.phase !== 'ready' || !this.silenceTracking())
      return false;
    if (busy && this.userTurnHeard) this.replyHeard = true;
    if (busy) this.assistantBusyAt = this.now();
    if (this.assistantBusy === busy) return true;
    this.assistantBusy = busy;
    if (!busy && !this.userSpeaking && this.assistantOutputUntil === null)
      this.silenceSince = this.now();
    return true;
  }

  /**
   * The Live sideband streams silence too, so only audible output extends this hold. `playedUntil` :
   * fin de lecture estimée quand l’audio arrive plus vite qu’il n’est joué (satellite), pour ne
   * fermer qu’après la fin réelle de la réponse.
   */
  noteAssistantOutput(scope: Scope, playedUntil?: number): boolean {
    if (!this.current(scope) || this.session.phase !== 'ready' || !this.silenceTracking())
      return false;
    const now = this.now();
    this.assistantOutputUntil = Math.max(
      this.assistantOutputUntil ?? 0,
      Math.max(now, Number.isFinite(playedUntil) ? playedUntil! : now) + voiceOutputGraceMs,
    );
    this.silenceSince = null;
    if (this.userTurnHeard) this.replyHeard = true;
    return true;
  }

  /** Transcription de la personne : preuve de parole même si le VAD local est muet. */
  noteUserTranscript(scope: Scope): boolean {
    if (!this.current(scope) || this.session.phase !== 'ready' || !this.silenceTracking())
      return false;
    this.userTurnHeard = true;
    if (!this.userSpeaking && !this.assistantBusy && this.assistantOutputUntil === null)
      this.silenceSince = this.now();
    return true;
  }

  /** Un retour à l'écoute ou une phrase d'attente ne constitue pas un nouveau tour. */
  noteVoiceSignal(scope: Scope, event: 'turn' | 'interruption', silenceMs?: unknown): void {
    if (!this.current(scope) || this.session.phase !== 'ready') return;
    const previous = this.voiceSignals ?? { turn: 0, silenceMs: 0, interruptions: 0 };
    this.voiceSignals =
      event === 'turn'
        ? {
            ...previous,
            turn: previous.turn + 1,
            silenceMs:
              typeof silenceMs === 'number' &&
              Number.isFinite(silenceMs) &&
              silenceMs >= 0 &&
              silenceMs <= 10_000
                ? Math.round(silenceMs)
                : 0,
          }
        : { ...previous, interruptions: previous.interruptions + 1 };
    this.publish();
  }

  setVoiceMicrophone(scope: Scope, state: unknown): void {
    if (!this.current(scope) || !['connecting', 'ready'].includes(this.session.phase)) return;
    if (state !== 'held' && state !== 'open' && state !== 'muted') return;
    if (this.voiceMicrophone === state) return;
    this.voiceMicrophone = state;
    this.publish();
  }

  setVoiceActivity(scope: Scope, phase: VoiceActivity['phase'], durationMs = 0): boolean {
    // Revalidate admission before an asynchronous turn can animate the mirror.
    this.tick();
    if (!this.current(scope) || this.session.phase !== 'ready') return false;
    if (
      phase !== 'idle' &&
      (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > 15_000)
    )
      return false;
    const now = this.now();
    this.voice = { phase, startedAt: now, endsAt: phase === 'idle' ? null : now + durationMs };
    // Seule la réponse de Cornelius retient la fin d’engagement : la personne qui parle en
    // détournant les yeux ou de loin, souvent à quelqu’un d’autre, ne garde pas la conversation.
    if (phase === 'thinking' || phase === 'speaking')
      this.assistantActiveUntil = Math.max(this.assistantActiveUntil, now + durationMs);
    this.publish();
    return true;
  }

  private quietFor(now: number, delayMs: number): boolean {
    return (
      this.session.phase === 'ready' &&
      !this.userSpeaking &&
      !this.assistantBusy &&
      this.assistantOutputUntil === null &&
      this.silenceSince !== null &&
      now - this.silenceSince >= delayMs
    );
  }

  private silenceExpired(now: number): boolean {
    return this.silenceClosing() && this.quietFor(now, this.silenceDelay());
  }

  /** La personne a parlé, Cornelius a répondu, et plus rien ne se dit depuis. */
  private replyFinished(now: number): boolean {
    return this.replyClose && this.replyHeard && this.quietFor(now, replyCloseGraceMs);
  }

  /**
   * Mot de fin demandé : Cornelius ne parle plus depuis un court délai, ou le délai maximal est
   * dépassé. La parole entendue dans la pièce ne compte pas : on parle souvent à quelqu’un d’autre.
   * Une réponse audible en cours n’est jamais coupée, même au-delà du délai maximal : la fermeture
   * vide la file audio du satellite.
   */
  private endWordFinished(now: number): boolean {
    if (this.endRequestedAt === null || this.session.phase !== 'ready') return false;
    if (this.assistantOutputUntil !== null) {
      this.endQuietSince = null;
      return false;
    }
    // Un outil ou une délégation en cours n’est pas coupé au délai habituel : la personne a pu
    // enchaîner une demande juste après le mot de fin. Un délai plus long reste, contre un outil
    // bloqué.
    if (this.assistantBusy) {
      this.endQuietSince = null;
      return now - this.endRequestedAt >= endWordBusyMaxMs;
    }
    if (now - this.endRequestedAt >= endWordMaxMs) return true;
    this.endQuietSince ??= now;
    return now - this.endQuietSince >= endWordGraceMs;
  }

  /**
   * Fin sur silence alors que la personne reste devant le miroir. Avec le mot d’appel, dire
   * « Cornelius » suffit à rouvrir ; sinon il faut détourner le regard puis regarder à nouveau
   * le miroir (ou partir et revenir), pour ne pas rouvrir en boucle devant le même visage.
   */
  private closeAfterSilence(reason = 'Fin de conversation après silence.'): void {
    if (!this.wakeWordEnabled) {
      this.engagedSince = null;
      this.engagementId = null;
      this.engagementAt = null;
      this.reengagementRequired = true;
      this.gazeBreakRequired = true;
      this.consumedTrigger = null;
    }
    this.close(reason);
  }

  tick(): void {
    const now = this.now();
    if (this.wakeCheckUntil !== null && now > this.wakeCheckUntil) {
      this.wakeCheckUntil = null;
      if (this.session.phase === 'idle') {
        this.diagnostic = unknownVoiceDiagnostic;
        this.publish();
      }
    }
    if (this.assistantOutputUntil !== null && now >= this.assistantOutputUntil) {
      const outputEndedAt = this.assistantOutputUntil - voiceOutputGraceMs;
      this.assistantOutputUntil = null;
      if (!this.userSpeaking && !this.assistantBusy) this.silenceSince = outputEndedAt;
    }
    if (this.assistantBusy && now - this.assistantBusyAt >= assistantBusyMaxMs) {
      this.assistantBusy = false;
      if (!this.userSpeaking && this.assistantOutputUntil === null) this.silenceSince = now;
    }
    // Une conversation sur satellite ne dépend pas de la présence devant le miroir.
    if (this.satelliteSession() || this.session.mode === 4) {
      if (this.endWordFinished(now)) this.close('Fin de conversation demandée.');
      else if (this.replyFinished(now)) this.close('Fin de conversation après la réponse.');
      else if (this.silenceExpired(now)) this.close('Fin de conversation après silence.');
    } else {
      if (!this.sensorHealthy()) {
        this.resetPresence();
        this.close('Perception sans nouvelles observations.');
        this.changeProfile(null, 'household', false);
      }
      if (this.absenceExpired(now)) this.departure();
      else if (
        // Seul le mode « Engagement » ouvre sur le regard : lui seul se termine à sa perte.
        // Une réponse de Cornelius en cours repousse cette fin, pas la parole de la personne.
        this.session.mode === 3 &&
        this.rawObservation?.presence &&
        this.engagementId !== null &&
        this.disengagedSince !== null &&
        now - Math.max(this.disengagedSince, this.assistantActiveUntil) >=
          this.timings.disengagementMs
      ) {
        // La personne est toujours là : seule la conversation se termine.
        this.engagedSince = null;
        this.engagementId = null;
        this.engagementAt = null;
        this.reengagementRequired = true;
        this.consumedTrigger = null;
        this.close('Fin d’engagement.');
      } else if (this.endWordFinished(now)) this.closeAfterSilence('Fin de conversation demandée.');
      else if (this.replyFinished(now))
        this.closeAfterSilence('Fin de conversation après la réponse.');
      else if (this.silenceExpired(now)) this.closeAfterSilence();
    }
    if (!this.satelliteSession() && !this.browserHealthy())
      this.close('Le navigateur ne répond plus.');
    if (
      this.session.phase === 'connecting' &&
      now - this.session.startedAt! >= limits.connectionMs
    ) {
      this.fail('Connexion trop longue. Réessayez.');
    }
    if (this.voice.endsAt !== null && this.voice.endsAt <= now) {
      this.voice = { phase: 'idle', startedAt: now, endsAt: null };
    }
    if (this.session.phase === 'closing' && now - this.closingAt! >= limits.closeMs) {
      // No acknowledgement from the provider: release the session locally and stay available.
      this.measureClosure();
      this.release('Clôture non confirmée.');
    }
    this.cards = this.cards.filter((card) => card.expiresAt > now && this.current(card));
    this.settleDiagnostic();
    this.publish();
  }
}
