import { useEffect, useState } from 'react';
import { Check, CircleAlert, Mic, RotateCcw, Trash2 } from 'lucide-react';
import type { DevicesStatus, MirrorState, Profile } from '../../../shared/types';
import { api } from '../../api';
import type { RunAction } from './types';
import { formatWhen, isSessionActive, parseDecimal } from './format';
import { CollapsibleSection, ConfirmAction, Fold } from './shared';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import { Switch } from '../ui/switch';

/**
 * Texte lu à voix haute pour mémoriser une voix (environ 30 s). Des sons variés, et
 * « Cornelius » plusieurs fois : c’est sur ce mot que la voix est reconnue au quotidien.
 */
const READING = [
  'Bonjour Cornelius. Je m’appelle {name} et j’habite ici.',
  'Le matin, j’aime écouter la radio en buvant mon café, puis je regarde la météo avant de partir.',
  'Cornelius, quel temps fera-t-il demain ?',
  'Les enfants jouent dans le jardin pendant que le chat dort au soleil.',
  'Cornelius, rappelle-moi d’acheter du pain.',
  'Le soir, nous préparons le souper ensemble et parlons de notre journée.',
  'Cornelius, merci.',
];

type VoiceProps = {
  state: MirrorState;
  status: DevicesStatus | null;
  run: RunAction;
};

function voiceBlockReason(state: MirrorState, status: DevicesStatus | null) {
  const voice = status?.perception.voice;
  if (!status) return 'Vérification du micro…';
  if (!voice) return 'La reconnaissance de la voix n’est pas installée sur ce miroir.';
  if (!status.perception.connected) return 'Relancez Cornelius pour rétablir l’écoute locale.';
  if (!voice.ready) return voice.detail || 'Chargement de la reconnaissance vocale…';
  if (!state.wakeWord.enabled)
    return 'Dans « Quand il écoute », choisissez « Cornelius » pour que le micro écoute le mot d’appel.';
  if (!state.wakeWord.ready)
    return state.wakeWord.detail || 'Terminez l’installation du mot d’appel dans Mise en route.';
  if (state.openaiBlocked) return 'L’écoute est suspendue pendant le blocage des services IA.';
  if (!state.browserConnected || !state.browserAudioReady)
    return 'Ouvrez le miroir et touchez « Activer la voix » pour autoriser son micro.';
  if (isSessionActive(state))
    return 'Attendez la fin de la conversation avant de mémoriser une voix.';
  return null;
}

function VoiceHelp({
  state,
  status,
  reason,
  id,
}: Omit<VoiceProps, 'run'> & { reason: string; id?: string }) {
  const voice = status?.perception.voice;
  const wake = voice?.ready && status?.perception.connected && !state.wakeWord.enabled;
  const setup =
    status &&
    (!status.perception.connected ||
      (voice?.ready &&
        (!state.wakeWord.ready ||
          state.openaiBlocked ||
          !state.browserConnected ||
          !state.browserAudioReady)));
  return (
    <div id={id} role="status" className="space-y-1 text-sm wrap-anywhere">
      <p className="text-warning">{reason}</p>
      {(wake || setup) && (
        <a className="underline underline-offset-4" href={wake ? '#voice' : '#start'}>
          {wake ? 'Quand il écoute' : 'Voir la mise en route'}
        </a>
      )}
    </div>
  );
}

export function VoiceEnrollment({
  profile,
  state,
  status,
  run,
}: VoiceProps & { profile: Profile }) {
  const [forgetting, setForgetting] = useState(false);
  const voice = status?.perception.voice;
  const reason = voiceBlockReason(state, status);
  const enrolling = voice?.enrollment;
  const blocked = !!reason || !!enrolling || !!status?.perception.enrollingProfileId;
  const entry = voice?.voices.find((item) => item.profileId === profile.id);
  const [previousAt] = useState(voice?.result?.at);
  const result =
    !enrolling && voice?.result?.profileId === profile.id && voice.result.at !== previousAt
      ? voice.result
      : null;
  // « Cornelius » encore attendus : la lecture continue après les 20 s de parole sans eux.
  const missingWakes = enrolling
    ? Math.max(0, (enrolling.requiredWakes ?? 0) - (enrolling.wakes ?? 0))
    : 0;
  if (enrolling?.profileId === profile.id)
    return (
      <div className="space-y-3" aria-live="polite">
        <p className="font-medium">
          {profile.name}, lisez ce texte à voix haute, à votre rythme, près du miroir.
        </p>
        <blockquote className="space-y-1 border-l-4 pl-4 text-lg leading-relaxed">
          {READING.map((line) => (
            <p key={line}>{line.replace('{name}', profile.name)}</p>
          ))}
        </blockquote>
        <p className="text-sm text-muted-foreground">
          Vous avez parlé {Math.min(enrolling.speechSeconds, enrolling.requiredSeconds)} s sur{' '}
          {enrolling.requiredSeconds} s
          {enrolling.requiredWakes
            ? ` · « Cornelius » entendu ${Math.min(enrolling.wakes ?? 0, enrolling.requiredWakes)} sur ${enrolling.requiredWakes}`
            : ''}
          .{' '}
          {missingWakes > 0 && enrolling.speechSeconds >= enrolling.requiredSeconds
            ? `Dites encore « Cornelius »${missingWakes > 1 ? ` (${missingWakes} fois)` : ''}, seul, près du miroir, ou continuez à relire le texte.`
            : 'Relisez le texte si la barre n’est pas pleine.'}
        </p>
        {/* Pleine seulement quand les deux conditions sont remplies : parole et « Cornelius ». */}
        <progress
          aria-label="Progression de la lecture"
          className="h-2 w-full"
          max={enrolling.requiredSeconds + (enrolling.requiredWakes ?? 0)}
          value={
            Math.min(enrolling.speechSeconds, enrolling.requiredSeconds) +
            Math.min(enrolling.wakes ?? 0, enrolling.requiredWakes ?? 0)
          }
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => void run('Enregistrement annulé.', () => api.cancelVoiceEnrollment())}
        >
          Annuler
        </Button>
      </div>
    );
  return (
    <div className="profile-recognition">
      {entry ? (
        <div className="recognition-state">
          <span>Voix mémorisée</span>
          <span>{formatWhen(entry.enrolledAt)}</span>
        </div>
      ) : (
        <p className="text-sm">Lisez un texte d’environ 30 secondes près du micro du miroir.</p>
      )}
      <p className="text-xs text-muted-foreground">
        L’empreinte reste sur cet ordinateur. Elle identifie la personne au mot d’appel. Ensuite, le
        micro peut aussi capter les autres voix.
      </p>
      {reason && (
        <VoiceHelp
          id={'voice-blocked-' + profile.id}
          state={state}
          status={status}
          reason={reason}
        />
      )}
      {result && (!result.ok || entry) && (
        <Alert role="status">
          <AlertDescription>
            <p className="flex items-start gap-2">
              {result.ok ? (
                <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              )}
              {result.message}
              {result.ok && ' Dites « Cornelius » pour vérifier qu’elle est bien reconnue.'}
            </p>
          </AlertDescription>
        </Alert>
      )}
      {voice && (
        <div className="recognition-actions">
          {entry ? (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={blocked}
                aria-describedby={reason ? 'voice-blocked-' + profile.id : undefined}
                aria-label={'Refaire la voix de ' + profile.name}
                title="Remplace la voix mémorisée par une nouvelle lecture du texte."
                onClick={() =>
                  void run('Lecture du texte lancée.', () => api.enrollVoice(profile.id))
                }
              >
                <RotateCcw />
                Refaire
              </Button>
              <Button
                size="sm"
                variant="danger-outline"
                aria-label={'Oublier la voix de ' + profile.name}
                onClick={() => setForgetting(true)}
              >
                <Trash2 />
                Oublier
              </Button>
            </>
          ) : (
            <Button
              id={'voice-enroll-' + profile.id}
              size="sm"
              disabled={blocked}
              aria-describedby={reason ? 'voice-blocked-' + profile.id : undefined}
              aria-label={'Mémoriser la voix de ' + profile.name}
              onClick={() =>
                void run('Lecture du texte lancée.', () => api.enrollVoice(profile.id))
              }
            >
              Mémoriser la voix
            </Button>
          )}
        </div>
      )}
      {forgetting && (
        <ConfirmAction
          message={`Oublier la voix de ${profile.name} ? Cornelius ne la reconnaîtra plus avant une nouvelle lecture du texte.`}
          confirmLabel="Oublier la voix"
          onCancel={() => setForgetting(false)}
          onConfirm={() => {
            void run('Voix oubliée.', () => api.forgetVoice(profile.id)).then(() =>
              setForgetting(false),
            );
          }}
        />
      )}
    </div>
  );
}

export function VoiceRecognitionSettings({ state, status, run }: VoiceProps) {
  const voice = status?.perception.voice;
  const [threshold, setThreshold] = useState('');
  const [margin, setMargin] = useState('');
  useEffect(() => {
    if (voice) {
      setThreshold(String(voice.threshold));
      setMargin(String(voice.margin));
    }
  }, [voice?.threshold, voice?.margin]);
  if (!voice) return null; // Serveur sans la reconnaissance de la voix.
  const reason = voiceBlockReason(state, status);
  const score = parseDecimal(threshold);
  const gap = parseDecimal(margin);
  const valid =
    score !== null && score >= 0.2 && score <= 0.9 && gap !== null && gap >= 0 && gap <= 0.5;
  const name = (id: string | null) =>
    (id && state.profiles.find((profile) => profile.id === id)?.name) || '—';
  return (
    <CollapsibleSection
      title="Reconnaissance de la voix"
      icon={Mic}
      defaultOpen={false}
      description={
        voice.voices.length
          ? voice.cameraConfirms
            ? 'Accès au profil après confirmation par le visage'
            : 'Une voix reconnue suffit pour accéder au profil'
          : 'Confirmation par la caméra et réglages avancés du foyer'
      }
    >
      <div id="voice-enrollment" className="min-w-0 space-y-4">
        {!state.profiles.length && reason && (
          <VoiceHelp state={state} status={status} reason={reason} />
        )}
        {state.profiles.length > 0 && !voice.ready && (
          <p className="text-sm text-muted-foreground">{reason}</p>
        )}
        {(voice.ready || voice.voices.length > 0) && (
          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="voice-camera-confirms">La voix ouvre, la caméra confirme</Label>
              <p className="text-xs text-muted-foreground" id="voice-camera-confirms-detail">
                Par défaut, une voix reconnue donne accès au profil et aux rappels. Un
                enregistrement peut imiter la personne. Activez cette option pour attendre son
                visage avant de partager ses données personnelles. Sur le miroir, les souvenirs
                exigent toujours un seul visage reconnu.{' '}
                {isSessionActive(state)
                  ? 'Terminez la conversation pour modifier cette option.'
                  : 'Ce choix s’applique dès la prochaine conversation.'}
              </p>
            </div>
            <Switch
              id="voice-camera-confirms"
              aria-describedby="voice-camera-confirms-detail"
              checked={voice.cameraConfirms}
              disabled={isSessionActive(state)}
              onCheckedChange={(cameraConfirms) =>
                void run(
                  cameraConfirms
                    ? 'La caméra confirmera le visage avant les données personnelles.'
                    : 'La voix seule suffit de nouveau.',
                  () => api.setVoiceSettings(voice.threshold, voice.margin, cameraConfirms),
                )
              }
            />
          </div>
        )}

        {voice.ready && (
          <Fold summary="Réglages avancés" hint="Scores et seuils de reconnaissance">
            {voice.history.length > 0 && (
              <div className="space-y-2 overflow-x-auto">
                <p className="text-sm font-medium">Dernières identifications</p>
                <table className="w-full text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      <th className="font-normal">Quand</th>
                      <th className="font-normal">Sur</th>
                      <th className="font-normal">Reconnu</th>
                      <th className="font-normal">Plus proche</th>
                      <th className="font-normal">Score</th>
                      <th className="font-normal">Second</th>
                    </tr>
                  </thead>
                  <tbody>
                    {voice.history.map((entry) => (
                      <tr key={entry.at + entry.source}>
                        <td>{new Date(entry.at).toLocaleTimeString('fr-CA')}</td>
                        <td>{entry.source === 'wake' ? '« Cornelius »' : 'demande'}</td>
                        <td>{entry.profileId ? name(entry.profileId) : 'personne'}</td>
                        <td>{name(entry.closestProfileId)}</td>
                        <td>{entry.score.toFixed(2)}</td>
                        <td>{entry.second.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (valid)
                  void run('Seuil de la voix enregistré.', () =>
                    api.setVoiceSettings(score, gap, voice.cameraConfirms),
                  );
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="voice-threshold">
                  Seuil (0,20 à 0,90 ; − 0,10 sur « Cornelius »)
                </Label>
                <Input
                  id="voice-threshold"
                  className="w-28"
                  inputMode="decimal"
                  value={threshold}
                  onChange={(event) => setThreshold(event.target.value.replace(',', '.'))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="voice-margin">Écart avec le second</Label>
                <Input
                  id="voice-margin"
                  className="w-28"
                  inputMode="decimal"
                  value={margin}
                  onChange={(event) => setMargin(event.target.value.replace(',', '.'))}
                />
              </div>
              <Button size="sm" variant="outline" type="submit" disabled={!valid}>
                Enregistrer
              </Button>
            </form>
            {!valid && (
              <p className="text-sm text-warning">
                Indiquez un seuil de 0,20 à 0,90 et un écart de 0 à 0,50.
              </p>
            )}
          </Fold>
        )}
      </div>
    </CollapsibleSection>
  );
}
