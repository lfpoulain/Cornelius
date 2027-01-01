import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import { Mic, MicOff, TriangleAlert } from 'lucide-react';
import { CARD_COUNT_MAX } from '../../shared/cards';
import { mirrorBlocker, type MirrorBlockerId } from '../../shared/readiness';
import type { DisplayCard, SessionPhase, VoiceActivity } from '../../shared/types';
import type { MirrorConnection } from '../useMirror';
import { mirrorAtRest, useReloadOnNewBuild } from '../useReloadOnNewBuild';
import { BrowserCamera } from '../camera/BrowserCamera';
import { Orb } from './Orb';
import { AmbientModules } from './AmbientModules';
import { CardIconView } from './card-icons';
import { rowKind, valueFit } from './fit';
import { useMirrorLayout } from './useMirrorLayout';
import { AlarmRinging } from './AlarmRinging';
import { AlarmBand } from './AlarmBand';
import { NowPlaying } from './NowPlaying';
import { usePlayer } from '../audio/player';
import { useAnnouncement } from '../audio/announce';
import { Screensaver, type ScreensaverScene } from './Screensaver';
import { screensaverWoken } from './screensaver-wake';
import { useVoice } from '../audio/useVoice';
import {
  audioPreparation,
  subscribeAudioPreparation,
  prepareAudio,
  restoreAudioPermission,
  invalidateAudioPreparation,
} from '../audio/preparation';
import { useMeasures } from '../audio/useMeasures';
import {
  rememberPeople,
  steadyPeople,
  type PeopleMemory,
  type PresencePerson,
} from './steady-people';

/** Statut annoncé au lecteur d’écran, dans les mots du miroir. */
const mirrorPhaseLabels: Record<SessionPhase, string> = {
  idle: 'En veille.',
  connecting: 'Ouverture de la conversation…',
  ready: 'Conversation en cours.',
  closing: 'Fin de la conversation…',
  blocked: 'Conversation indisponible.',
};

/** Libellé discret sous l’orbe pendant la réflexion ; rien au repos, ni à l’écoute ni à la parole. */
const voiceLabels: Partial<Record<VoiceActivity['phase'], string>> = {
  thinking: 'Je réfléchis…',
};

/**
 * Garde le dernier libellé une seconde après le retour au repos : l’écoute et la parole
 * arrivent par petites touches et le texte ne doit pas clignoter entre deux.
 */
function useHeldLabel(label: string | null) {
  const [held, setHeld] = useState(label);
  useEffect(() => {
    if (label) return void setHeld(label);
    const timer = setTimeout(() => setHeld(null), 1_000);
    return () => clearTimeout(timer);
  }, [label]);
  return label ?? held;
}

/**
 * Regard tenu : une perte de regard plus courte qu’1,2 s ne fait pas repasser la personne au gris
 * (la détection hésite souvent une fraction de seconde). Le retour au vert reste immédiat.
 */
function useHeldEngagement(engaged: readonly string[]): Set<string> {
  const key = [...engaged].sort().join('\n');
  const [held, setHeld] = useState<Set<string>>(() => new Set(engaged));
  useEffect(() => {
    const now = new Set(key ? key.split('\n') : []);
    setHeld((previous) => new Set([...previous, ...now]));
    const timer = setTimeout(() => setHeld(now), 1_200);
    return () => clearTimeout(timer);
  }, [key]);
  return held;
}

const NO_PEOPLE: PresencePerson[] = [];

/**
 * Personnes affichées en bas du miroir, sans clignotement : voir steadyPeople. La liste se
 * réévalue à chaque observation et au prochain changement prévu.
 */
function useSteadyPeople(people: readonly PresencePerson[]): PresencePerson[] {
  const key = JSON.stringify(people);
  const memory = useRef<PeopleMemory>({ known: new Map(), unknown: null });
  const [shown, setShown] = useState<PresencePerson[]>(() =>
    people.filter((person) => person.profileId),
  );
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    memory.current = rememberPeople(memory.current, JSON.parse(key), Date.now());
    const refresh = () => {
      const { people, nextChangeAt } = steadyPeople(memory.current, Date.now());
      setShown(people);
      if (nextChangeAt !== null)
        timer = setTimeout(refresh, Math.max(0, nextChangeAt - Date.now()) + 20);
    };
    refresh();
    return () => clearTimeout(timer);
  }, [key]);
  return shown;
}

/** Durée du fondu de sortie d’une pastille : celle de la transition d’opacité de .mirror-person. */
const PERSON_FADE_MS = 600;

type ShownPerson = { key: string; person: PresencePerson; leaving: boolean };
type LeavingPerson = ShownPerson & { leftAt: number };

/**
 * Pastilles des personnes, à leur place : une pastille qui part reste le temps de son fondu,
 * marquée `leaving`, puis quitte le DOM ; l’apparition est un fondu CSS.
 */
function useFadingPeople(people: readonly PresencePerson[]): ShownPerson[] {
  const current = people.map((person, index) => ({
    key: person.profileId ?? 'unknown-' + index,
    person,
    leaving: false,
  }));
  const [leaving, setLeaving] = useState<LeavingPerson[]>([]);
  const previous = useRef<ShownPerson[]>(current);
  const keys = current.map((entry) => entry.key).join('\n');
  useEffect(() => {
    const present = new Set(keys ? keys.split('\n') : []);
    const gone = previous.current.filter((entry) => !present.has(entry.key));
    previous.current = current;
    if (gone.length === 0) return;
    const leftAt = Date.now();
    setLeaving((list) => [
      ...list.filter((entry) => !present.has(entry.key) && !gone.some((g) => g.key === entry.key)),
      ...gone.map((entry) => ({ ...entry, leaving: true, leftAt })),
    ]);
    // Seules les clés décident d’un départ ; `current` se déduit des mêmes personnes.
  }, [keys]);
  useEffect(() => {
    if (leaving.length === 0) return;
    const first = Math.min(...leaving.map((entry) => entry.leftAt));
    const timer = setTimeout(
      () =>
        setLeaving((list) => list.filter((entry) => Date.now() - entry.leftAt < PERSON_FADE_MS)),
      Math.max(0, first + PERSON_FADE_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [leaving]);
  // Une personne revenue pendant son fondu reprend sa pastille.
  const departing = leaving.filter((entry) => !current.some((item) => item.key === entry.key));
  return [...current, ...departing];
}

/** Motifs dont le remède est dans l’administration : son adresse est donnée en texte. */
const adminRemedies = new Set<MirrorBlockerId>([
  'openai-key',
  'openai-blocked',
  'manual-stop',
  'camera',
]);

/** Vrai après 5 s sans état frais : une resynchronisation brève ne s’affiche pas. */
function useConnectionLost(fresh: boolean, interrupted: boolean) {
  const [lost, setLost] = useState(false);
  useEffect(() => {
    // Remis à zéro dès le retour : une nouvelle coupure attend à nouveau 5 s.
    if (fresh || interrupted) return void setLost(false);
    const timer = setTimeout(() => setLost(true), 5_000);
    return () => clearTimeout(timer);
  }, [fresh, interrupted]);
  return lost && !fresh && !interrupted;
}

/**
 * Écran de veille : vrai après `delayMs` de conditions réunies sans interruption ; faux dès
 * qu’elles cessent (une personne apparaît, une conversation s’ouvre).
 */
function useScreensaverActive(wanted: boolean, delayMs: number) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!wanted) return void setActive(false);
    const timer = setTimeout(() => setActive(true), delayMs);
    return () => clearTimeout(timer);
  }, [wanted, delayMs]);
  return active && wanted;
}

/** Glissement qui retire la peinture : au moins 12 % du plus petit côté, en moins d’une seconde. */
const SWIPE_RATIO = 0.12;
const SWIPE_MS = 1_000;
/** Temps sans geste avant que la peinture puisse revenir (s’ajoute au délai de retour). */
const SWIPE_HOLD_MS = 60_000;

/**
 * Vrai pendant SWIPE_HOLD_MS après un glissement (souris pressée ou doigt) sur la peinture ;
 * chaque nouveau geste prolonge l’attente. `listening` limite l’écoute aux moments où la
 * peinture est à l’écran ou retenue.
 */
function useScreensaverSwipe(listening: boolean) {
  const [dismissed, setDismissed] = useState(false);
  const [lastGesture, setLastGesture] = useState(0);
  useEffect(() => {
    if (!listening && !dismissed) return;
    let start: { id: number; x: number; y: number; time: number } | null = null;
    const down = (event: PointerEvent) => {
      start = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
      if (dismissed) setLastGesture(performance.now());
    };
    const move = (event: PointerEvent) => {
      if (!start || start.id !== event.pointerId) return;
      if (event.timeStamp - start.time > SWIPE_MS) return void (start = null);
      const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (distance < Math.min(innerWidth, innerHeight) * SWIPE_RATIO) return;
      start = null;
      setDismissed(true);
      setLastGesture(performance.now());
    };
    const up = (event: PointerEvent) => {
      if (start?.id === event.pointerId) start = null;
    };
    addEventListener('pointerdown', down);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    return () => {
      removeEventListener('pointerdown', down);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
  }, [listening, dismissed]);
  useEffect(() => {
    if (!dismissed) return;
    const timer = setTimeout(() => setDismissed(false), SWIPE_HOLD_MS);
    return () => clearTimeout(timer);
  }, [dismissed, lastGesture]);
  return dismissed;
}

/** Délai sans mouvement de souris avant que le pointeur ne disparaisse du miroir. */
const CURSOR_IDLE_MS = 3_000;

/**
 * Vrai tant que la souris ne bouge pas : un miroir en plein écran n’a pas de pointeur à montrer,
 * mais sous Wayland (cage, labwc) le navigateur en dessine un, qu’aucun outil du système ne
 * cache. Le doigt ne le fait pas revenir.
 */
function useCursorIdle() {
  const [idle, setIdle] = useState(true);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), CURSOR_IDLE_MS);
    };
    addEventListener('pointermove', move);
    return () => {
      removeEventListener('pointermove', move);
      clearTimeout(timer);
    };
  }, []);
  return idle;
}

/** Temps d’affichage, sur le miroir, d’une conversation perdue. */
const FAILURE_SHOWN_MS = 20_000;

/** Vrai pendant `durationMs` après `at` : au repos, aucun nouvel état ne vient l’effacer. */
function useRecently(at: number | null, now: number, durationMs: number): boolean {
  const [over, setOver] = useState<number | null>(null);
  const left = at === null ? 0 : at + durationMs - now;
  useEffect(() => {
    if (at === null || left <= 0) return;
    const timer = setTimeout(() => setOver(at), left);
    return () => clearTimeout(timer);
    // Un seul décompte par panne, à partir de son heure.
  }, [at]);
  return left > 0 && over !== at;
}

/** Temps d’affichage de « Dites « Cornelius » ». */
const WAKE_HINT_MS = 12_000;

/** Vrai un moment après que `active` le devient ou que `key` change. */
function useBriefly(active: boolean, key: unknown, durationMs: number): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    setShown(active);
    if (!active) return;
    const timer = setTimeout(() => setShown(false), durationMs);
    return () => clearTimeout(timer);
  }, [active, key, durationMs]);
  return active && shown;
}

export function Mirror({ connection }: { connection: MirrorConnection }) {
  const { state, fresh, now, interrupted, reconnect } = connection;
  // Seul le miroir actif peut se recharger. Sinon, un ancien onglet reprendrait la main.
  useReloadOnNewBuild(fresh && mirrorAtRest(state), connection.event?.bootId);
  const preparation = useSyncExternalStore(subscribeAudioPreparation, audioPreparation);
  useEffect(() => {
    if (interrupted) invalidateAudioPreparation();
  }, [interrupted]);
  // Tant que la voix n’est pas prête, réessayer seul : si le navigateur autorise déjà le micro
  // et le son pour ce site, un rechargement de page n’exige pas de nouveau clic.
  useEffect(() => {
    if (!fresh || preparation.ready || preparation.busy) return;
    // Un refus ou un micro absent ne doit pas relancer immédiatement la même demande.
    if (!preparation.error) void restoreAudioPermission();
    const retry = setInterval(() => void restoreAudioPermission(), 5000);
    return () => clearInterval(retry);
  }, [fresh, preparation.ready, preparation.busy, preparation.error]);
  const { readAudio, audioLocked } = useVoice(state, fresh);
  useMeasures(state, fresh, readAudio);
  // Le son joue même sous l’écran de veille : le lecteur ne dépend pas de l’affichage.
  const { player, context: playerContext, nowTitle } = usePlayer(state);
  // Annonce de Home Assistant : lue sur le miroir, l’orbe parle le temps de la lecture.
  const announcement = useAnnouncement(state);
  // Une conversation tenue par un satellite : le miroir reste au repos et dit seulement où.
  const satelliteName =
    fresh &&
    state?.session.satellite &&
    ['connecting', 'ready', 'closing'].includes(state.session.phase)
      ? state.session.satellite.name
      : null;
  const phase = fresh && state && !satelliteName ? state.session.phase : 'idle';
  const present = fresh && state?.presence.health === 'ok' && state.presence.state !== 'absent';
  const voiceOnlyActive =
    fresh && state?.session.mode === 4 && ['connecting', 'ready', 'closing'].includes(phase);
  const recognizedId =
    present && state.selection === 'automatic' && state.presence.peopleCount === 1
      ? (state.activeProfile?.id ?? null)
      : null;
  // Les cartes quittent immédiatement le DOM dès que leur portée ou leur fraîcheur change.
  const cards =
    fresh && state
      ? state.cards
          .filter(
            (card) =>
              card.expiresAt > now &&
              state.session.interactionId !== null &&
              card.interactionId === state.session.interactionId &&
              card.profileEpoch === state.session.profileEpoch &&
              card.contextVersion === state.session.contextVersion &&
              (!card.profileId || card.profileId === state.activeProfile?.id),
          )
          .slice(0, CARD_COUNT_MAX)
      : [];
  // Reconnu par la voix, caméra encore éteinte : le prénom s’affiche tout de suite. Quand la
  // caméra s’allume, la même personne (même profil) prend le relais sans clignoter.
  const voiceProfileId =
    voiceOnlyActive && state?.selection === 'automatic' && state.presence.health !== 'ok'
      ? (state.activeProfile?.id ?? null)
      : null;
  const voicePeople = useMemo(
    () =>
      voiceProfileId ? [{ trackId: 'voix', profileId: voiceProfileId, engaged: false }] : null,
    [voiceProfileId],
  );
  const people = useSteadyPeople(
    voicePeople ?? (state?.presence.health === 'ok' ? state.presence.people : NO_PEOPLE),
  );
  const shownPeople = useFadingPeople(people);
  const peopleVisible = shownPeople.length > 0;
  const imageActivity = fresh ? (state?.imageGeneration ?? null) : null;
  const connectionLost = useConnectionLost(fresh, interrupted);
  // Une seule ligne d’état, en langage courant ; le bouton « Activer la voix » dit déjà le
  // motif « voice », et l’onglet supplanté a son propre message dans le pied de page.
  const blocker = fresh && state ? mirrorBlocker(state, { fresh }) : null;
  const lost =
    fresh && phase === 'idle' && !state?.session.failure?.satellite
      ? (state?.session.failure ?? null)
      : null;
  const failure = useRecently(lost?.at ?? null, now, FAILURE_SHOWN_MS) ? lost : null;
  const line = interrupted
    ? null
    : !fresh
      ? connectionLost
        ? { text: 'Connexion au serveur perdue, nouvelle tentative…', admin: false }
        : null
      : blocker && blocker.id !== 'voice'
        ? { text: blocker.reason, admin: adminRemedies.has(blocker.id) }
        : failure
          ? {
              text: !failure.provider
                ? failure.reason
                : failure.opened
                  ? 'La conversation a été interrompue. La raison est dans l’administration.'
                  : 'La conversation n’a pas pu s’ouvrir. La raison est dans l’administration.',
              admin: failure.provider,
            }
          : null;
  const waitingForWakeWord =
    fresh && phase === 'idle' && !blocker && state?.wakeWord.enabled && state.wakeWord.ready;
  // Même règle que l’orbe : une activité vocale expirée vaut le repos.
  const voice = fresh && phase === 'ready' ? state?.voice : null;
  const heldVoiceLabel = useHeldLabel(
    voice && (!voice.endsAt || voice.endsAt > now) ? (voiceLabels[voice.phase] ?? null) : null,
  );
  const microphone = voice && !satelliteName && !interrupted ? state?.voiceMicrophone : undefined;
  const paused = microphone === 'held' || microphone === 'muted';
  const listening =
    microphone === 'open' && voice && (voice.phase === 'listening' || voice.phase === 'idle');
  const voiceLabel = paused
    ? microphone === 'muted'
      ? 'Micro coupé'
      : 'Écoute en pause'
    : listening
      ? 'À l’écoute'
      : voice
        ? heldVoiceLabel
        : null;
  const engagedPeople = useHeldEngagement(
    (state?.presence.people ?? [])
      .filter((person) => person.engaged)
      .map((person) => person.trackId),
  );
  const activationShown = (!preparation.ready || audioLocked) && fresh && !state?.openaiBlocked;
  // À l’ouverture du miroir, après une conversation et à l’arrivée de quelqu’un : sinon, rien à
  // l’écran ne dit quoi faire.
  const wakeHint = useBriefly(!!waitingForWakeWord && !activationShown, present, WAKE_HINT_MS);
  // Peintures tant que l’orbe n’a pas à s’éveiller (voir screensaverWoken) et que rien n’attend
  // un regard (carte, image en cours). Le bouton « Activer la voix » ne sert qu’à une personne
  // présente : sa venue le fait revenir.
  const screensaver = state?.screensaver;
  // Une échéance qui sonne réveille le miroir, même sans personne devant.
  const alarmRinging = fresh && (state?.alarms?.ringing.length ?? 0) > 0;
  const [screensaverScene, setScreensaverScene] = useState<ScreensaverScene>('off');
  // Un glissement de souris ou de doigt sur la peinture la retire, le temps de s’en servir.
  const screensaverSwiped = useScreensaverSwipe(
    screensaverScene === 'on' || screensaverScene === 'entering',
  );
  const screensaverActive = useScreensaverActive(
    !!screensaver?.enabled &&
      !screensaverSwiped &&
      screensaver.imageCount > 0 &&
      // Un état brièvement ancien (resynchronisation) garde la peinture ; une coupure de plus
      // de 5 s (connectionLost) la retire pour laisser voir la ligne d’état.
      !!state &&
      !screensaverWoken(state, phase) &&
      !voiceOnlyActive &&
      !satelliteName &&
      !imageActivity &&
      !alarmRinging &&
      cards.length === 0 &&
      !interrupted &&
      !connectionLost,
    screensaver?.returnDelayMs ?? 0,
  );
  const mainCard = cards[0];
  const secondaryCards = cards.slice(1);
  const sleeping = !present && !voiceOnlyActive;
  const cursorIdle = useCursorIdle();
  const layout = useMirrorLayout();

  return (
    <main
      ref={layout}
      className="mirror-page"
      aria-label="Miroir Cornelius"
      // Taille de l’orbe choisie dans l’administration (100 % : taille d’origine).
      style={{ '--orb-user-scale': (state?.orbScale ?? 100) / 100 } as CSSProperties}
      data-screensaver={screensaverScene}
      data-cursor={cursorIdle ? 'hidden' : undefined}
    >
      <div className="mirror-top">
        <header className="mirror-header">
          <h1 className="sr-only">Cornelius</h1>
          <span className="mirror-wordmark" aria-hidden="true">
            cornelius<span> /</span>
          </span>
          {/* Adresse en texte : le miroir n’a ni souris ni clavier pour suivre un lien. */}
          <p className="mirror-line" role="status">
            {line?.text}
            {line?.admin && (
              <>
                {' '}
                Adresse : <span className="mirror-line-address">{location.origin}/admin</span>
              </>
            )}
          </p>
        </header>
        {fresh && state && (
          // Minuteurs, réveil et rappels au-dessus des informations permanentes.
          <div className="mirror-top-info">
            <AlarmBand alarms={state.alarms} now={now} />
            <NowPlaying player={player} context={playerContext} nowTitle={nowTitle} />
            <AmbientModules state={state} now={now} />
          </div>
        )}
      </div>

      {/* Monté tant qu’il est activé ou encore visible : la sortie se joue jusqu’au bout. */}
      {(screensaver?.enabled || screensaverScene !== 'off') && (
        <Screensaver
          active={screensaverActive}
          revision={screensaver?.revision ?? ''}
          intervalMs={screensaver?.intervalMs ?? 300_000}
          transition={screensaver?.transition ?? 'vortex'}
          durationMs={screensaver?.durationMs ?? 1_000}
          fit={screensaver?.fit ?? 'canvas'}
          onSceneChange={setScreensaverScene}
        />
      )}
      {fresh && (
        <AlarmRinging
          alarms={state?.alarms}
          muted={playerContext.conversation}
          blocked={phase === 'blocked' || state?.openaiBlocked === true}
        />
      )}
      <div className="mirror-orb-anchor" data-testid="mirror-orb" />
      <Orb
        paused={screensaverScene === 'on'}
        resting={sleeping && phase === 'idle' && !announcement && cards.length === 0}
        readAudio={readAudio}
        phase={phase}
        activity={
          announcement && phase === 'idle'
            ? { phase: 'speaking', startedAt: announcement.startedAt, endsAt: null }
            : fresh && !satelliteName
              ? state?.voice
              : null
        }
        now={now}
        presence={sleeping ? 'sleeping' : recognizedId ? 'recognized' : 'aware'}
        recognitionKey={recognizedId}
        webSearchActive={fresh && state?.webSearchActive === true}
      />
      {/* Une ligne au plus, sous l’orbe ; l’invite d’activation, quand elle est là, passe avant. */}
      {voiceLabel && !activationShown && (
        <p
          className="mirror-voice-state"
          data-mic={paused ? 'paused' : listening ? 'open' : undefined}
          aria-hidden="true"
        >
          {paused ? <MicOff size="1.05em" /> : listening ? <Mic size="1.05em" /> : null}
          {voiceLabel}
        </p>
      )}
      {wakeHint && !voiceLabel && (
        <p className="mirror-voice-state" aria-hidden="true">
          Dites « Cornelius »
        </p>
      )}
      <p className="sr-only" role="status">
        {!fresh
          ? interrupted
            ? ''
            : 'Connexion au miroir interrompue.'
          : phase === 'ready'
            ? (voiceLabel ?? mirrorPhaseLabels.ready)
            : waitingForWakeWord
              ? 'En attente du mot d’appel « Cornelius ».'
              : mirrorPhaseLabels[phase]}
      </p>

      {/* Cartes puis pied de page : pile sous l’orbe en portrait, grille en paysage. */}
      <div className="mirror-stack">
        {mainCard && (
          <section
            className="mirror-card-rail mirror-card-rail-main"
            aria-label="Carte principale"
            aria-live="polite"
          >
            <div className="mirror-card-slot" key={mainCard.id}>
              <Card card={mainCard} />
            </div>
          </section>
        )}
        {secondaryCards.length > 0 && (
          <section
            className="mirror-card-rail mirror-card-rail-secondary"
            data-count={secondaryCards.length}
            aria-label="Cartes complémentaires"
            aria-live="polite"
          >
            {secondaryCards.map((card) => (
              <div className="mirror-card-slot" key={card.id}>
                <Card card={card} secondary={state?.cardSettings?.compactSecondary !== false} />
              </div>
            ))}
          </section>
        )}
        <div className="mirror-footer">
          <BrowserCamera config={connection.cameraConfig} active={fresh && !interrupted} />
          {interrupted && (
            // Le serveur a donné la main à un autre écran : elle revient ici quand il se ferme, ou
            // tout de suite à la demande.
            <div className="mirror-hint">
              <p role="status">Le miroir est affiché sur un autre écran.</p>
              <button className="mirror-activate" onClick={reconnect}>
                Afficher ici
              </button>
            </div>
          )}
          {activationShown && (
            <div className="mirror-hint">
              <button
                className="mirror-activate"
                disabled={preparation.busy}
                onClick={() => {
                  void prepareAudio().catch(() => {});
                }}
              >
                {preparation.busy ? 'Autorisation du microphone…' : 'Activer la voix'}
              </button>
              {/* Un seul paragraphe annoncé : l’aide, ou l’erreur placée au-dessus du bouton. */}
              <p className={preparation.error ? 'mirror-hint-error' : undefined} role="status">
                {preparation.error && (
                  <TriangleAlert className="mirror-hint-icon" aria-hidden="true" />
                )}
                {preparation.error ??
                  'Touchez pour autoriser le micro et le son sur ce navigateur.'}
              </p>
            </div>
          )}
          {fresh && state && (peopleVisible || imageActivity || satelliteName) && (
            <div className="mirror-status">
              {satelliteName && (
                <span className="mirror-activity" role="status">
                  <span className="mirror-activity-dot" aria-hidden="true" />
                  Conversation en cours : {satelliteName}
                </span>
              )}
              {imageActivity && (
                <span className="mirror-activity" role="status">
                  <span className="mirror-activity-dot" aria-hidden="true" />
                  {imageActivity.kind === 'illustration'
                    ? 'Illustration en cours'
                    : 'Image en création'}
                </span>
              )}
              {peopleVisible && (
                <aside className="mirror-presence" aria-label="Personnes détectées">
                  {shownPeople.map(({ key, person, leaving }) => {
                    const profile = person.profileId
                      ? (state.profiles.find((candidate) => candidate.id === person.profileId) ??
                        null)
                      : null;
                    const classes = [
                      'mirror-person',
                      engagedPeople.has(person.trackId) ? 'is-engaged' : '',
                      profile && profile.id === state.activeProfile?.id ? 'is-active' : '',
                      leaving ? 'is-leaving' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <span key={key} className={classes} aria-hidden={leaving || undefined}>
                        <span className="mirror-person-dot" aria-hidden="true" />
                        {profile ? profile.name : 'Personne inconnue'}
                        {engagedPeople.has(person.trackId) && (
                          <span className="sr-only">, vous regarde</span>
                        )}
                      </span>
                    );
                  })}
                </aside>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

const addonLabels: Record<string, string> = {
  clock: 'Heure',
  weather: 'Météo',
  transit: 'Transports',
};
const addonKinds: Record<string, string> = { clock: 'clock', weather: 'weather', transit: 'bus' };

/** Famille de la carte : teinte du verre et de la pastille, lue aussi par la scène WebGL. */
function cardKind(card: DisplayCard): string {
  const content = card.content;
  if (content.cardType === 'image') return 'image';
  if (content.cardType === 'module') return addonKinds[content.addonId] ?? 'module';
  return card.sources.some((source) => source.url) ? 'web' : 'luna';
}

function cardKicker(card: DisplayCard): string {
  const content = card.content;
  const label =
    content.cardType === 'module' ? (addonLabels[content.addonId] ?? 'Module') : 'Réponse';
  return card.stale || (content.cardType === 'module' && content.stale)
    ? `${label} · hors ligne`
    : label;
}

/** Exportée pour les tests de rendu (icônes des cartes). */
export const Card = memo(function Card({
  card,
  secondary = false,
}: {
  card: DisplayCard;
  secondary?: boolean;
}) {
  const content = card.content;
  // Une image s’affiche seule : ni titre, ni prompt (parfois en anglais pour le modèle).
  if (content.cardType === 'image')
    return (
      <article
        className={`display-card display-card-image ${secondary ? 'display-card-secondary' : 'display-card-main'}`}
        data-kind="image"
      >
        <div className="card-surface">
          <img
            className="card-generated-image"
            src={content.imageUrl}
            alt="Image créée par Cornelius"
            width={content.width}
            height={content.height}
          />
        </div>
      </article>
    );
  const fit = content.primaryValue
    ? valueFit(content.primaryValue, content.cardType === 'module' && !!content.icon)
    : null;
  return (
    <article
      className={`display-card ${secondary ? 'display-card-secondary' : 'display-card-main'}`}
      data-kind={cardKind(card)}
    >
      <div className="card-surface">
        <header className="card-heading">
          <span className="card-kicker">{cardKicker(card)}</span>
          <h2>{content.title}</h2>
        </header>

        <div className="card-body">
          {content.cardType === 'luna' && content.mediaPlayerId && (
            <img
              key={card.id}
              className="card-media-picture"
              src={`/api/home-assistant/media-picture/${encodeURIComponent(content.mediaPlayerId)}?card=${card.id}`}
              alt=""
              onError={(event) => {
                event.currentTarget.style.display = 'none';
              }}
            />
          )}
          {content.primaryValue && (
            <p
              className="card-value"
              data-size={fit?.long ? 'long' : undefined}
              style={{ '--value-chars': fit?.chars } as CSSProperties}
            >
              {content.cardType === 'module' && content.icon && (
                <CardIconView name={content.icon} />
              )}
              {content.primaryValue}
            </p>
          )}
          {content.subtitle && <p className="card-subtitle">{content.subtitle}</p>}
          {content.description && <p className="card-description">{content.description}</p>}
          {content.items.length > 0 && (
            <dl className="card-items">
              {content.items.map((item, index) => (
                <div key={`${item.label}-${index}`} data-row={rowKind(item)}>
                  <dt>
                    {'icon' in item && item.icon && <CardIconView name={item.icon} />}
                    {item.label}
                  </dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {card.sources.length > 0 && (
          <div className="card-source">
            <span>
              {card.sources.map((source, index) => (
                <span key={source.id}>
                  {index > 0 && ' · '}
                  {source.url && /^https?:\/\//i.test(source.url) ? (
                    <a href={source.url} target="_blank" rel="noopener noreferrer">
                      {source.title}
                    </a>
                  ) : (
                    source.title
                  )}
                </span>
              ))}
            </span>
            <span className="card-source-mark" aria-hidden="true">
              ✧
            </span>
          </div>
        )}
      </div>
    </article>
  );
});
