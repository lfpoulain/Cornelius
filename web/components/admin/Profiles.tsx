import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Mic,
  Pencil,
  Plus,
  ScanFace,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { DevicesStatus, MirrorState, Profile } from '../../../shared/types';
import { duplicateNameMessage, sameNameProfile } from '../../../shared/profile-names';
import { api } from '../../api';
import type { RunAction } from './types';
import { Field } from './shared';
import { UnsavedChangesContext, usePersonDrafts, useUnsavedChanges } from './unsaved';
import { FaceAdvice, faceHref } from './FaceEnrollment';
import { EnrollmentDialog, type EnrollmentTarget } from './EnrollmentDialog';
import { personFromHash, personHref } from './person-links';
import { Personality } from './Personality';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Alert, AlertDescription } from '../ui/alert';

type ProfileAction = 'rename' | 'delete' | 'preferences';
type ProfileEditor = { id: string; action: ProfileAction };

type ProfilesProps = {
  state: MirrorState;
  status: DevicesStatus | null;
  run: RunAction;
  replaceHash: (hash: string) => void;
  onOpenCamera: () => void;
};

function NewProfile({
  profiles,
  run,
  recording,
  onCancel,
  confirmChange,
  onCreated,
}: {
  profiles: Profile[];
  run: RunAction;
  recording: boolean;
  onCancel?: () => void;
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
                autoFocus={!!onCancel}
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
            {onCancel && (
              <Button variant="ghost" type="button" onClick={onCancel}>
                Annuler
              </Button>
            )}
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
      </CardContent>
    </Card>
  );
}

export function Profiles({ state, status, run, onOpenCamera, replaceHash }: ProfilesProps) {
  const profiles = state.profiles;
  const perception = status?.perception;
  const faceId = perception?.enrollingProfileId;
  const voiceId = perception?.voice?.enrollment?.profileId;
  const recording = faceId || voiceId;
  const { register, confirmChange } = usePersonDrafts();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ProfileEditor | null>(() => {
    const id =
      personFromHash('profiles') ??
      personFromHash('personality') ??
      (profiles.length === 1 ? profiles[0]?.id : null);
    return id ? { id, action: 'preferences' } : null;
  });
  const [focusContext, setFocusContext] = useState(() => location.hash.endsWith('/reperes'));
  const [dialog, setDialog] = useState<EnrollmentTarget | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  // Le serveur peut avoir commencé une lecture ou une capture avant l’arrivée sur la page.
  useEffect(() => {
    if (faceId) setDialog({ id: faceId, kind: 'face' });
    else if (voiceId) setDialog({ id: voiceId, kind: 'voice' });
  }, [faceId, voiceId]);

  // Garder les liens directs vers les visages et les anciens favoris de personnalisation.
  const [faceTarget, setFaceTarget] = useState(() => location.hash);
  useEffect(() => {
    const follow = (event: HashChangeEvent) => {
      // L’administration a pu rétablir l’adresse après un refus de quitter la rubrique.
      if (event.newURL !== location.href) return;
      if (!location.hash.startsWith('#profiles')) return;
      if (location.hash.startsWith('#profiles/visage-')) {
        setFaceTarget(location.hash);
        return;
      }
      const id = personFromHash('profiles');
      if ((id !== editing?.id || editing?.action !== 'preferences') && !confirmChange()) {
        replaceHash(
          editing?.action === 'preferences' ? personHref('profiles', editing.id) : '#profiles',
        );
        return;
      }
      setFocusContext(location.hash.endsWith('/reperes'));
      setEditing(id ? { id, action: 'preferences' } : null);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [editing, confirmChange, replaceHash]);
  useEffect(() => {
    if (!faceTarget || recording) return;
    const profile = profiles.find((p) => faceHref(p.id) === faceTarget);
    if (!profile) return;
    setFaceTarget('');
    setDialog({ id: profile.id, kind: 'face' });
    replaceHash('#profiles');
  }, [faceTarget, profiles, recording, replaceHash]);

  useEffect(() => {
    if (!created) return;
    const row = document.getElementById('profile-' + created);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.querySelector<HTMLButtonElement>('.profile-method')?.focus({ preventScroll: true });
      setCreated(null);
    }
  }, [created, profiles]);
  const person = dialog && profiles.find((p) => p.id === dialog.id);
  function show(next: ProfileEditor | null) {
    setEditing(next);
    setFocusContext(false);
    replaceHash(next?.action === 'preferences' ? personHref('profiles', next.id) : '#profiles');
  }
  return (
    <div className="profiles-page" data-single={profiles.length < 2}>
      {editing?.action === 'preferences' && !profiles.some((p) => p.id === editing.id) && (
        <p role="status">Cette personne ne fait plus partie du foyer.</p>
      )}
      <FaceAdvice profiles={profiles} status={status} onOpenCamera={onOpenCamera} />
      {profiles.length > 0 && (
        <div className="profile-list">
          <UnsavedChangesContext.Provider value={register}>
            {profiles.map((profile) => (
              <ProfileRow
                key={profile.id}
                profile={profile}
                profiles={profiles}
                perception={perception}
                run={run}
                edit={editing?.id === profile.id ? editing.action : null}
                focusContext={focusContext}
                onEdit={(action) => {
                  if (profile.id === editing?.id && action === editing.action) return;
                  if ((action || editing?.action === 'preferences') && !confirmChange()) return;
                  show(action ? { id: profile.id, action } : null);
                }}
                open={(kind) => setDialog({ id: profile.id, kind })}
              />
            ))}
          </UnsavedChangesContext.Provider>
        </div>
      )}
      {(!profiles.length || adding) && (
        <NewProfile
          profiles={profiles}
          run={run}
          recording={!!recording}
          confirmChange={confirmChange}
          onCancel={
            profiles.length
              ? () => {
                  setAdding(false);
                  requestAnimationFrame(() => addButton.current?.focus());
                }
              : undefined
          }
          onCreated={(id) => {
            show({ id, action: 'preferences' });
            setAdding(false);
            setCreated(id);
          }}
        />
      )}
      {profiles.length > 0 && (
        <Button
          ref={addButton}
          id="add-profile"
          size="sm"
          disabled={!!recording}
          hidden={adding}
          onClick={() => setAdding(true)}
        >
          <Plus />
          Ajouter une personne
        </Button>
      )}
      {dialog && person && (
        <EnrollmentDialog
          key={dialog.kind + person.id}
          kind={dialog.kind}
          profile={person}
          state={state}
          status={status}
          run={run}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function ProfileRow({
  profile,
  profiles,
  perception,
  run,
  edit,
  focusContext,
  onEdit,
  open,
}: {
  profile: Profile;
  profiles: Profile[];
  perception?: DevicesStatus['perception'];
  run: RunAction;
  edit: ProfileAction | null;
  focusContext: boolean;
  onEdit: (action: ProfileAction | null) => void;
  open: (kind: EnrollmentTarget['kind']) => void;
}) {
  const { id, name } = profile;
  const face = perception?.enrolledProfileIds.includes(id);
  const voice = perception?.voice?.voices.some((v) => v.profileId === id);
  const renameButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const expanded = edit === 'preferences';
  const details = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (expanded && !focusContext && personFromHash('profiles') === id) {
      details.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [expanded, focusContext, id]);
  function closeEditor() {
    onEdit(null);
    (edit === 'rename' ? renameButton : deleteButton).current?.focus({ preventScroll: true });
  }
  return (
    <article id={'profile-' + id} className="profile-row scroll-mt-24" aria-label={name}>
      <div className="profile-name">
        <span className="profile-avatar" aria-hidden="true">
          {Array.from(name)[0]?.toLocaleUpperCase('fr')}
        </span>
        <strong>{name}</strong>
        <Button
          type="button"
          ref={renameButton}
          size="icon"
          variant="ghost"
          title="Renommer"
          aria-label={'Renommer ' + name}
          onClick={() => onEdit('rename')}
        >
          <Pencil />
        </Button>
        <Button
          type="button"
          ref={deleteButton}
          size="icon"
          variant="ghost"
          title="Supprimer"
          aria-label={'Supprimer ' + name}
          onClick={() => onEdit('delete')}
        >
          <Trash2 />
        </Button>
      </div>
      {edit === 'rename' && (
        <RenameProfile profile={profile} profiles={profiles} run={run} onClose={closeEditor} />
      )}
      {edit === 'delete' && (
        <DeleteProfile
          profile={profile}
          run={run}
          returnFocusTo={deleteButton}
          onClose={closeEditor}
        />
      )}
      <div className="profile-recognition-buttons">
        <RecognitionButton
          kind="face"
          name={name}
          saved={!!face}
          ready={!!perception?.connected}
          onOpen={() => open('face')}
        />
        <RecognitionButton
          kind="voice"
          name={name}
          saved={!!voice}
          ready={!!(perception?.connected && perception.voice?.ready)}
          onOpen={() => open('voice')}
        />
      </div>
      <button
        type="button"
        ref={details}
        className="profile-preferences-toggle"
        aria-label={'Style et repères de ' + name}
        aria-expanded={expanded}
        onClick={() => onEdit(expanded ? null : 'preferences')}
      >
        <SlidersHorizontal aria-hidden="true" /> Style et repères <ChevronDown aria-hidden="true" />
      </button>
      {expanded && <Personality profile={profile} run={run} focusContext={focusContext} />}
    </article>
  );
}

function RecognitionButton({
  kind,
  name,
  saved,
  ready,
  onOpen,
}: {
  kind: EnrollmentTarget['kind'];
  name: string;
  saved: boolean;
  ready: boolean;
  onOpen: () => void;
}) {
  const face = kind === 'face';
  const Icon = face ? ScanFace : Mic;
  const label = face ? 'Visage' : 'Voix';
  const detail = saved ? (face ? 'Mémorisé' : 'Mémorisée') : ready ? 'Ajouter' : 'Indisponible';
  return (
    <button
      type="button"
      className="profile-method"
      aria-haspopup="dialog"
      aria-label={label + ' de ' + name}
      aria-description={detail}
      onClick={onOpen}
    >
      <Icon aria-hidden="true" />
      <span>
        <span>{label}</span>
        <small data-saved={saved}>{detail}</small>
      </span>
      <ChevronRight className="profile-arrow" aria-hidden="true" />
    </button>
  );
}

function RenameProfile({
  profile,
  profiles,
  run,
  onClose,
}: {
  profile: Profile;
  profiles: Profile[];
  run: RunAction;
  onClose: () => void;
}) {
  const [name, setName] = useState(profile.name);
  const duplicate = sameNameProfile(profiles, name, profile.id);
  useUnsavedChanges(name.trim() !== profile.name);
  useEffect(() => {
    setName(profile.name);
  }, [profile.name]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (duplicate) return;
    if (await run('Profil renommé.', () => api.renameProfile(profile.id, name.trim()))) onClose();
  }
  return (
    <form
      className="space-y-3 pb-4"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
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
          <p id={'name-duplicate-' + profile.id} className="text-xs leading-relaxed text-warning">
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
        <Button variant="ghost" size="sm" type="button" onClick={onClose}>
          Annuler
        </Button>
      </div>
    </form>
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
  /** Bouton de suppression, pour rendre le focus à la fermeture. */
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
