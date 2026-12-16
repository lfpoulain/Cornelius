import { useState } from 'react';
import {
  Check,
  CircleAlert,
  Plus,
  RotateCcw,
  ScanFace,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import type { DevicesStatus, EnrollmentMode, Profile } from '../../../shared/types';
import { api, request } from '../../api';
import type { RunAction } from './types';
import { formatWhen, plural } from './format';
import { ConfirmAction } from './shared';
import { useCameraPreview } from './useCameraPreview';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription } from '../ui/alert';

const STEPS = [
  { title: 'De face', detail: 'Regardez la caméra, visage bien éclairé.' },
  { title: 'Un côté', detail: 'Tournez légèrement la tête, sans quitter le cadre.' },
  { title: 'L’autre côté', detail: 'Tournez légèrement la tête de l’autre côté.' },
  { title: 'Vers le haut', detail: 'Levez légèrement le menton, en regardant la caméra.' },
  { title: 'Vers le bas', detail: 'Baissez légèrement le menton, en regardant la caméra.' },
];
const PROMPTS = new Set([
  'Regardez la caméra de face.',
  'Tournez légèrement la tête vers un côté.',
  'Tournez légèrement la tête vers l’autre côté.',
  'Levez légèrement le menton.',
  'Baissez légèrement le menton.',
]);

/** Lien vers la ligne du visage d’une personne, depuis une autre rubrique. */
export function faceHref(profileId: string): string {
  return '#profiles/visage-' + encodeURIComponent(profileId);
}

export function FaceAdvice({
  profiles,
  status,
  onOpenCamera,
}: {
  profiles: Profile[];
  status: DevicesStatus | null;
  onOpenCamera: () => void;
}) {
  const name = (id: string) => profiles.find((profile) => profile.id === id)?.name ?? '';
  return (
    <>
      {(status?.perception.lookalikes ?? []).map((pair) => (
        // Un conseil durable, pas une alerte : rien à annoncer à l’affichage de la page.
        <Alert key={pair.profileIds.join(':')} role="note">
          <AlertDescription className="gap-1.5">
            <p className="flex items-center gap-2 font-medium text-foreground">
              <Users className="size-4 shrink-0 text-warning" aria-hidden="true" />
              {name(pair.profileIds[0])} et {name(pair.profileIds[1])} se ressemblent pour la caméra
            </p>
            <p>
              Cornelius exige un écart de score plus net entre eux. Si l’un est encore pris pour
              l’autre, complétez les deux visages dans un autre éclairage (soir, lunettes…), puis
              passez d’un cran vers « Stricte ».
            </p>
            <div>
              <Button size="sm" variant="outline" onClick={onOpenCamera}>
                <SlidersHorizontal />
                Régler l’exigence
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ))}
    </>
  );
}

export function FaceEnrollment({
  profile,
  status,
  run,
  highlighted,
}: {
  profile: Profile;
  status: DevicesStatus | null;
  run: RunAction;
  highlighted: boolean;
}) {
  const perception = status?.perception;
  const enrolling = perception?.enrollingProfileId ?? null;
  const [forgetting, setForgetting] = useState(false);
  const enrolled = !!perception?.enrolledProfileIds.includes(profile.id);
  const face = perception?.faces?.find((entry) => entry.profileId === profile.id);
  const result = perception?.enrollmentResult;
  const ended = !enrolling && result?.profileId === profile.id ? result : null;
  const unavailable = !perception
    ? 'Vérification de la caméra…'
    : !perception.connected
      ? 'Le service caméra est arrêté. Relancez Cornelius pour mémoriser un visage.'
      : null;
  const blocked = !!unavailable || !!enrolling || !!perception?.voice?.enrollment;
  const enroll = (mode: EnrollmentMode) =>
    void run(
      mode === 'add' ? 'Complément du visage lancé.' : 'Enregistrement du visage lancé.',
      async () => {
        // En veille vocale, la caméra ne se réveille qu’à la demande de la personne.
        // Le serveur refuse une inscription tant que la caméra est suspendue.
        if (perception?.camera.suspended)
          await request('/api/admin/camera/hold', { method: 'POST' });
        return api.enrollFace(profile.id, mode);
      },
    );
  const testLink = (
    <Button asChild size="sm" variant="outline">
      <a href="#camera/test">
        <ScanFace />
        Tester la reconnaissance
      </a>
    </Button>
  );
  if (enrolling === profile.id && perception)
    return (
      <EnrollmentGuide
        name={profile.name}
        existing={enrolled}
        mode={perception.enrollmentMode ?? 'replace'}
        progress={perception.enrollmentProgress ?? null}
        onCancel={() => void run('Enregistrement annulé.', () => api.cancelEnrollment())}
      />
    );
  return (
    <section
      id={'face-' + profile.id}
      aria-label={'Visage de ' + profile.name}
      data-highlighted={highlighted}
      className="profile-recognition scroll-mt-24 transition-shadow data-[highlighted=true]:ring-2 data-[highlighted=true]:ring-primary/60"
    >
      <h3>
        <ScanFace aria-hidden="true" />
        Visage
      </h3>
      <p className="text-sm">
        {enrolled
          ? 'Visage mémorisé' +
            (face ? ' · ' + plural(face.views, 'vue') + ' · ' + formatWhen(face.enrolledAt) : '')
          : 'Pour que la caméra vous reconnaisse, placez-vous seul devant le miroir et suivez les cinq positions.'}
      </p>
      <p className="text-xs text-muted-foreground">
        {enrolled
          ? 'Complétez avec des lunettes ou un autre éclairage. « Refaire » remplacera les vues existantes.'
          : 'Seules les empreintes du visage restent sur cet ordinateur. Aucune photo n’est conservée.'}
      </p>
      {unavailable && (
        <p role="status" id={'face-blocked-' + profile.id} className="text-sm text-warning">
          {unavailable}
        </p>
      )}
      {ended?.outcome === 'saved' && enrolled && (
        <Alert role="status">
          <AlertDescription className="gap-3">
            <p>
              <Check className="mr-1.5 inline size-4 text-primary" aria-hidden="true" />
              Visage de {profile.name} mémorisé. Vérifiez qu’il est bien reconnu, et pas confondu
              avec quelqu’un d’autre.
            </p>
            {testLink}
          </AlertDescription>
        </Alert>
      )}

      {(ended?.outcome === 'expired' || ended?.outcome === 'rejected') && (
        <Alert role="status">
          <AlertDescription className="gap-3">
            <p className="flex items-start gap-2 font-medium text-foreground">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              Visage de {profile.name} non enregistré
            </p>
            <p>
              {ended.message}
              {enrolled && ' Le visage déjà mémorisé reste actif.'}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={blocked}
              onClick={() => enroll(enrolled ? ended.mode : 'replace')}
            >
              <RotateCcw />
              Réessayer
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        {enrolled ? (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={blocked}
              aria-describedby={unavailable ? 'face-blocked-' + profile.id : undefined}
              aria-label={'Compléter le visage de ' + profile.name}
              title="Ajoute des vues prises dans un autre éclairage ou avec des lunettes."
              onClick={() => enroll('add')}
            >
              <Plus />
              Compléter
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={blocked}
              aria-describedby={unavailable ? 'face-blocked-' + profile.id : undefined}
              aria-label={'Refaire le visage de ' + profile.name}
              title="Remplace toutes les vues par un nouvel enregistrement."
              onClick={() => enroll('replace')}
            >
              <RotateCcw />
              Refaire
            </Button>
            <Button
              size="sm"
              variant="danger-outline"
              aria-label={'Oublier le visage de ' + profile.name}
              onClick={() => setForgetting(true)}
            >
              <Trash2 />
              Oublier
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            disabled={blocked}
            aria-describedby={unavailable ? 'face-blocked-' + profile.id : undefined}
            aria-label={'Mémoriser le visage de ' + profile.name}
            onClick={() => enroll('replace')}
          >
            Mémoriser le visage
          </Button>
        )}
        {enrolled && ended?.outcome !== 'saved' && testLink}
      </div>
      {forgetting && (
        <ConfirmAction
          message={`Oublier le visage de ${profile.name} ? Cornelius ne le reconnaîtra plus avant un nouvel enregistrement.`}
          confirmLabel="Oublier le visage"
          onCancel={() => setForgetting(false)}
          onConfirm={() => {
            void run('Visage oublié.', () => api.forgetFace(profile.id)).then(() =>
              setForgetting(false),
            );
          }}
        />
      )}
    </section>
  );
}

function EnrollmentGuide({
  name,
  existing,
  mode,
  progress,
  onCancel,
}: {
  name: string;
  existing: boolean;
  mode: 'replace' | 'add';
  progress: NonNullable<DevicesStatus['perception']['enrollmentProgress']> | null;
  onCancel: () => void;
}) {
  const { frame, error } = useCameraPreview(true);
  const step = progress?.step ?? 0;
  const total = progress?.total ?? 6;
  const collected = progress?.collected ?? 0;
  const message = progress?.message ?? 'Regardez la caméra de face.';
  // Un message qui n’est pas la consigne de l’étape signale ce qui bloque.
  const problem = !PROMPTS.has(message);
  // Toujours dans le même ordre : le haut, puis le bas.
  const steps = STEPS;
  return (
    <section className="admin-enroll" aria-label={'Enregistrement du visage de ' + name}>
      <div className="admin-enroll-preview">
        {frame ? (
          <img src={frame} alt="Aperçu en direct de la caméra du miroir" />
        ) : (
          <p role="status">{error ?? 'Connexion à la caméra…'}</p>
        )}
        <span className="admin-enroll-oval" aria-hidden="true" />
      </div>
      <div className="admin-enroll-steps">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium">
            {mode === 'add' ? 'Complément' : 'Enregistrement'} du visage de {name}
          </p>
          <Badge variant="outline">
            Étape {Math.min(step + 1, STEPS.length)} sur {STEPS.length}
          </Badge>
        </div>
        <ol>
          {steps.map((entry, index) => (
            <li
              key={entry.title}
              data-state={index < step ? 'done' : index === step ? 'current' : 'todo'}
            >
              <span className="admin-enroll-marker" aria-hidden="true">
                {index < step ? <Check className="size-3.5" /> : index + 1}
              </span>
              <span>
                <strong>{entry.title}</strong>
                {index === step && <span className="block text-xs">{entry.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
        <div className="space-y-2">
          <progress
            aria-label="Progression de l’étape"
            className="w-full"
            max={total}
            value={collected}
          />
          <p
            className={
              'flex items-start gap-2 text-sm ' + (problem ? 'text-warning' : 'text-foreground')
            }
            role="status"
          >
            {problem && <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
            {message}
          </p>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Seul devant le miroir, à votre distance habituelle, lumière de face.
          {mode === 'add'
            ? ' Les vues déjà mémorisées sont conservées.'
            : existing && ' L’ancien visage reste actif jusqu’à la fin des cinq étapes.'}
        </p>
        <div>
          <Button variant="outline" size="sm" onClick={onCancel}>
            Annuler l’enregistrement
          </Button>
        </div>
      </div>
    </section>
  );
}
