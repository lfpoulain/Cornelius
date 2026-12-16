import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { DevicesStatus, MirrorState } from '../../../shared/types';
import {
  cameraWatchesInStandby,
  currentOpening,
  voiceOrFaceOpening,
  type Opening,
  type OpeningAudience,
  type OpeningTrigger,
} from '../../../shared/opening';
import { api } from '../../api';
import type { RunAction } from './types';
import { ChoiceGroup } from '../ui/choice-card';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';

const triggers: { value: OpeningTrigger; label: string; description: string }[] = [
  {
    value: 'presence',
    label: 'La présence',
    description: 'Dès qu’une personne s’arrête devant le miroir.',
  },
  {
    value: 'gaze',
    label: 'Le regard',
    description: 'Quand une personne regarde franchement le miroir. Le plus discret.',
  },
  {
    value: 'voice',
    label: '« Cornelius »',
    description: 'Dites son nom. Aucune voix à enregistrer pour qu’il entende ce mot.',
  },
];

const audiences: { value: OpeningAudience; label: string; camera: string; voice: string }[] = [
  {
    value: 'everyone',
    label: 'Tout le monde',
    camera: 'Membre du foyer ou visiteur.',
    voice: 'Toute personne qui dit « Cornelius ».',
  },
  {
    value: 'members',
    label: 'Les membres du foyer',
    camera: 'Seulement une personne reconnue par la caméra.',
    voice: 'Il faut être reconnu devant le miroir en disant « Cornelius ».',
  },
];

function summary(opening: Opening): string {
  const members = opening.audience === 'members';
  if (opening.trigger === 'presence')
    return members
      ? 'Cornelius attend de reconnaître un membre du foyer devant le miroir.'
      : 'Cornelius parle à toute personne qui s’arrête devant le miroir.';
  if (opening.trigger === 'gaze')
    return members
      ? 'Cornelius répond quand un membre du foyer reconnu regarde le miroir.'
      : 'Cornelius répond quand quelqu’un regarde le miroir.';
  if (voiceOrFaceOpening(opening))
    return 'Une voix mémorisée ouvre la conversation. Sinon, la caméra cherche un visage du foyer après « Cornelius ».';
  if (members)
    return '« Cornelius » ouvre la conversation seulement si un membre du foyer est reconnu devant le miroir.';
  if (opening.cameraOnWake && !opening.recognizeVoice)
    return '« Cornelius » ouvre la conversation pour tout le monde.';
  return opening.recognizeVoice
    ? '« Cornelius » ouvre la conversation pour tout le monde. La caméra cherche qui parle.'
    : '« Cornelius » ouvre la conversation pour tout le monde, sans caméra en veille.';
}

function cameraLine(opening: Opening, confirms: boolean): string {
  if (opening.trigger === 'voice' && opening.cameraOnWake)
    return 'Caméra en veille : éteinte. Elle s’allume après le mot d’appel.';
  if (!cameraWatchesInStandby(opening) && confirms)
    return 'Caméra en veille : éteinte. Elle peut ensuite confirmer le visage ou servir à la vision locale.';
  if (cameraWatchesInStandby(opening))
    return opening.trigger === 'voice'
      ? 'Caméra en veille : allumée, pour savoir qui dit « Cornelius ».'
      : 'Caméra en veille : allumée.';
  return 'Caméra en veille : éteinte, et pendant la conversation seulement pour la vision locale.';
}

export interface OpeningWarning {
  text: string;
  /** Rubrique où agir, dans l’adresse de l’administration. */
  link: { href: string; label: string };
}

/**
 * Ce qui empêche l’ouverture choisie de fonctionner aujourd’hui. `perception` : le service
 * caméra est connecté (inconnu sur un ancien serveur) ; `enrolledFaces` : null tant que le
 * nombre de visages mémorisés n’est pas connu.
 */
export function openingWarnings(
  opening: Opening,
  context: {
    perception: boolean | undefined;
    wakeWordReady: boolean;
    enrolledFaces: number | null;
    voiceReady?: boolean;
    wakeDetail?: string | null;
  },
): OpeningWarning[] {
  const warnings: OpeningWarning[] = [];
  const start = { href: '#start', label: 'Voir la mise en route' };
  const voice = opening.trigger === 'voice';
  if (context.perception === false)
    warnings.push({
      text: voice
        ? 'L’écoute locale est arrêtée. Relancez Cornelius sur l’ordinateur du miroir.'
        : 'Le service caméra n’est pas lancé : ce choix ne peut pas fonctionner pour l’instant.',
      link: start,
    });
  else if (voice && !context.wakeWordReady)
    warnings.push({
      text: context.wakeDetail || 'Le mot « Cornelius » n’est pas encore prêt sur cet ordinateur.',
      link: start,
    });
  if (voice && opening.audience === 'members') {
    if (context.enrolledFaces === 0 && !context.voiceReady)
      warnings.push({
        text: 'Mémorisez une voix ou un visage pour réserver l’ouverture aux membres.',
        link: { href: '#profiles', label: 'Configurer le foyer' },
      });
  } else if (opening.audience === 'members' && context.enrolledFaces === 0)
    warnings.push({
      text: 'Aucun visage n’est encore mémorisé : personne ne pourra ouvrir la conversation.',
      link: { href: '#profiles', label: 'Enregistrer un visage' },
    });
  return warnings;
}

export function SessionMode({
  state,
  status,
  run,
}: {
  state: MirrorState;
  /** État des périphériques (null tant qu’il n’est pas reçu), pour les visages mémorisés. */
  status: DevicesStatus | null;
  run: RunAction;
}) {
  const saved = currentOpening(state);
  // Dernière ouverture demandée, affichée tant que le serveur ne l’a pas confirmée : un second
  // choix rapide part de celle-ci, pas de l’état encore en retard d’un choix.
  const [requested, setRequested] = useState<Opening | null>(null);
  const savedKey = JSON.stringify(saved);
  useEffect(() => {
    setRequested((value) => (value && JSON.stringify(value) === savedKey ? null : value));
  }, [savedKey]);
  const opening = requested ?? saved;
  const voice = opening.trigger === 'voice';
  const speaker = status?.perception.voice;
  const voiceReady = !!speaker?.ready && speaker.voices.length > 0;
  const warnings = openingWarnings(opening, {
    wakeDetail: state.wakeWord.detail,
    voiceReady,
    perception: status?.perception.connected ?? state.setup?.perception,
    wakeWordReady: state.wakeWord.ready,
    enrolledFaces: typeof status?.enrolledFaces === 'number' ? status.enrolledFaces : null,
  });
  const save = async (next: Partial<Opening>) => {
    const value = { ...opening, ...next };
    // Quand cette option est désactivée, le serveur omet le champ.
    if (!value.cameraOnWake) delete value.cameraOnWake;
    setRequested(value);
    const ok = await run('Ouverture enregistrée.', () => api.opening(value), { payload: value });
    if (!ok) setRequested((current) => (current === value ? null : current));
    return ok;
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ouverture de la conversation</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <ChoiceGroup
          legend="Ce qui l’ouvre"
          value={opening.trigger}
          options={triggers}
          onValueChange={(trigger) => save({ trigger })}
        />
        <ChoiceGroup
          legend="Qui peut l’ouvrir"
          value={opening.audience}
          options={audiences.map((entry) => ({
            value: entry.value,
            label: entry.label,
            description:
              voice && opening.cameraOnWake && entry.value === 'members'
                ? 'Une voix mémorisée ou un visage reconnu après le mot d’appel.'
                : voice
                  ? entry.voice
                  : entry.camera,
          }))}
          onValueChange={(audience) => save({ audience })}
        />
        {voice && opening.audience === 'everyone' && (
          <label className="admin-mode-option admin-wake-option">
            <input
              type="checkbox"
              aria-label="Reconnaître la personne pendant la conversation"
              aria-describedby="opening-recognize-detail"
              checked={opening.recognizeVoice}
              onChange={(event) => void save({ recognizeVoice: event.target.checked })}
            />
            <span className="admin-mode-card">
              <span className="admin-mode-top">
                <strong>Reconnaître la personne pendant la conversation</strong>
                <span className="admin-checkbox" aria-hidden="true" />
              </span>
              <span className="admin-mode-detail" id="opening-recognize-detail">
                Si la caméra reconnaît un seul visage dans les premières secondes, Cornelius utilise
                le profil de cette personne.
              </span>
            </span>
          </label>
        )}
        {voice && (
          <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="camera-on-wake">
                Allumer la caméra seulement quand Cornelius entend son nom
              </Label>
              <p className="text-xs text-muted-foreground" id="camera-on-wake-detail">
                {opening.audience === 'members'
                  ? 'Avec cette option, une voix mémorisée suffit pour ouvrir la conversation. Si la voix est inconnue, Cornelius cherche un visage du foyer après le mot d’appel.'
                  : opening.recognizeVoice
                    ? 'Activez cette option pour attendre le mot d’appel avant de chercher un visage. Sinon, la caméra reste allumée en veille.'
                    : 'Sans cette option, la caméra reste éteinte sauf si la vision ou la confirmation par le visage en a besoin.'}
              </p>
            </div>
            <Switch
              id="camera-on-wake"
              aria-describedby="camera-on-wake-detail"
              checked={opening.cameraOnWake === true}
              onCheckedChange={(cameraOnWake) => void save({ cameraOnWake })}
            />
          </div>
        )}
        <div className="admin-opening-summary" role="status">
          <strong>{summary(opening)}</strong>
          <span>{cameraLine(opening, !!speaker?.cameraConfirms && voiceReady)}</span>
          {voice && state.wakeWord.ready && <span>Mot « Cornelius » prêt sur cet ordinateur.</span>}
        </div>
        {voice && (
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>
              {voiceReady
                ? speaker?.cameraConfirms
                  ? 'La voix propose un profil. Le visage confirme l’accès aux données personnelles.'
                  : 'La voix peut retrouver un profil. Un enregistrement peut imiter la personne.'
                : 'Pour un premier essai, choisissez « Tout le monde » et dites « Cornelius ». Reconnaître qui parle est facultatif.'}
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-primary underline underline-offset-4">
              <a href="#audio">Vérifier le micro et le mot d’appel</a>
              <a href="#profiles">Reconnaissance de la voix</a>
            </div>
          </div>
        )}
        {warnings.length > 0 && (
          <ul className="space-y-2" aria-label="Ce qui empêche cette ouverture">
            {warnings.map((warning) => (
              <li
                key={warning.text}
                className="flex items-start gap-2.5 rounded-lg border border-[#e8bc8866] bg-[#2a2519] px-3.5 py-3 text-sm text-[#f3d7b0]"
              >
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  {warning.text}{' '}
                  <a className="font-medium underline underline-offset-2" href={warning.link.href}>
                    {warning.link.label}
                  </a>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
