import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  CircleDot,
  House,
  Lock,
  Plus,
  RotateCcw,
  ScanFace,
  UserRoundPlus,
} from 'lucide-react';
import type { Profile } from '../../../shared/types';
import {
  defaultDirectGuidance,
  DEFAULT_GUIDANCE,
  DEFAULT_VOICE_STYLE,
  DIRECT_GUIDANCE_MAX_LENGTH,
  GUIDANCE_MAX_LENGTH,
  type HouseholdGuidance,
  PERSONALITY_MAX_LENGTH,
  PERSONAL_CONTEXT_MAX_LENGTH,
  type PersonalityView,
} from '../../../shared/personality';
import { voiceProviderLabel } from '../../../shared/voice-provider';
import { api } from '../../api';
import type { RunAction } from './types';
import { useAdminResource } from './useAdminResource';
import { CollapsibleSection, KeepHeight, LoadError, LoadingCard, SaveBar } from './shared';
import { Label } from '../ui/label';
import { personFromHash, personHref } from './person-links';
import { faceHref } from './FaceEnrollment';
import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';

// Idées insérées d’un clic dans les consignes : un point de départ pour qui ne sait pas
// quoi écrire. Rien n’est enregistré avant « Enregistrer », dans la barre commune.
interface Idea {
  label: string;
  text: string;
  /** Idée contraire : en ajouter une retire l’autre (on ne tutoie et vouvoie pas à la fois). */
  opposite?: string;
}
const householdIdeas: Idea[] = [
  { label: 'Tutoiement', text: 'Tutoie tout le monde.', opposite: 'Vouvoie tout le monde.' },
  { label: 'Vouvoiement', text: 'Vouvoie tout le monde.', opposite: 'Tutoie tout le monde.' },
  {
    label: 'Réponses courtes',
    text: 'Réponds en une ou deux phrases, sauf si on te demande des détails.',
  },
  { label: 'Humour léger', text: 'Fais preuve d’un humour léger, jamais de sarcasme.' },
  { label: 'Sans répétitions', text: 'Évite les formules toutes faites et les répétitions.' },
];
const personalIdeas: Idea[] = [
  { label: 'Tutoiement', text: 'Tutoie-moi.', opposite: 'Vouvoie-moi.' },
  { label: 'Vouvoiement', text: 'Vouvoie-moi.', opposite: 'Tutoie-moi.' },
  {
    label: 'Réponse courte d’abord',
    text: 'Donne d’abord la réponse courte, puis développe si je le demande.',
  },
  { label: 'Plus de détails', text: 'Explique davantage, avec des exemples concrets.' },
  { label: 'Ton direct', text: 'Sois direct, sans formules de politesse inutiles.' },
];

function withIdea(current: string, { text, opposite }: Idea) {
  const kept = opposite
    ? current
        .split(opposite)
        .join('')
        .split('\n')
        .map((line) => line.trimEnd())
        .filter((line, index, lines) => line || (index > 0 && lines[index - 1]))
        .join('\n')
        .trim()
    : current.trimEnd();
  return kept ? kept + '\n' + text : text;
}

function PersonalityScope({
  profiles,
  value,
  disabled,
  onChange,
}: {
  profiles: Profile[];
  value: string | null;
  disabled: boolean;
  onChange: (id: string | null) => void;
}) {
  const options = [{ id: null, name: 'Tout le foyer' }, ...profiles];
  return (
    <fieldset data-person-picker="" disabled={disabled} className="min-w-0">
      <legend className="sr-only">Personnaliser pour</legend>
      <div className="personality-scopes">
        {options.map(({ id, name }) => (
          <label key={id ?? 'household'} className="personality-scope">
            <input
              type="radio"
              name="personality-scope"
              value={id ?? ''}
              checked={value === id}
              onChange={() => onChange(id)}
            />
            <span className="personality-choice">
              <span className="personality-avatar" aria-hidden="true">
                {id ? Array.from(name)[0]?.toLocaleUpperCase('fr') : <House className="size-4" />}
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              {value === id &&
                (disabled ? <Lock aria-hidden="true" /> : <Check aria-hidden="true" />)}
            </span>
          </label>
        ))}
        {!profiles.length && (
          <a
            className="inline-flex min-h-11 items-center gap-2 px-2 text-sm text-primary hover:underline"
            href="#profiles"
          >
            <UserRoundPlus className="size-4 shrink-0" aria-hidden="true" />
            Ajouter une personne au foyer
          </a>
        )}
      </div>
    </fieldset>
  );
}

function HouseholdStyle({ style }: { style: string }) {
  if (!style.trim()) return null;
  const content = <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{style}</p>;
  const label = (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      <House className="size-3.5" aria-hidden="true" />
      Style du foyer
    </span>
  );
  return (
    <section
      aria-label="Style du foyer"
      className="border-l-2 border-primary/50 pl-3 text-sm leading-relaxed"
    >
      {style.length > 180 || style.split('\n').length > 3 ? (
        <details>
          <summary className="cursor-pointer text-muted-foreground">{label}</summary>
          {content}
        </details>
      ) : (
        <>
          {label}
          {content}
        </>
      )}
    </section>
  );
}

export function Personality({
  profiles,
  run,
  replaceHash,
}: {
  profiles: Profile[];
  run: RunAction;
  replaceHash: (hash: string) => void;
}) {
  const [profileId, setProfileId] = useState(() => personFromHash('personality'));
  const [focusContext, setFocusContext] = useState(() => location.hash.endsWith('/reperes'));
  const [dirty, setDirty] = useState(false);
  const selected = profiles.find((profile) => profile.id === profileId);
  const missing = profileId !== null && !selected;
  return (
    <div className="space-y-5">
      <PersonalityScope
        profiles={profiles}
        disabled={dirty && !missing}
        value={profileId}
        onChange={(id) => {
          setProfileId(id);
          setDirty(false);
          setFocusContext(false);
          replaceHash(id ? personHref('personality', id) : '#personality');
        }}
      />
      {missing ? (
        <p role="status" className="text-sm text-muted-foreground">
          Ce profil n’est plus disponible. Choisissez une personne ou « Tout le foyer » pour
          continuer.
        </p>
      ) : (
        <KeepHeight holdKey={profileId ?? 'household'}>
          <PersonalityLoader
            key={profileId ?? 'household'}
            profileId={profileId}
            name={selected?.name ?? null}
            focusContext={profileId !== null && focusContext}
            run={run}
            onDirty={setDirty}
          />
        </KeepHeight>
      )}
    </div>
  );
}

function PersonalityLoader({
  profileId,
  name,
  focusContext,
  run,
  onDirty,
}: {
  profileId: string | null;
  name: string | null;
  focusContext: boolean;
  run: RunAction;
  onDirty: (dirty: boolean) => void;
}) {
  const load = useCallback(() => api.personality(profileId), [profileId]);
  const resource = useAdminResource(load);
  // null : inconnu (lecture en cours ou impossible), rien n’est alors signalé.
  const [hasFace, setHasFace] = useState<boolean | null>(null);
  useEffect(() => {
    if (profileId === null) return;
    let current = true;
    api
      .devices()
      .then((status) => {
        if (current) setHasFace(status.perception.enrolledProfileIds.includes(profileId));
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [profileId]);
  useEffect(() => {
    onDirty(false);
  }, [onDirty]);
  if (resource.error)
    return (
      <LoadError error={resource.error} loading={resource.loading} onRetry={resource.reload} />
    );
  if (!resource.data) return <LoadingCard label="Chargement de la personnalité…" />;
  return (
    <PersonalityForm
      initial={resource.data}
      name={name}
      hasFace={hasFace}
      focusContext={focusContext}
      run={run}
      onDirty={onDirty}
    />
  );
}

function PersonalityForm({
  initial,
  name,
  hasFace,
  focusContext,
  run,
  onDirty,
}: {
  initial: PersonalityView;
  name: string | null;
  hasFace: boolean | null;
  focusContext: boolean;
  run: RunAction;
  onDirty: (dirty: boolean) => void;
}) {
  const [saved, setSaved] = useState(initial);
  const personal = saved.profileId !== null;
  const savedStyle = personal ? saved.personal : saved.household;
  const [style, setStyle] = useState(savedStyle);
  const [context, setContext] = useState(saved.personalContext);
  const [guidance, setGuidance] = useState(saved.guidance);
  const styleInput = useRef<HTMLTextAreaElement>(null);
  const contextInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!focusContext) return;
    contextInput.current?.scrollIntoView({ block: 'center' });
    contextInput.current?.focus({ preventScroll: true });
  }, [focusContext]);
  const [saving, setSaving] = useState(false);
  const styleDirty = style !== savedStyle;
  const contextDirty = personal && context !== saved.personalContext;
  const changedPrompts = personal
    ? 0
    : guidanceFields(saved.guidance, saved.provider).filter(
        ({ key, value }) =>
          value !==
          guidanceFields(guidance, saved.provider).find((field) => field.key === key)?.value,
      ).length;
  const dirty = styleDirty || contextDirty || changedPrompts > 0;
  // La barre d’enregistrement garde la sortie de rubrique ; le choix de la personne se verrouille.
  useEffect(() => {
    onDirty(dirty || saving);
  }, [dirty, saving, onDirty]);
  const example = personal
    ? 'Tutoie-moi et commence par une réponse courte.'
    : 'Parle avec chaleur et ajoute une touche d’humour. Donne des réponses courtes.';
  const ideas = personal ? personalIdeas : householdIdeas;
  const addIdea = (idea: Idea) => {
    setStyle((current) => withIdea(current, idea));
    requestAnimationFrame(() => {
      const input = styleInput.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
  };
  const note = personal
    ? `Seuls les réglages de ${name} changeront. Une conversation en cours avec cette personne redémarrera.`
    : 'Ces modifications concernent tout le foyer. Une conversation en cours redémarrera.';
  const styleCleared = styleDirty && !style.trim();
  const contextCleared = contextDirty && !context.trim();
  // Ce qu’un champ vidé changera, dit dans la barre avant l’enregistrement.
  const cleared =
    styleCleared && contextCleared
      ? `Après enregistrement, ${name} suivra le style du foyer et ses repères seront effacés.`
      : styleCleared
        ? personal
          ? `${name} suivra le style du foyer après enregistrement.`
          : 'Cornelius retrouvera son style par défaut après enregistrement.'
        : contextCleared
          ? 'Ces repères seront supprimés à l’enregistrement.'
          : null;

  // Un seul bouton pour la personne, mais deux enregistrements côté serveur : le style est
  // une consigne, le contexte une donnée de référence, et le modèle les traite différemment.
  const save = () => {
    setSaving(true);
    void run(
      personal
        ? `Réglages de ${name} enregistrés.`
        : changedPrompts
          ? 'Consignes du foyer enregistrées.'
          : 'Style du foyer enregistré.',
      async () => {
        const values = { style, context };
        let result = saved;
        if (styleDirty || changedPrompts) {
          result = await api.savePersonality(
            saved.profileId,
            values.style,
            changedPrompts ? guidance : undefined,
          );
          setSaved(result);
        }
        if (contextDirty && saved.profileId)
          result = await api.savePersonalContext(saved.profileId, values.context);
        setSaved(result);
        setStyle(personal ? result.personal : result.household);
        setContext(result.personalContext);
        setGuidance(result.guidance);
      },
    ).finally(() => setSaving(false));
  };

  return (
    <div className="space-y-5 @container/personality">
      <div className={personal ? 'personality-fields grid gap-5' : undefined}>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="[overflow-wrap:anywhere]">
              <label htmlFor="personality-instructions">
                {personal ? `Style de ${name}` : 'Style du foyer'}
              </label>
            </CardTitle>
            <CardDescription id="personality-style-help">
              {personal
                ? 'Ces préférences ont priorité sur le style du foyer.'
                : 'Le ton et la longueur des réponses pour tout le monde, y compris les visiteurs.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Textarea
                id="personality-instructions"
                aria-describedby="personality-style-help"
                ref={styleInput}
                rows={4}
                maxLength={PERSONALITY_MAX_LENGTH}
                value={style}
                disabled={saving}
                onChange={(event) => setStyle(event.target.value)}
                placeholder={'Par exemple, « ' + example + ' »'}
              />
              <div className="flex flex-wrap gap-2" role="group" aria-label="Idées à ajouter">
                {ideas.map((idea) => {
                  const added = style.includes(idea.text);
                  const replacing = idea.opposite && style.includes(idea.opposite);
                  return (
                    <Button
                      key={idea.label}
                      type="button"
                      size="sm"
                      variant="outline"
                      title={idea.text}
                      aria-label={
                        (added ? 'Déjà ajouté : ' : replacing ? 'Remplacer par : ' : 'Ajouter : ') +
                        idea.text
                      }
                      disabled={
                        saving || added || withIdea(style, idea).length > PERSONALITY_MAX_LENGTH
                      }
                      onClick={() => addIdea(idea)}
                    >
                      {added ? <Check /> : <Plus />}
                      {idea.label}
                    </Button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              {style ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => setStyle('')}
                >
                  <RotateCcw />
                  {personal ? 'Revenir au style du foyer' : 'Revenir au caractère par défaut'}
                </Button>
              ) : (
                <span className="inline-flex min-h-10 items-center">
                  {personal ? 'Style du foyer appliqué' : 'Style par défaut'}
                </span>
              )}
              <CharacterCount length={style.length} max={PERSONALITY_MAX_LENGTH} />
            </div>
            {personal && <HouseholdStyle style={saved.household} />}
          </CardContent>
        </Card>

        {saved.profileId && (
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="[overflow-wrap:anywhere]">
                <label htmlFor="personal-context">Repères de {name}</label>
              </CardTitle>
              <CardDescription id="personality-context-help">
                Le sens d’un surnom, le nom d’une pièce ou un lieu familier.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Textarea
                  id="personal-context"
                  aria-describedby="personality-context-help"
                  ref={contextInput}
                  rows={4}
                  maxLength={PERSONAL_CONTEXT_MAX_LENGTH}
                  value={context}
                  disabled={saving}
                  onChange={(event) => setContext(event.target.value)}
                  placeholder="Par exemple, « Mon bureau est la pièce appelée Pivoine. »"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  {context && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      onClick={() => setContext('')}
                    >
                      <RotateCcw />
                      Effacer les repères
                    </Button>
                  )}
                  <CharacterCount length={context.length} max={PERSONAL_CONTEXT_MAX_LENGTH} />
                </div>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Ces repères restent liés au profil et ne donnent aucun droit d’accès supplémentaire.
              </p>
              <a
                href={personHref('memory', saved.profileId)}
                className="inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline"
              >
                <BookOpen className="size-4 shrink-0" aria-hidden="true" />
                Voir ce que Cornelius a retenu
              </a>
            </CardContent>
          </Card>
        )}
      </div>

      {hasFace === false && saved.profileId && (
        <div
          className="flex items-start gap-2 px-1 text-xs leading-relaxed text-muted-foreground"
          role="status"
        >
          <ScanFace className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 [overflow-wrap:anywhere]">
            Aucun visage mémorisé pour {name}. Une voix reconnue au mot d’appel ou un satellite
            associé peut aussi activer ce profil.{' '}
            <a
              href={faceHref(saved.profileId)}
              className="font-medium text-primary hover:underline"
            >
              Mémoriser le visage de {name}
            </a>
          </p>
        </div>
      )}

      <PromptPreview
        saved={saved}
        guidance={guidance}
        onChange={setGuidance}
        saving={saving}
        dirty={dirty}
      />
      <SaveBar
        label={personal ? `Réglages de ${name}` : 'Style du foyer'}
        count={(styleDirty ? 1 : 0) + (contextDirty ? 1 : 0) + changedPrompts}
        saving={saving}
        onSave={save}
        onCancel={() => {
          setStyle(savedStyle);
          setContext(saved.personalContext);
          setGuidance(saved.guidance);
        }}
      >
        {cleared && (
          <p className="flex items-start gap-2 text-xs leading-relaxed text-warning">
            <CircleDot className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{cleared}</span>
          </p>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          {note}
        </p>
      </SaveBar>
    </div>
  );
}

/** Un texte à rédiger : titre, explication et action de remise à zéro sur une même ligne. */
function TextBlock({
  id,
  label,
  description,
  action,
  footer,
  children,
}: {
  id: string;
  label: string;
  description: string;
  action: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-72 space-y-1.5">
          <Label htmlFor={id} className="text-[15px]">
            {label}
          </Label>
          <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>
      {children}
      <p className="text-xs leading-relaxed text-muted-foreground">{footer}</p>
    </div>
  );
}

function CharacterCount({ length, max }: { length: number; max: number }) {
  return (
    <span className={length > max * 0.9 ? 'ml-auto text-warning' : 'ml-auto'}>
      {length.toLocaleString('fr-FR')} / {max.toLocaleString('fr-FR')} caractères
    </span>
  );
}

function Counter({ length, max, hint }: { length: number; max: number; hint: string }) {
  return (
    <span className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <span>{hint}</span>
      <CharacterCount length={length} max={max} />
    </span>
  );
}

const delegatedFields = [
  {
    key: 'conversation',
    label: 'Consigne de conversation',
    description: 'Comment comprendre une demande et y répondre à voix haute.',
  },
  {
    key: 'actions',
    label: 'Consigne de recherche et d’action',
    description: 'Comment utiliser les outils et présenter leurs résultats.',
  },
] as const;

function guidanceFields(guidance: HouseholdGuidance, provider: PersonalityView['provider']) {
  if ('direct' in guidance)
    return [
      {
        key: 'direct' as const,
        label: 'Consigne pour les outils',
        description:
          'Quand demander une précision, consulter un module ou confirmer une action. Le ton et la longueur se règlent dans « Style du foyer ».',
        value: guidance.direct,
        initial: defaultDirectGuidance(provider),
        max: DIRECT_GUIDANCE_MAX_LENGTH,
      },
    ];
  return delegatedFields.map((field) => ({
    ...field,
    value: guidance[field.key],
    initial: DEFAULT_GUIDANCE[field.key],
    max: GUIDANCE_MAX_LENGTH,
  }));
}

function PromptPreview({
  saved,
  guidance,
  onChange,
  saving,
  dirty,
}: {
  saved: PersonalityView;
  guidance: HouseholdGuidance;
  onChange: (value: HouseholdGuidance) => void;
  saving: boolean;
  dirty: boolean;
}) {
  const { prompts } = saved;
  const direct = 'direct' in guidance;
  const [addingRule, setAddingRule] = useState(false);
  useEffect(() => setAddingRule(false), [saved]);
  const household = saved.profileId === null;
  const withPreferences = prompts
    .filter((prompt) => prompt.title.startsWith('Avec vos préférences'))
    .map((prompt) => {
      const base = prompts.find(
        (candidate) =>
          candidate.title ===
          prompt.title.replace('Avec vos préférences enregistrées', 'Sans vos préférences'),
      );
      const common =
        saved.household || saved.personal
          ? base?.content.replace(DEFAULT_VOICE_STYLE + '\n', '')
          : base?.content;
      const added =
        common && prompt.content.startsWith(common) ? prompt.content.slice(common.length) : null;
      return { ...prompt, base: added === null ? prompt.content : common!, added };
    });
  const entries = withPreferences.length
    ? withPreferences
    : prompts.map((prompt) => ({ ...prompt, base: prompt.content, added: null }));
  return (
    <CollapsibleSection
      title="Ce que Cornelius reçoit"
      description={
        household
          ? direct
            ? 'Consulter le texte envoyé et ajuster l’utilisation des outils.'
            : 'Modifier les consignes de conversation et d’action ou lire les textes envoyés.'
          : 'Lire les consignes enregistrées pour cette personne.'
      }
      icon={BookOpen}
      defaultOpen={false}
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          {direct
            ? voiceProviderLabel(saved.provider) +
              ' utilise un seul modèle pour la conversation et les outils.' +
              (saved.provider === 'localive'
                ? ' Le style est déjà inclus. Localive sait quand appeler les outils et attendre leur résultat.'
                : '')
            : 'Le modèle vocal dialogue avec vous. Un second modèle reçoit les recherches et les actions qui lui sont confiées.'}
        </p>
        {household ? (
          <>
            {saved.provider !== 'localive' && (
              <p className="text-sm text-muted-foreground">
                Les réglages des deux modes sont conservés séparément. Évitez les clés et les
                informations privées dans les consignes. Cornelius garde le contrôle des
                autorisations.
              </p>
            )}
            {guidanceFields(guidance, saved.provider).map(
              ({ key, label, description, value, initial, max }) => {
                if (
                  key === 'direct' &&
                  !initial &&
                  !value &&
                  !addingRule &&
                  'direct' in saved.guidance &&
                  !saved.guidance.direct
                ) {
                  return (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAddingRule(true)}
                    >
                      <Plus />
                      Ajouter une règle pour les outils
                    </Button>
                  );
                }
                const id = 'guidance-' + key;
                const update = (value: string) => onChange({ ...guidance, [key]: value });
                return (
                  <div key={key} className="border-t pt-4">
                    <TextBlock
                      id={id}
                      label={label}
                      description={
                        initial
                          ? description
                          : 'Facultatif. Indiquez une préférence pour un module, par exemple « Pour un trajet, vérifie aussi les perturbations ». Cette règle vaut aussi pour Grok et Mistral. N’y mettez aucune clé.'
                      }
                      action={
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={
                            initial
                              ? 'Rétablir la ' + label.toLowerCase()
                              : 'Retirer la règle pour les outils'
                          }
                          disabled={saving || (value === initial && !addingRule)}
                          onClick={() => {
                            update(initial);
                            setAddingRule(false);
                          }}
                        >
                          {initial ? 'Rétablir par défaut' : 'Retirer la règle'}
                        </Button>
                      }
                      footer={
                        <Counter
                          length={value.length}
                          max={max}
                          hint={
                            !initial && !value.trim()
                              ? 'Aucune règle ajoutée'
                              : !value.trim()
                                ? 'Le texte par défaut sera rétabli à l’enregistrement.'
                                : value === initial
                                  ? 'Texte par défaut'
                                  : 'Texte personnalisé'
                          }
                        />
                      }
                    >
                      <Textarea
                        id={id}
                        disabled={saving}
                        autoFocus={addingRule}
                        rows={4}
                        maxLength={max}
                        value={value}
                        onChange={(event) => update(event.target.value)}
                      />
                    </TextBlock>
                  </div>
                );
              },
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Choisissez « Tout le foyer » pour modifier les consignes communes.
          </p>
        )}
        <div className="space-y-3 border-t pt-4">
          <h4 className="text-sm font-medium">
            {direct ? 'Texte envoyé par le miroir' : 'Textes envoyés par le miroir'}
          </h4>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {dirty
              ? 'Cet aperçu utilise encore la version enregistrée.'
              : 'Aperçu avec les outils autorisés pour cette sélection, avant les ajouts en cours de conversation.'}
          </p>
          {entries.map((prompt) => (
            <PromptDetails key={prompt.title} {...prompt} />
          ))}
        </div>
      </div>
    </CollapsibleSection>
  );
}

function PromptDetails({
  title,
  base,
  added,
}: {
  title: string;
  base: string;
  added: string | null;
}) {
  const pre = useRef<HTMLPreElement>(null);
  const label = promptLabel(title);
  const kind = title.endsWith('conversation')
    ? 'réponses orales'
    : title.endsWith('recherches et actions')
      ? 'demandes qui utilisent des outils'
      : null;
  return (
    <details
      className="admin-prompt"
      onToggle={(event) => {
        // Amener directement la partie ajoutée par vos réglages sous les yeux.
        if (event.currentTarget.open && added && pre.current)
          pre.current.scrollTop = pre.current.scrollHeight;
      }}
    >
      <summary>
        <span>
          {label}
          {kind && <span className="admin-prompt-kind"> · {kind}</span>}
        </span>
        <span className="admin-prompt-meta">
          {added !== null && (
            <span className="admin-prompt-badge">
              {added.trim() ? 'vos réglages surlignés' : 'aucun réglage enregistré'}
            </span>
          )}
          <ChevronDown className="admin-prompt-chevron" aria-hidden="true" />
        </span>
      </summary>
      <pre ref={pre}>
        {base}
        {added && <mark>{added}</mark>}
      </pre>
    </details>
  );
}

/** « Avec vos préférences enregistrées : conversation » devient « Conversation ». */
function promptLabel(title: string): string {
  const [head = '', part] = title.split(' : ');
  if (!part) return title;
  const name = part.charAt(0).toLocaleUpperCase('fr') + part.slice(1);
  return head.startsWith('Sans') ? name + ', sans vos préférences' : name;
}
