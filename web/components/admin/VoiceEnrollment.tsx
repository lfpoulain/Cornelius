import { useEffect, useState } from 'react';
import { Check, CircleAlert, Mic, RotateCcw, Trash2 } from 'lucide-react';
import type { DevicesStatus, MirrorState } from '../../../shared/types';
import { api } from '../../api';
import type { RunAction } from './types';
import { formatWhen, isSessionActive, parseDecimal, plural } from './format';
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

/** Le raccourci de création montre le bouton concerné ou les prérequis, sans lancer la lecture. */
export function showVoiceEnrollment(profileId: string) {
  const section = document.getElementById('voice-enrollment')?.closest('details');
  if (!section) return;
  section.open = true;
  const button = document.getElementById('voice-enroll-' + profileId);
  const target = button?.matches(':enabled') ? button : section.querySelector('summary');
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'center' });
}

/** Reconnaissance du locuteur : chaque personne lit le texte devant le miroir. */
export function VoiceEnrollment({
  state,
  status,
  run,
}: {
  state: MirrorState;
  status: DevicesStatus | null;
  run: RunAction;
}) {
  const voice = status?.perception.voice;
  const [threshold, setThreshold] = useState('');
  const [margin, setMargin] = useState('');
  const [forgetting, setForgetting] = useState<string | null>(null);
  useEffect(() => {
    if (voice) {
      setThreshold(String(voice.threshold));
      setMargin(String(voice.margin));
    }
  }, [voice?.threshold, voice?.margin]);
  if (!voice) return null; // Serveur sans la reconnaissance de la voix.
  const reason = !status?.perception.connected
    ? 'Relancez Cornelius pour rétablir l’écoute locale.'
    : !voice.ready
      ? (voice.detail ?? 'Chargement de la reconnaissance vocale…')
      : !state.wakeWord.enabled
        ? 'Dans « Quand il écoute », choisissez « Cornelius » pour que le micro écoute le mot d’appel.'
        : !state.wakeWord.ready
          ? state.wakeWord.detail || 'Terminez l’installation du mot d’appel dans Mise en route.'
          : state.openaiBlocked
            ? 'L’écoute est suspendue pendant le blocage des services IA.'
            : !state.browserConnected || !state.browserAudioReady
              ? 'Ouvrez le miroir et touchez « Activer la voix » pour autoriser son micro.'
              : isSessionActive(state)
                ? 'Attendez la fin de la conversation avant de mémoriser une voix.'
                : !state.profiles.length
                  ? 'Ajoutez d’abord une personne au foyer.'
                  : null;
  const score = parseDecimal(threshold);
  const gap = parseDecimal(margin);
  const valid =
    score !== null && score >= 0.2 && score <= 0.9 && gap !== null && gap >= 0 && gap <= 0.5;
  const name = (id: string | null) =>
    (id && state.profiles.find((profile) => profile.id === id)?.name) || '—';
  const enrolling = voice.enrollment;
  const result = !enrolling ? voice.result : null;
  // « Cornelius » encore attendus : la lecture continue après les 20 s de parole sans eux.
  const missingWakes = enrolling
    ? Math.max(0, (enrolling.requiredWakes ?? 0) - (enrolling.wakes ?? 0))
    : 0;
  const enrolled = new Map(voice.voices.map((entry) => [entry.profileId, entry]));

  return (
    <CollapsibleSection
      title="Reconnaissance de la voix"
      icon={Mic}
      defaultOpen={!!enrolling}
      description={
        voice.voices.length
          ? plural(voice.voices.length, 'voix mémorisée', 'voix mémorisées') +
            (voice.cameraConfirms ? ' · confirmation par le visage' : ' · voix seule')
          : 'Facultatif · pour savoir qui dit « Cornelius »'
      }
    >
      <div id="voice-enrollment" className="min-w-0 space-y-4">
        <p className="text-sm text-muted-foreground">
          Lisez un court texte pour que Cornelius reconnaisse votre voix au réveil. L’empreinte
          reste sur cet ordinateur. Une fois la conversation ouverte, le micro peut aussi capter les
          personnes autour de vous.
        </p>
        {reason && !enrolling && (
          <Alert role="status">
            <AlertDescription className="min-w-0 wrap-anywhere">
              <p>{reason}</p>
              {(!status?.perception.connected ||
                (voice.ready &&
                  (!state.wakeWord.enabled ||
                    !state.wakeWord.ready ||
                    state.openaiBlocked ||
                    !state.browserConnected ||
                    !state.browserAudioReady))) && (
                <a
                  className="underline underline-offset-4"
                  href={
                    status?.perception.connected && !state.wakeWord.enabled ? '#voice' : '#start'
                  }
                >
                  {status?.perception.connected && !state.wakeWord.enabled
                    ? 'Quand il écoute'
                    : 'Voir la mise en route'}
                </a>
              )}
            </AlertDescription>
          </Alert>
        )}
        {enrolling && (
          <div className="space-y-3 rounded-lg border p-4" aria-live="polite">
            <p className="font-medium">
              {name(enrolling.profileId)}, lisez ce texte à voix haute, à votre rythme, près du
              miroir :
            </p>
            <blockquote className="space-y-1 border-l-4 pl-4 text-lg leading-relaxed">
              {READING.map((line) => (
                <p key={line}>{line.replace('{name}', name(enrolling.profileId))}</p>
              ))}
            </blockquote>
            <p className="text-sm text-muted-foreground">
              Parole entendue : {Math.min(enrolling.speechSeconds, enrolling.requiredSeconds)} s sur{' '}
              {enrolling.requiredSeconds} s
              {enrolling.requiredWakes
                ? ` · « Cornelius » entendus : ${Math.min(enrolling.wakes ?? 0, enrolling.requiredWakes)} sur ${enrolling.requiredWakes}`
                : ''}
              .{' '}
              {missingWakes > 0 && enrolling.speechSeconds >= enrolling.requiredSeconds
                ? `Assez de parole : dites encore « Cornelius »${missingWakes > 1 ? ` (${missingWakes} fois)` : ''}, seul, près du miroir, ou continuez à relire le texte.`
                : 'Relisez le texte si la barre n’est pas pleine.'}
            </p>
            {/* Pleine seulement quand les deux conditions sont remplies : parole et « Cornelius ». */}
            <progress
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
        )}

        {result && state.profiles.some((profile) => profile.id === result.profileId) && (
          <Alert role="status">
            <AlertDescription>
              <p className="flex items-start gap-2">
                {result.ok ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                )}
                {name(result.profileId)} : {result.message}
                {result.ok && ' Dites « Cornelius » pour vérifier qu’elle est bien reconnue.'}
              </p>
            </AlertDescription>
          </Alert>
        )}

        {(voice.ready || enrolled.size > 0) && state.profiles.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {state.profiles.map((profile) => {
              const entry = enrolled.get(profile.id);
              return (
                <li key={profile.id} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="min-w-32 font-medium">{profile.name}</span>
                  <span className="flex-1 text-sm text-muted-foreground">
                    {entry
                      ? `Voix mémorisée ${formatWhen(entry.enrolledAt)} (${entry.templates} empreintes)`
                      : 'Aucune voix mémorisée'}
                  </span>
                  {entry ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!!reason || !!enrolling}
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
                        disabled={enrolling?.profileId === profile.id}
                        aria-label={'Oublier la voix de ' + profile.name}
                        onClick={() => setForgetting(profile.id)}
                      >
                        <Trash2 />
                        Oublier
                      </Button>
                    </div>
                  ) : (
                    <Button
                      id={'voice-enroll-' + profile.id}
                      size="sm"
                      disabled={!!reason || !!enrolling}
                      aria-label={'Mémoriser la voix de ' + profile.name}
                      onClick={() =>
                        void run('Lecture du texte lancée.', () => api.enrollVoice(profile.id))
                      }
                    >
                      <Mic />
                      Mémoriser la voix
                    </Button>
                  )}
                  {forgetting === profile.id && (
                    <ConfirmAction
                      message={`Oublier la voix de ${profile.name} ? Cornelius ne la reconnaîtra plus avant une nouvelle lecture du texte.`}
                      confirmLabel="Oublier la voix"
                      onCancel={() => setForgetting(null)}
                      onConfirm={() => {
                        void run('Voix oubliée.', () => api.forgetVoice(profile.id)).then(() =>
                          setForgetting(null),
                        );
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {(voice.ready || enrolled.size > 0) && (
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
