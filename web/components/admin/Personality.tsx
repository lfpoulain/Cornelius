import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, Check, ChevronDown, CircleDot, Plus, RotateCcw } from 'lucide-react';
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
import { CollapsibleSection, LoadError, LoadingCard, SaveBar } from './shared';
import { Label } from '../ui/label';
import { personHref } from './person-links';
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

/** Le foyer et la fiche personnelle partagent le même chargement et la même sauvegarde. */
export function Personality({
  profile,
  run,
  focusContext = false,
}: {
  profile?: Profile;
  run: RunAction;
  focusContext?: boolean;
}) {
  const profileId = profile?.id ?? null;
  const load = useCallback(() => api.personality(profileId), [profileId]);
  const resource = useAdminResource(load);
  if (resource.error)
    return (
      <LoadError error={resource.error} loading={resource.loading} onRetry={resource.reload} />
    );
  if (!resource.data) return <LoadingCard label="Chargement de la personnalité…" />;
  return (
    <PersonalityForm
      initial={resource.data}
      name={profile?.name ?? null}
      focusContext={focusContext}
      run={run}
    />
  );
}

function PersonalityForm({
  initial,
  name,
  focusContext,
  run,
}: {
  initial: PersonalityView;
  name: string | null;
  focusContext: boolean;
  run: RunAction;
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

  const suggestions = (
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
              (added ? 'Déjà ajouté : ' : replacing ? 'Remplacer par : ' : 'Ajouter : ') + idea.text
            }
            disabled={saving || added || withIdea(style, idea).length > PERSONALITY_MAX_LENGTH}
            onClick={() => addIdea(idea)}
          >
            {added ? <Check /> : <Plus />}
            {idea.label}
          </Button>
        );
      })}
    </div>
  );
  const styleField = (
    <Textarea
      id="personality-instructions"
      aria-describedby="personality-style-help"
      ref={styleInput}
      rows={personal ? 3 : 4}
      maxLength={PERSONALITY_MAX_LENGTH}
      value={style}
      disabled={saving}
      onChange={(event) => setStyle(event.target.value)}
      placeholder={'Par exemple, « ' + example + ' »'}
    />
  );
  return (
    <div className={personal ? 'profile-preferences' : 'space-y-5'}>
      {saved.profileId ? (
        <div className="profile-fields">
          <div className="min-w-0">
            <label className="profile-field-label" htmlFor="personality-instructions">
              Style de {name}
            </label>
            <p id="personality-style-help" className="profile-field-help">
              Le ton et la longueur des réponses.
            </p>
            {styleField}
            <div className="profile-field-actions">
              <details>
                <summary>Idées de style</summary>
                <div className="mt-2">{suggestions}</div>
              </details>
              {style && (
                <button type="button" disabled={saving} onClick={() => setStyle('')}>
                  Revenir au style du foyer
                </button>
              )}
            </div>
            {(styleDirty || style.length > PERSONALITY_MAX_LENGTH * 0.9) && (
              <CharacterCount length={style.length} max={PERSONALITY_MAX_LENGTH} />
            )}
          </div>
          <div className="min-w-0">
            <label className="profile-field-label" htmlFor="personal-context">
              Repères de {name}
            </label>
            <p id="personality-context-help" className="profile-field-help">
              Les surnoms, les pièces et les lieux familiers.
            </p>
            <Textarea
              id="personal-context"
              aria-describedby="personality-context-help"
              ref={contextInput}
              rows={3}
              maxLength={PERSONAL_CONTEXT_MAX_LENGTH}
              value={context}
              disabled={saving}
              onChange={(event) => setContext(event.target.value)}
              placeholder="Par exemple, « Mon bureau est la pièce appelée Pivoine. »"
            />
            <div className="profile-field-actions">
              <a href={personHref('memory', saved.profileId)} aria-label={'Mémoire de ' + name}>
                <BookOpen className="size-4" aria-hidden="true" />
                Voir la mémoire
              </a>
              {context && (
                <button type="button" disabled={saving} onClick={() => setContext('')}>
                  Effacer les repères
                </button>
              )}
            </div>
            {(contextDirty || context.length > PERSONAL_CONTEXT_MAX_LENGTH * 0.9) && (
              <CharacterCount length={context.length} max={PERSONAL_CONTEXT_MAX_LENGTH} />
            )}
          </div>
        </div>
      ) : (
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>
              <label htmlFor="personality-instructions">Style du foyer</label>
            </CardTitle>
            <CardDescription id="personality-style-help">
              Le ton et la longueur des réponses pour tous, y compris les visiteurs. Pour une seule
              personne, ouvrez{' '}
              <a href="#profiles" className="text-primary underline underline-offset-4">
                Membres du foyer
              </a>
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {styleField}
            {suggestions}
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
                  Revenir au caractère par défaut
                </Button>
              ) : (
                <span className="inline-flex min-h-10 items-center">Style par défaut</span>
              )}
              <CharacterCount length={style.length} max={PERSONALITY_MAX_LENGTH} />
            </div>
          </CardContent>
        </Card>
      )}
      {!personal && (
        <PromptPreview
          saved={saved}
          guidance={guidance}
          onChange={setGuidance}
          saving={saving}
          dirty={dirty}
        />
      )}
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
  const withPreferences = prompts
    .filter((prompt) => prompt.title.startsWith('Avec vos préférences'))
    .map((prompt) => {
      const base = prompts.find(
        (candidate) =>
          candidate.title ===
          prompt.title.replace('Avec vos préférences enregistrées', 'Sans vos préférences'),
      );
      const common = saved.household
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
        direct
          ? 'Consulter le texte envoyé et ajuster l’utilisation des outils.'
          : 'Modifier les consignes de conversation et d’action ou lire les textes envoyés.'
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

        {saved.provider !== 'localive' && (
          <p className="text-sm text-muted-foreground">
            Les réglages des deux modes sont conservés séparément. Évitez les clés et les
            informations privées dans les consignes. Cornelius garde le contrôle des autorisations.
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

        <div className="space-y-3 border-t pt-4">
          <h4 className="text-sm font-medium">
            {direct ? 'Texte envoyé par le miroir' : 'Textes envoyés par le miroir'}
          </h4>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {dirty
              ? 'Cet aperçu utilise encore la version enregistrée.'
              : 'Aperçu pour le foyer, avant les ajouts liés à la personne reconnue et à la conversation.'}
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
