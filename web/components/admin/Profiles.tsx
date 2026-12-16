import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { ChevronDown, Mic, Plus, ScanFace, UserRound } from 'lucide-react';
import type { DevicesStatus, MirrorState, Profile } from '../../../shared/types';
import { duplicateNameMessage, sameNameProfile } from '../../../shared/profile-names';
import { api } from '../../api';
import type { RunAction } from './types';
import { plural } from './format';
import { Field } from './shared';
import { UnsavedChangesContext, usePersonDrafts, useUnsavedChanges } from './unsaved';
import { FaceAdvice, FaceEnrollment, faceHref } from './FaceEnrollment';
import { VoiceEnrollment, VoiceRecognitionSettings } from './VoiceEnrollment';
import { personHref } from './person-links';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Alert, AlertDescription } from '../ui/alert';

type ProfilesProps = {
  state: MirrorState;
  status: DevicesStatus | null;
  run: RunAction;
  onOpenCamera: () => void;
};

function HouseholdLink() {
  return (
    <Button asChild size="sm" variant="ghost">
      <a href="#personality">Personnaliser Cornelius pour le foyer</a>
    </Button>
  );
}

function NewProfile({
  profiles,
  run,
  recording,
  confirmChange,
  onCreated,
}: {
  profiles: Profile[];
  run: RunAction;
  recording: boolean;
  confirmChange: () => boolean;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [memory, setMemory] = useState(true);
  const duplicate = sameNameProfile(profiles, name);
  async function add(event: FormEvent) {
    event.preventDefault();
    if (duplicate || recording || !confirmChange()) return;
    const result: { profile?: Profile } = {};
    const ok = await run('Profil créé.', async () => {
      result.profile = await api.addProfile(name.trim(), memory);
    });
    if (!ok) return;
    setName('');
    setMemory(true);
    if (result.profile) onCreated(result.profile.id);
  }
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle>Une nouvelle personne</CardTitle>
        <CardDescription>Un prénom suffit. Le visage et la voix sont facultatifs.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form className="space-y-3" onSubmit={(event) => void add(event)}>
          <div className="profile-add">
            <Field id="new-profile" label="Prénom ou nom d’affichage">
              <Input
                id="new-profile"
                autoComplete="off"
                maxLength={80}
                required
                value={name}
                aria-invalid={!!duplicate}
                aria-describedby={duplicate ? 'new-profile-duplicate' : undefined}
                onChange={(event) => setName(event.target.value)}
                placeholder="Par exemple, Camille"
              />
              {duplicate && (
                <p id="new-profile-duplicate" className="text-xs leading-relaxed text-warning">
                  {duplicateNameMessage(duplicate.name, name)}
                </p>
              )}
            </Field>
            <Button disabled={recording || !name.trim() || !!duplicate} type="submit">
              <Plus />
              Ajouter au foyer
            </Button>
          </div>
          <label className="flex items-start gap-3 text-sm leading-relaxed">
            <input
              type="checkbox"
              className="mt-1 shrink-0"
              checked={memory}
              onChange={(event) => setMemory(event.target.checked)}
            />
            <span>
              Laisser Cornelius retenir des souvenirs pour cette personne
              <span className="block text-xs text-muted-foreground">
                Le fournisseur de mémoire choisi les extrait après la conversation. Vous pouvez
                changer ce choix dans Mémoire.
              </span>
            </span>
          </label>
        </form>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Le prénom est enregistré sur cet ordinateur. Quand Cornelius reconnaît la personne, il le
          transmet au fournisseur vocal choisi pour l’appeler par son prénom.
        </p>
        {!profiles.length && <HouseholdLink />}
      </CardContent>
    </Card>
  );
}

export function Profiles({ state, status, run, onOpenCamera }: ProfilesProps) {
  const profiles = state.profiles;
  const perception = status?.perception;
  const faceId = perception?.enrollingProfileId;
  const voiceId = perception?.voice?.enrollment?.profileId;
  const recording = faceId || voiceId;
  const { register, confirmChange } = usePersonDrafts();
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const active =
    recording || (selected === undefined && profiles.length === 1 ? profiles[0]?.id : selected);

  const [faceTarget, setFaceTarget] = useState(() => location.hash);
  useEffect(() => {
    const follow = () => setFaceTarget(location.hash);
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
  // Un lien vers un visage ouvre sa fiche, sans activer la caméra.
  useEffect(() => {
    if (!faceTarget) return;
    const match = profiles.find((p) => faceHref(p.id) === faceTarget);
    if (!match) return;
    setFaceTarget('');
    if (!recording && confirmChange()) {
      setSelected(match.id);
      setHighlighted(match.id);
    }
  }, [faceTarget, confirmChange, profiles, recording]);

  useEffect(() => {
    if (!highlighted) return;
    const target = document.getElementById('face-' + highlighted);
    target?.scrollIntoView({ block: 'center' });
    target
      ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
      ?.focus({ preventScroll: true });
    const timer = setTimeout(() => setHighlighted(null), 4000);
    return () => clearTimeout(timer);
  }, [highlighted]);

  useEffect(() => {
    if (!recording) return;
    setSelected(recording);
    document.getElementById('profile-' + recording)?.scrollIntoView({ block: 'start' });
  }, [recording]);

  const [created, setCreated] = useState<string | null>(null);
  useEffect(() => {
    if (!created) return;
    const row = document.getElementById('profile-' + created);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.querySelector('button')?.focus({ preventScroll: true });
      setCreated(null);
    }
  }, [created, profiles]);
  return (
    <div className="space-y-5">
      <NewProfile
        profiles={profiles}
        run={run}
        recording={!!recording}
        confirmChange={confirmChange}
        onCreated={(id) => {
          setSelected(id);
          setCreated(id);
          setHighlighted(null);
        }}
      />
      {profiles.length > 0 && (
        <Card id="face-enrollment" className="shadow-none">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>
                {plural(profiles.length, 'profil enregistré', 'profils enregistrés')}
              </CardTitle>
              <HouseholdLink />
            </div>
            <CardDescription>
              Ouvrez une fiche pour gérer la reconnaissance, le style et la mémoire.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <FaceAdvice profiles={profiles} status={status} onOpenCamera={onOpenCamera} />
            <UnsavedChangesContext.Provider value={register}>
              {profiles.map((profile) => {
                const { id } = profile;
                const expanded = active === id;
                return (
                  <div
                    key={id}
                    id={'profile-' + id}
                    className="profile-row scroll-mt-24"
                    data-open={expanded}
                  >
                    <ProfileSummary
                      profile={profile}
                      perception={perception}
                      expanded={expanded}
                      onToggle={() => {
                        if (!confirmChange()) return;
                        setSelected(expanded ? null : id);
                        setHighlighted(null);
                      }}
                    />
                    {expanded && (
                      <ProfileDetails
                        state={state}
                        profile={profile}
                        status={status}
                        run={run}
                        highlighted={highlighted === id}
                      />
                    )}
                  </div>
                );
              })}
            </UnsavedChangesContext.Provider>
          </CardContent>
        </Card>
      )}
      <VoiceRecognitionSettings state={state} status={status} run={run} />
    </div>
  );
}

function ProfileSummary({
  profile,
  perception,
  expanded,
  onToggle,
}: {
  profile: Profile;
  perception?: DevicesStatus['perception'];
  expanded: boolean;
  onToggle: () => void;
}) {
  const { id } = profile;
  const faceId = perception?.enrollingProfileId;
  const voiceId = perception?.voice?.enrollment?.profileId;
  const face = perception?.enrolledProfileIds.includes(id);
  const voice = perception?.voice?.voices.some((v) => v.profileId === id);
  return (
    <button
      className="profile-summary"
      type="button"
      aria-expanded={expanded}
      aria-label={'Gérer ' + profile.name}
      aria-describedby={'recognition-' + id}
      disabled={!!(faceId || voiceId)}
      onClick={onToggle}
    >
      <span className="profile-avatar">
        <UserRound aria-hidden="true" />
      </span>
      <strong>{profile.name}</strong>
      <span className="profile-states" id={'recognition-' + id}>
        <span data-ready={!!face}>
          <ScanFace aria-hidden="true" />
          {faceId === id
            ? 'Visage en cours…'
            : face
              ? 'Visage mémorisé'
              : perception?.connected
                ? 'Aucun visage mémorisé'
                : 'Caméra indisponible'}
        </span>
        <span data-ready={!!voice}>
          <Mic aria-hidden="true" />
          {voiceId === id
            ? 'Voix en cours…'
            : voice
              ? 'Voix mémorisée'
              : perception?.connected && perception.voice?.ready
                ? 'Aucune voix mémorisée'
                : 'Voix indisponible'}
        </span>
      </span>
      <ChevronDown className="profile-chevron" aria-hidden="true" />
    </button>
  );
}

function ProfileDetails({
  profile,
  state,
  status,
  run,
  highlighted,
}: Omit<ProfilesProps, 'onOpenCamera'> & {
  profile: Profile;
  highlighted: boolean;
}) {
  const profiles = state.profiles;
  const faceId = status?.perception.enrollingProfileId;
  const voiceId = status?.perception.voice?.enrollment?.profileId;
  const recording = !!(faceId || voiceId);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // « Supprimer » cède sa place à la confirmation : la ref lui rend le focus à la fermeture.
  const deleteButton = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState(profile.name);
  const duplicate = sameNameProfile(profiles, name, profile.id);
  useUnsavedChanges(editing && name.trim() !== profile.name);
  useEffect(() => {
    setName(profile.name);
  }, [profile.name]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (duplicate) return;
    if (await run('Profil renommé.', () => api.renameProfile(profile.id, name.trim())))
      setEditing(false);
  }
  return (
    <div className="profile-panel">
      {(recording || (!editing && !deleting)) && (
        <div className="profile-methods" data-recording={recording}>
          {(!voiceId || faceId === profile.id) && (
            <FaceEnrollment profile={profile} status={status} run={run} highlighted={highlighted} />
          )}
          {(!faceId || voiceId === profile.id) && (
            <VoiceEnrollment profile={profile} state={state} status={status} run={run} />
          )}
        </div>
      )}
      <div hidden={recording}>
        {editing ? (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              void save(event);
            }}
          >
            <Field id={'name-' + profile.id} label={`Nouveau nom de ${profile.name}`}>
              <Input
                id={'name-' + profile.id}
                autoFocus
                autoComplete="off"
                value={name}
                aria-invalid={!!duplicate}
                aria-describedby={duplicate ? 'name-duplicate-' + profile.id : undefined}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                required
              />
              {duplicate && (
                <p
                  id={'name-duplicate-' + profile.id}
                  className="text-xs leading-relaxed text-warning"
                >
                  {duplicateNameMessage(duplicate.name, name)}
                </p>
              )}
            </Field>
            <div className="flex gap-2">
              <Button
                size="sm"
                type="submit"
                disabled={!name.trim() || name.trim() === profile.name || !!duplicate}
              >
                Enregistrer
              </Button>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => {
                  setEditing(false);
                  setName(profile.name);
                }}
              >
                Annuler
              </Button>
            </div>
          </form>
        ) : deleting ? (
          <DeleteProfile
            profile={profile}
            run={run}
            returnFocusTo={deleteButton}
            onClose={() => setDeleting(false)}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a
                href={personHref('personality', profile.id)}
                aria-label={'Personnaliser Cornelius pour ' + profile.name}
              >
                Personnaliser
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={personHref('memory', profile.id)} aria-label={'Mémoire de ' + profile.name}>
                Mémoire
              </a>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={'Renommer ' + profile.name}
              onClick={() => setEditing(true)}
            >
              Renommer
            </Button>
            <Button
              ref={deleteButton}
              variant="danger-outline"
              size="sm"
              aria-label={'Supprimer ' + profile.name}
              onClick={() => setDeleting(true)}
            >
              Supprimer
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Suppression définitive : la liste suit ce que la base efface en cascade (visage, souvenirs,
 * style et repères, sources, commandes, connexion à l’agent), puis les copies de sécurité.
 * Si un visage existe, l’oublier seul est proposé à côté.
 */
function DeleteProfile({
  profile,
  run,
  onClose,
  returnFocusTo,
}: {
  profile: Profile;
  run: RunAction;
  onClose: () => void;
  /** Bouton « Supprimer » de la ligne, remonté quand la confirmation se ferme. */
  returnFocusTo: RefObject<HTMLElement | null>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  // Comme ConfirmAction : le focus va sur « Annuler » (une Entrée réflexe ne supprime rien),
  // puis revient au bouton d’origine s’il était resté dans la confirmation.
  useEffect(() => {
    cancel.current?.focus();
    return () => {
      const now = document.activeElement;
      const lost = !now || now === document.body || !now.isConnected;
      if (!lost && !container.current?.contains(now)) return;
      // Après une suppression, la ligne entière a disparu : la ref est vide.
      const target = returnFocusTo.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
    };
  }, [returnFocusTo]);
  const [hasFace, setHasFace] = useState(false);
  useEffect(() => {
    let current = true;
    api
      .devices()
      .then((status) => {
        if (current) setHasFace(status.perception.enrolledProfileIds.includes(profile.id));
      })
      // Sans réponse, seule la suppression complète reste proposée.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [profile.id]);
  return (
    <Alert
      ref={container}
      variant="destructive"
      role="group"
      aria-label={'Supprimer ' + profile.name}
      onKeyDown={(event) => {
        // Échap annule, sans fermer au passage un panneau englobant.
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <AlertDescription className="space-y-3">
        <p>
          Supprimer définitivement {profile.name} ? Son visage, sa voix, ses souvenirs, son style et
          ses repères, ses sources et commandes personnelles et la connexion à son agent seront
          effacés, copies de sécurité comprises. Cette action ne peut pas être annulée.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              void run('Profil supprimé.', () => api.deleteProfile(profile.id));
            }}
          >
            Supprimer {profile.name} définitivement
          </Button>
          {hasFace && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void run('Visage oublié.', () => api.forgetFace(profile.id)).then((ok) => {
                  if (ok) onClose();
                });
              }}
            >
              Oublier seulement le visage
            </Button>
          )}
          <Button ref={cancel} variant="ghost" size="sm" onClick={onClose}>
            Annuler
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
