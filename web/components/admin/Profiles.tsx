import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Mic,
  Pencil,
  Plus,
  ScanFace,
  SlidersHorizontal,
  Trash2,
  UserRound,
} from 'lucide-react';
import type { DevicesStatus, MirrorState, Profile } from '../../../shared/types';
import { duplicateNameMessage, sameNameProfile } from '../../../shared/profile-names';
import { api } from '../../api';
import type { RunAction } from './types';
import { plural } from './format';
import { Field } from './shared';
import { UnsavedChangesContext, usePersonDrafts, useUnsavedChanges } from './unsaved';
import { FaceAdvice, faceHref } from './FaceEnrollment';
import { VoiceRecognitionSettings } from './VoiceEnrollment';
import { EnrollmentDialog, type EnrollmentTarget } from './EnrollmentDialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '../ui/dropdown-menu';
import { personHref } from './person-links';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Alert, AlertDescription } from '../ui/alert';

type ProfilesProps = {
  state: MirrorState;
  status: DevicesStatus | null;
  run: RunAction;
  replaceHash: (hash: string) => void;
  onOpenCamera: () => void;
};

function HouseholdLink() {
  return (
    <a
      className="profile-household"
      href="#personality"
      aria-label="Personnaliser Cornelius pour le foyer"
    >
      <SlidersHorizontal aria-hidden="true" />
      Style du foyer
    </a>
  );
}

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
        {!profiles.length && <HouseholdLink />}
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
  const [editing, setEditing] = useState<{ id: string; action: 'rename' | 'delete' } | null>(null);
  const [dialog, setDialog] = useState<EnrollmentTarget | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  // Le serveur peut avoir commencé une lecture ou une capture avant l’arrivée sur la page.
  useEffect(() => {
    if (faceId) setDialog({ id: faceId, kind: 'face' });
    else if (voiceId) setDialog({ id: voiceId, kind: 'voice' });
  }, [faceId, voiceId]);

  // Le lien de la rubrique Personnaliser ouvre seulement les informations du visage.
  const [faceTarget, setFaceTarget] = useState(() => location.hash);
  useEffect(() => {
    const follow = () => setFaceTarget(location.hash);
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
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
      row.querySelector('button')?.focus({ preventScroll: true });
      setCreated(null);
    }
  }, [created, profiles]);
  const person = dialog && profiles.find((p) => p.id === dialog.id);
  return (
    <div className="space-y-5">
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
                  addButton.current?.focus();
                }
              : undefined
          }
          onCreated={(id) => {
            setEditing(null);
            setAdding(false);
            setCreated(id);
          }}
        />
      )}
      {profiles.length > 0 && (
        <Card className="profile-list shadow-none">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>
                {plural(profiles.length, 'profil enregistré', 'profils enregistrés')}
              </CardTitle>
              <Button
                ref={addButton}
                id="add-profile"
                size="sm"
                disabled={!!recording}
                aria-expanded={adding}
                onClick={() => setAdding(!adding)}
              >
                <Plus />
                Ajouter une personne
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <FaceAdvice profiles={profiles} status={status} onOpenCamera={onOpenCamera} />
            <UnsavedChangesContext.Provider value={register}>
              {profiles.map((profile) => (
                <ProfileRow
                  key={profile.id}
                  profile={profile}
                  profiles={profiles}
                  perception={perception}
                  run={run}
                  edit={editing?.id === profile.id ? editing.action : null}
                  onEdit={(action) => {
                    if (action && !confirmChange()) return;
                    setEditing(action ? { id: profile.id, action } : null);
                  }}
                  open={(kind) => setDialog({ id: profile.id, kind })}
                />
              ))}
            </UnsavedChangesContext.Provider>
            <HouseholdLink />
          </CardContent>
        </Card>
      )}
      <VoiceRecognitionSettings state={state} status={status} run={run} />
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
  onEdit,
  open,
}: {
  profile: Profile;
  profiles: Profile[];
  perception?: DevicesStatus['perception'];
  run: RunAction;
  edit: 'rename' | 'delete' | null;
  onEdit: (action: 'rename' | 'delete' | null) => void;
  open: (kind: EnrollmentTarget['kind']) => void;
}) {
  const { id, name } = profile;
  const face = perception?.enrolledProfileIds.includes(id);
  const voice = perception?.voice?.voices.some((v) => v.profileId === id);
  const menu = useRef<HTMLButtonElement>(null);
  const choosing = useRef(false);
  function closeEditor() {
    onEdit(null);
    menu.current?.focus({ preventScroll: true });
  }
  return (
    <div id={'profile-' + id} className="profile-row scroll-mt-24">
      <div className="profile-line">
        <div className="profile-name">
          <span className="profile-avatar">
            <UserRound aria-hidden="true" />
          </span>
          <strong>{name}</strong>
        </div>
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
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              className="profile-menu-trigger"
              ref={menu}
              size="sm"
              variant="ghost"
              aria-label={'Gérer ' + name}
            >
              Gérer <ChevronDown aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="admin-shell dark profile-menu"
            onCloseAutoFocus={(event) => {
              if (choosing.current) event.preventDefault();
              choosing.current = false;
            }}
          >
            <DropdownMenuItem asChild>
              <a
                href={personHref('personality', id)}
                aria-label={'Personnaliser Cornelius pour ' + name}
              >
                <SlidersHorizontal />
                Personnaliser
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={personHref('memory', id)} aria-label={'Mémoire de ' + name}>
                <BookOpen />
                Mémoire
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              aria-label={'Renommer ' + name}
              onSelect={() => {
                choosing.current = true;
                onEdit('rename');
              }}
            >
              <Pencil />
              Renommer
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              aria-label={'Supprimer ' + name}
              onSelect={() => {
                choosing.current = true;
                onEdit('delete');
              }}
            >
              <Trash2 />
              Supprimer
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {edit === 'rename' && (
        <RenameProfile profile={profile} profiles={profiles} run={run} onClose={closeEditor} />
      )}
      {edit === 'delete' && (
        <DeleteProfile profile={profile} run={run} returnFocusTo={menu} onClose={closeEditor} />
      )}
    </div>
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
  /** Menu de la personne, pour rendre le focus à la fermeture. */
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
