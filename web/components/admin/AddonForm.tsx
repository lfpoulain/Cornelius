import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, Plus, Search, Trash2 } from 'lucide-react';
import type { Profile } from '../../../shared/types';
import { secretValueError } from '../../../shared/secrets';
import { HOME_ASSISTANT_ENTITY_FORMAT, refFromLabel } from '../../../shared/addons';
import { useModuleEntities } from './useModuleEntities';
import { api, errorMessage } from '../../api';
import type {
  AddonConfigError,
  AddonConfigField,
  AddonDefinitionView,
  AddonInstancePatch,
  AddonInstanceView,
  AddonSearchFieldView,
  AddonSearchResultView,
  RunAction,
} from './types';
import {
  decimalText,
  duplicateRef,
  parseDecimal,
  slug,
  spokenPhrase,
  timeZoneGroups,
  typingSlug,
} from './format';
import { FormOptions } from './FormOptions';
import { DecimalInput, EnabledSelect, Field, OwnerSelect } from './shared';
import { useUnsavedChanges } from './unsaved';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';

function baseType(field: AddonConfigField): string {
  const type = Array.isArray(field.type)
    ? field.type.find((value) => value !== 'null')
    : field.type;
  return type ?? 'string';
}

function isNullable(field: AddonConfigField): boolean {
  return (
    (Array.isArray(field.type) && field.type.includes('null')) ||
    !!field.enum?.includes(null) ||
    !!field.oneOf?.some((choice) => choice.const === null)
  );
}

type Choice = { value: string; label: string; raw: unknown };

/** Choix d’une liste déroulante : `oneOf` avec libellés, sinon `enum`, sinon aucun. */
function choicesOf(field: AddonConfigField): Choice[] | null {
  if (field.format === HOME_ASSISTANT_ENTITY_FORMAT && !field.oneOf?.length) return [];
  if (field.oneOf?.length && field.oneOf.every((choice) => 'const' in choice))
    return field.oneOf
      .filter((choice) => choice.const !== null)
      .map((choice) => ({
        value: String(choice.const),
        label: choice.title ?? String(choice.const),
        raw: choice.const,
      }));
  if (field.enum?.length)
    return field.enum
      .filter((value) => value !== null)
      .map((value) => ({ value: String(value), label: String(value), raw: value }));
  if (baseType(field) === 'boolean' && isNullable(field))
    return [
      { value: 'true', label: 'Oui', raw: true },
      { value: 'false', label: 'Non', raw: false },
    ];
  return null;
}

/** Libellé du choix « vide » d’une liste déroulante facultative. */
function noneLabel(field: AddonConfigField): string {
  return field.oneOf?.find((choice) => choice.const === null)?.title ?? 'Aucun';
}

/** Texte saisi vers la valeur du réglage, selon le type du champ. */
function fromText(field: AddonConfigField, text: string): unknown {
  // Un `oneOf` sans type peut contenir des nombres ou des booléens. Le navigateur
  // renvoie du texte, mais la configuration doit conserver le type déclaré.
  const choice = choicesOf(field)?.find((item) => item.value === text);
  if (choice) return choice.raw;
  const raw = text.trim();
  const type = baseType(field);
  if (raw === '') return isNullable(field) || type !== 'string' ? null : '';
  if (type === 'integer') return Number(raw);
  if (type === 'number') {
    // « 45,75 » comme « 45.75 » ; une saisie illisible part telle quelle et le contrôle du
    // serveur la signale sous le champ (« Nombre attendu. »).
    const value = parseDecimal(raw);
    return Number.isFinite(value) ? value : raw;
  }
  if (type === 'boolean') return raw === 'true';
  return raw;
}

/** Valeur du réglage vers le texte affiché ; un nombre décimal avec la virgule. */
function toText(field: AddonConfigField, value: unknown): string {
  if (value === null || value === undefined) return '';
  return baseType(field) === 'number' && typeof value === 'number' && !choicesOf(field)
    ? decimalText(value)
    : String(value);
}

/**
 * Une liste répétée se garde dans le formulaire en JSON : un tableau de textes, ou de lignes
 * `{ propriété: texte }` pour une liste d’objets.
 */
type ListRow = string | Record<string, string>;

function itemProperties(field: AddonConfigField): [string, AddonConfigField][] | null {
  const item = field.items ?? {};
  return baseType(item) === 'object' ? Object.entries(item.properties ?? {}) : null;
}

function listRows(text: string): ListRow[] {
  try {
    const rows = JSON.parse(text || '[]') as unknown;
    return Array.isArray(rows) ? (rows as ListRow[]) : [];
  } catch {
    return [];
  }
}

function newRow(field: AddonConfigField): ListRow {
  const blank = (cell: AddonConfigField) =>
    cell.format === HOME_ASSISTANT_ENTITY_FORMAT || isNullable(cell)
      ? ''
      : baseType(cell) === 'boolean' && !choicesOf(cell)
        ? 'false'
        : (choicesOf(cell)?.[0]?.value ?? '');
  const properties = itemProperties(field);
  return properties
    ? Object.fromEntries(properties.map(([key, cell]) => [key, blank(cell)]))
    : blank(field.items ?? {});
}

/** Libellé et exemple viennent du config.schema.json du module (title, examples). */
function labelOf(name: string, field: AddonConfigField): string {
  return field.title ?? name;
}

function exampleOf(field: AddonConfigField): string | undefined {
  const example = field.examples?.[0];
  if (typeof example === 'number') return 'ex. ' + decimalText(example);
  return typeof example === 'string' ? 'ex. ' + example : undefined;
}

/** Un fuseau horaire se choisit dans la liste du navigateur plutôt que de se taper. */
function isTimeZone(name: string): boolean {
  return /^time_?zone$/iu.test(name);
}

function toForm(
  definition: AddonDefinitionView,
  config: Record<string, unknown> | undefined,
): Record<string, string> {
  // Un exemple livré avec le module ne donne jamais accès à un appareil du foyer.
  const initialText = (field: AddonConfigField, value: unknown) =>
    !config && field.format === HOME_ASSISTANT_ENTITY_FORMAT ? '' : toText(field, value);
  const form: Record<string, string> = {};
  for (const [name, field] of Object.entries(definition.configSchema.properties ?? {})) {
    const value = (config ?? definition.configDefaults)[name];
    if (baseType(field) === 'array') {
      const properties = itemProperties(field);
      const items = Array.isArray(value) ? value : [];
      form[name] = JSON.stringify(
        items.map((item): ListRow =>
          properties
            ? Object.fromEntries(
                properties.map(([key, cell]) => [
                  key,
                  initialText(cell, (item as Record<string, unknown> | null)?.[key]),
                ]),
              )
            : initialText(field.items ?? {}, item),
        ),
      );
    } else form[name] = initialText(field, value);
  }
  return form;
}

function toConfig(
  definition: AddonDefinitionView,
  form: Record<string, string>,
): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  for (const [name, field] of Object.entries(definition.configSchema.properties ?? {})) {
    if (baseType(field) === 'array') {
      const properties = itemProperties(field);
      config[name] = listRows(form[name] ?? '').map((row) =>
        properties
          ? Object.fromEntries(
              properties.map(([key, cell]) => [
                key,
                fromText(cell, typeof row === 'string' ? '' : (row[key] ?? '')),
              ]),
            )
          : fromText(field.items ?? {}, typeof row === 'string' ? row : ''),
      );
    } else config[name] = fromText(field, form[name] ?? '');
  }
  return config;
}

export function InstanceForm({
  defaultProfileId = null,
  definition: declared,
  profiles,
  instance,
  siblings = [],
  run,
  onDone,
  onCancel,
}: {
  definition: AddonDefinitionView;
  profiles: Profile[];
  instance?: AddonInstanceView;
  /** Sources du même module, pour signaler un identifiant déjà pris. */
  siblings?: AddonInstanceView[];
  defaultProfileId?: string | null;
  run: RunAction;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const { definition, note: entityNote } = useModuleEntities(declared);
  const [label, setLabel] = useState(instance?.label ?? '');
  const [ref, setRef] = useState(instance?.ref ?? '');
  // Tant que l’identifiant n’a pas été modifié à la main, il suit le nom affiché.
  const [refEdited, setRefEdited] = useState(!!instance?.ref);
  const [owner, setOwner] = useState(
    instance ? (instance.profileId ?? '') : (defaultProfileId ?? ''),
  );
  const [enabled, setEnabled] = useState(instance?.enabled ?? true);
  const [displayEnabled, setDisplayEnabled] = useState(instance?.displayEnabled ?? false);
  const [form, setForm] = useState<Record<string, string>>(() =>
    toForm(definition, instance?.config),
  );
  // Météo Concept donne la priorité au code INSEE. Conserver les deux brouillons tant
  // que le formulaire est ouvert, mais n'envoyer que le mode de localisation choisi.
  const weather =
    definition.id === 'weather' && ['insee', 'lat', 'lon'].every((name) => name in form);
  const [coordinates, setCoordinates] = useState(() => !form.insee && !!(form.lat || form.lon));
  const [queries, setQueries] = useState<Record<string, string>>({});
  const perSourceSecrets = useMemo(
    () => (definition.secrets ?? []).filter((secret) => secret.perSource && secret.name),
    [definition.secrets],
  );
  // Valeurs saisies pour les jetons propres à la source ; null signifie effacement demandé.
  const [secretValues, setSecretValues] = useState<Record<string, string | null>>({});
  const [replacingSecrets, setReplacingSecrets] = useState<Record<string, boolean>>({});
  // Erreurs par champ renvoyées par le serveur ; un champ modifié perd la sienne.
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(false);
  const pendingFocus = useRef<string | undefined>(undefined);
  // Attendre que le formulaire ne soit plus inerte et que le message du champ soit affiché.
  useLayoutEffect(() => {
    if (checking || !pendingFocus.current) return;
    document.getElementById(pendingFocus.current)?.focus();
    pendingFocus.current = undefined;
  }, [checking, errors]);
  // Formulaire refermé pendant la vérification (changement de rubrique par exemple) :
  // rien ne doit plus être enregistré.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Un champ modifié perd aussi les erreurs de ses lignes (« jours/0/bac »).
  const clearError = (...names: string[]) =>
    setErrors((current) => {
      const stale = Object.keys(current).filter(
        (path) => path === '' || names.some((name) => path === name || path.startsWith(`${name}/`)),
      );
      if (stale.length === 0) return current;
      const next = { ...current };
      for (const path of stale) delete next[path];
      return next;
    });
  const setField = (name: string, value: string) => {
    setForm((current) => ({ ...current, [name]: value }));
    clearError(name);
  };
  const suffix = instance?.id ?? definition.id;
  // Exemple propre au module (`display.example`) : « Bus maison » n’a pas de sens pour l’heure.
  const example = definition.display?.example ?? { label: 'Ma source', ref: 'maison' };
  const snapshot = { label, ref, owner, enabled, displayEnabled, form, coordinates };
  const [initial] = useState(snapshot);
  useUnsavedChanges(
    JSON.stringify(snapshot) !== JSON.stringify(initial) ||
      Object.values(queries).some((query) => query.trim()) ||
      Object.values(secretValues).some((value) => value === null || !!value?.trim()),
  );
  // Les champs alimentés par la recherche assistée ne sont pas saisis à la main.
  const managed = new Set(
    definition.search
      .flatMap((field) => [field.target, field.labelTarget])
      .filter((name): name is string => Boolean(name)),
  );
  const suggestRef = (name: string) =>
    name.trim()
      ? refFromLabel(
          name,
          new Set(
            siblings
              .filter((sibling) => sibling.id !== instance?.id && sibling.ref)
              .map((sibling) => sibling.ref!),
          ),
        )
      : '';
  const refTaken = (candidate: string) =>
    duplicateRef(candidate, owner || null, siblings, instance?.id ?? null);
  const duplicate = refTaken(ref);
  const moduleFields = Object.entries(definition.configSchema.properties ?? {}).filter(
    ([name]) =>
      !managed.has(name) &&
      !(weather && (coordinates ? name === 'insee' : name === 'lat' || name === 'lon')),
  );
  const inputs = moduleFields.filter(([, field]) => baseType(field) !== 'boolean');
  const switches = moduleFields.filter(([, field]) => baseType(field) === 'boolean');
  const firstField = (inputs[0] ?? switches[0])?.[0];
  const hasModuleFields = definition.search.length > 0 || moduleFields.length > 0;
  const ownerName = profiles.find((profile) => profile.id === owner)?.name;
  const missingOwner = !!owner && !ownerName;
  const optionsSummary = [
    slug(ref) ? `identifiant ${slug(ref)}` : null,
    owner ? ownerName : 'le foyer',
    enabled ? null : 'désactivée',
  ]
    .filter(Boolean)
    .join(' · ');
  // Laissé vide, l’identifiant est tiré du nom à l’enregistrement : la phrase le montre déjà.
  const spoken = spokenPhrase(definition.display?.spoken, slug(ref) || suggestRef(label), label);
  const missingSelection = definition.search.find(
    (field) =>
      (definition.configSchema.required ?? []).includes(field.target) &&
      !isNullable(definition.configSchema.properties?.[field.target] ?? {}) &&
      !(form[field.target] ?? '').trim(),
  );
  const pendingSearch = definition.search.find((field) => queries[field.target]?.trim());
  const missingSecret = perSourceSecrets.find((secret) => {
    const name = secret.name!;
    return (
      !secret.optional &&
      !secret.configured &&
      !instance?.secrets?.[name]?.configured &&
      !secretValues[name]?.trim()
    );
  });
  const instruction = pendingSearch
    ? `Dans « ${pendingSearch.label} », choisissez un résultat ou effacez votre recherche.`
    : missingSelection
      ? `Choisissez un résultat pour « ${missingSelection.label} ».`
      : missingSecret
        ? `Renseignez ${missingSecret.label} pour cette source.`
        : !label.trim()
          ? 'Donnez un nom à cette source.'
          : null;
  const secretErrors = new Map<string, string>();
  for (const [name, value] of Object.entries(secretValues)) {
    if (!value) continue;
    const message = secretValueError(value);
    if (message) secretErrors.set(name, message);
  }
  const canSave = !instruction && !secretErrors.size && !missingOwner && !duplicate && !checking;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setChecking(true);
    try {
      await save();
    } finally {
      if (alive.current) setChecking(false);
    }
  }

  async function save() {
    const config = toConfig(definition, form);
    if (weather) {
      if (coordinates) config.insee = null;
      else {
        config.insee = form.insee?.trim().toUpperCase() || null;
        // Une ancienne source peut contenir les deux localisations. Un simple changement
        // de nom ne doit pas supprimer les coordonnées déjà enregistrées.
        if (!instance || !config.insee || config.insee !== instance.config.insee) {
          config.lat = null;
          config.lon = null;
        } else {
          config.lat = instance.config.lat;
          config.lon = instance.config.lon;
        }
      }
    }
    // Renvoyer les réglages, le profil ou la référence invalide le dernier relevé.
    // Une mise à jour du schéma, elle, doit bien enregistrer la configuration migrée.
    const configChanged =
      !instance ||
      instance.configVersion !== definition.configVersion ||
      JSON.stringify(config) !== JSON.stringify(toConfig(definition, initial.form));
    let found: AddonConfigError[] = [];
    if (configChanged) {
      try {
        found = (await api.validateAddonConfig(definition.id, config)).errors;
      } catch {
        // Contrôle indisponible : l’enregistrement revalide de toute façon côté serveur.
      }
    }
    if (!alive.current) return;
    if (found.length > 0) {
      const next: Record<string, string> = {};
      for (const error of found) {
        // La validation du module rattache l’alternative code ou coordonnées au code.
        if (weather && coordinates && error.path === 'insee') {
          if (!form.lat?.trim()) next.lat ??= 'Renseignez la latitude.';
          if (!form.lon?.trim()) next.lon ??= 'Renseignez la longitude.';
        } else next[error.path] ??= error.message;
      }
      pendingFocus.current = fieldId(Object.keys(next).find(Boolean));
      setErrors(next);
      return;
    }
    setErrors({});
    const profileId = owner || null;
    const trimmedRef = slug(ref) || null;
    const secretsPayload: Record<string, string | null> = {};
    for (const secret of perSourceSecrets) {
      const name = secret.name!;
      if (name in secretValues) {
        const raw = secretValues[name];
        if (raw === null) secretsPayload[name] = null;
        else if (typeof raw === 'string' && raw.trim() !== '') secretsPayload[name] = raw.trim();
      }
    }
    const hasSecretChanges = Object.keys(secretsPayload).length > 0;
    const options = { key: `source:${definition.id}:${instance?.id ?? 'new'}` };
    if (instance) {
      const patch: AddonInstancePatch = {};
      if (label.trim() !== initial.label) patch.label = label.trim();
      if (ref !== initial.ref) patch.ref = trimmedRef;
      if (owner !== initial.owner) patch.profileId = profileId;
      if (enabled !== initial.enabled) patch.enabled = enabled;
      if (definition.ambient && displayEnabled !== initial.displayEnabled)
        patch.displayEnabled = displayEnabled;
      if (configChanged) patch.config = config;
      if (hasSecretChanges) patch.secrets = secretsPayload;
      if (
        Object.keys(patch).length &&
        !(await run(
          'Source enregistrée.',
          () => api.updateAddonInstance(instance.id, patch),
          options,
        ))
      )
        return;
    } else {
      const done = await run(
        'Source ajoutée.',
        () =>
          api.createAddonInstance({
            addonId: definition.id,
            enabled,
            displayEnabled: definition.ambient && displayEnabled,
            profileId,
            ref: trimmedRef,
            label: label.trim(),
            config,
            ...(hasSecretChanges ? { secrets: secretsPayload } : {}),
          }),
        options,
      );
      if (!done) return;
    }
    await onDone();
  }

  /** Identifiant du premier champ signalé, recherche assistée comprise. */
  function fieldId(name: string | undefined) {
    if (!name) return;
    const search = definition.search.find(
      (field) => field.target === name || field.labelTarget === name,
    );
    const [field, ...path] = name.split('/');
    return search
      ? `search-${definition.id}-${search.kind}-${suffix}`
      : [field, suffix, ...path].join('-');
  }

  return (
    <form
      className="min-w-0 space-y-4 rounded-lg border border-dashed p-3 wrap-anywhere sm:p-4 aria-busy:opacity-70"
      aria-busy={checking}
      inert={checking}
      // Les erreurs viennent du contrôle serveur, en français et sous chaque champ.
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      {definition.search.length > 0 && (
        <div className="space-y-3">
          {definition.search.map((field, index) => (
            <SearchPicker
              autoFocus={index === 0}
              key={`${field.kind}:${field.dependsOn ? form[field.dependsOn] : ''}`}
              // Suffixe de la source, comme les autres champs : deux formulaires du même module
              // ouverts ensemble ne partagent pas d’identifiant.
              id={`search-${definition.id}-${field.kind}-${suffix}`}
              definition={definition}
              field={field}
              values={form}
              query={queries[field.target] ?? ''}
              onQueryChange={(query) =>
                setQueries((current) => ({ ...current, [field.target]: query }))
              }
              error={
                errors[field.target] ?? (field.labelTarget ? errors[field.labelTarget] : undefined)
              }
              allowClear={isNullable(definition.configSchema.properties?.[field.target] ?? {})}
              onSelect={(result) => {
                const next = {
                  ...form,
                  [field.target]: result.id,
                  ...(field.labelTarget ? { [field.labelTarget]: result.label } : {}),
                };
                const changed = new Set([field.target]);
                if (form[field.target] !== result.id) {
                  for (const target of changed) {
                    for (const dependent of definition.search) {
                      if (dependent.dependsOn !== target || changed.has(dependent.target)) continue;
                      next[dependent.target] = '';
                      if (dependent.labelTarget) next[dependent.labelTarget] = '';
                      changed.add(dependent.target);
                    }
                  }
                }
                const remaining = { ...queries };
                for (const target of changed) delete remaining[target];
                setQueries(remaining);
                clearError(
                  ...definition.search
                    .filter((item) => changed.has(item.target))
                    .flatMap((item) =>
                      item.labelTarget ? [item.target, item.labelTarget] : [item.target],
                    ),
                );
                setForm(next);
              }}
            />
          ))}
        </div>
      )}
      {weather && (
        <Field id={`location-${suffix}`} label="Localiser la commune">
          <NativeSelect
            id={`location-${suffix}`}
            wrapperClassName="w-full"
            value={coordinates ? 'coordinates' : 'insee'}
            onChange={(event) => {
              setCoordinates(event.target.value === 'coordinates');
              clearError('insee', 'lat', 'lon');
            }}
          >
            <NativeSelectOption value="insee">Avec le code INSEE</NativeSelectOption>
            <NativeSelectOption value="coordinates">
              Avec la latitude et la longitude
            </NativeSelectOption>
          </NativeSelect>
        </Field>
      )}
      {entityNote && (
        <p className="text-sm text-muted-foreground" role="status">
          {entityNote}
        </p>
      )}
      {/* Champs saisis d’abord, interrupteurs oui ou non ensuite, chacun dans sa grille. */}
      {[inputs, switches].map((fields) => {
        if (fields.length === 0) return null;
        return (
          <div
            key={fields === switches ? 'switches' : 'fields'}
            className={
              fields.length === 1 ? 'grid min-w-0 gap-4' : 'grid min-w-0 gap-4 sm:grid-cols-2'
            }
          >
            {fields.map(([name, field]) =>
              baseType(field) === 'array' ? (
                <ListField
                  key={name}
                  id={`${name}-${suffix}`}
                  name={name}
                  field={field}
                  value={form[name] ?? '[]'}
                  errorAt={(path) => errors[path]}
                  onChange={(value) => setField(name, value)}
                />
              ) : (
                <ConfigField
                  key={name}
                  autoFocus={definition.search.length === 0 && name === firstField}
                  id={`${name}-${suffix}`}
                  name={name}
                  field={
                    weather && name === 'insee'
                      ? {
                          ...field,
                          description:
                            'Code de la commune, différent du code postal. Pour Paris, indiquez 75056.',
                        }
                      : weather && (name === 'lat' || name === 'lon')
                        ? { ...field, description: undefined }
                        : field
                  }
                  required={(definition.configSchema.required ?? []).includes(name)}
                  value={form[name] ?? ''}
                  error={errors[name]}
                  onChange={(value) => setField(name, value)}
                />
              ),
            )}
          </div>
        );
      })}
      {perSourceSecrets.length > 0 && (
        <div className="space-y-3">
          {perSourceSecrets.map((secret) => {
            const name = secret.name!;
            const existing = instance?.secrets?.[name];
            const configured = Boolean(existing?.configured);
            const cleared = secretValues[name] === null;
            const replacing = Boolean(replacingSecrets[name]);
            const canClear = Boolean(secret.optional || secret.configured);
            const rawLabel = secret.label.replace(/^(un|une)\s+/iu, '');
            const title = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
            const inputId = `secret-${name}-${suffix}`;
            const requiredHere = !secret.optional && !secret.configured;
            // Une source qui utilise déjà le jeton du module n’a rien à demander.
            if (!requiredHere && !configured && !replacing)
              return (
                <Button
                  key={name}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReplacingSecrets((current) => ({ ...current, [name]: true }))}
                >
                  <Plus /> {title} pour cette source uniquement
                </Button>
              );
            return (
              <Field
                key={name}
                id={inputId}
                error={secretErrors.get(name)}
                label={
                  <>
                    {title}
                    {requiredHere && (
                      <span className="text-muted-foreground" aria-hidden="true">
                        *
                      </span>
                    )}
                  </>
                }
                help={
                  configured && replacing
                    ? 'Laissez vide pour conserver le jeton actuel de cette source.'
                    : configured && !cleared
                      ? 'Cette source utilise son propre jeton.'
                      : secret.configured
                        ? 'Cette source utilise le jeton du module si vous laissez ce champ vide.'
                        : secret.optional
                          ? 'Ce jeton est facultatif et propre à cette source.'
                          : 'Jeton obligatoire pour cette source. Seuls les derniers caractères resteront visibles.'
                }
              >
                {configured && !replacing && !cleared ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-muted-foreground">
                      {existing?.hint ? `Configuré · …${existing.hint}` : 'Configuré'}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReplacingSecrets((current) => ({ ...current, [name]: true }));
                        setSecretValues((current) => ({ ...current, [name]: '' }));
                      }}
                    >
                      Remplacer
                    </Button>
                    {canClear && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSecretValues((current) => ({ ...current, [name]: null }))}
                      >
                        Effacer
                      </Button>
                    )}
                  </div>
                ) : cleared ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-muted-foreground">
                      Sera effacé à l’enregistrement.
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setSecretValues((current) => {
                          const next = { ...current };
                          delete next[name];
                          return next;
                        })
                      }
                    >
                      Annuler
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id={inputId}
                      type="password"
                      autoComplete="off"
                      className="min-w-0 flex-1"
                      value={typeof secretValues[name] === 'string' ? secretValues[name] : ''}
                      aria-invalid={secretErrors.has(name) || undefined}
                      aria-describedby={
                        secretErrors.has(name)
                          ? `${inputId}-error ${inputId}-help`
                          : `${inputId}-help`
                      }
                      placeholder={configured ? 'Nouveau jeton' : 'Jeton de la source'}
                      onChange={(event) =>
                        setSecretValues((current) => ({ ...current, [name]: event.target.value }))
                      }
                    />
                    {(configured || !requiredHere) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setReplacingSecrets((current) => ({ ...current, [name]: false }));
                          setSecretValues((current) => {
                            const next = { ...current };
                            delete next[name];
                            return next;
                          });
                        }}
                      >
                        Annuler
                      </Button>
                    )}
                  </div>
                )}
              </Field>
            );
          })}
        </div>
      )}
      <div className="min-w-0 border-t pt-4">
        <Field
          id={`label-${suffix}`}
          label="Nom affiché"
          help={
            spoken
              ? `Pour l’obtenir à la voix, dites : « ${spoken} ».`
              : 'Choisissez un nom simple à prononcer.'
          }
        >
          <Input
            id={`label-${suffix}`}
            autoFocus={!hasModuleFields}
            autoComplete="off"
            value={label}
            maxLength={80}
            required
            onChange={(event) => {
              setLabel(event.target.value);
              if (!refEdited) setRef(suggestRef(event.target.value));
            }}
            placeholder={'Par exemple, ' + example.label}
          />
        </Field>
      </div>
      {definition.ambient && (
        <div className="flex items-start gap-3 rounded-md border p-3">
          <Switch
            id={`display-${suffix}`}
            aria-describedby={`display-${suffix}-help`}
            checked={displayEnabled}
            onCheckedChange={setDisplayEnabled}
          />
          <div className="min-w-0 space-y-1">
            <Label className="leading-snug" htmlFor={`display-${suffix}`}>
              Afficher en permanence sur le miroir
            </Label>
            <p
              id={`display-${suffix}-help`}
              className="text-xs leading-relaxed text-muted-foreground"
            >
              {!enabled
                ? 'La source est désactivée. Réactivez-la dans les options pour permettre son affichage.'
                : owner
                  ? 'La source s’affiche quand la caméra reconnaît le visage de son propriétaire. Les personnes à proximité peuvent aussi la voir.'
                  : 'La source s’affiche pour le foyer. Pour la garder visible en veille, ouvrez Modules → Sur le miroir.'}
            </p>
          </div>
        </div>
      )}
      <FormOptions
        title="Options de la source"
        summary={optionsSummary}
        forceOpen={duplicate !== null || missingOwner}
      >
        <Field
          id={`ref-${suffix}`}
          label="Identifiant"
          help="Le nom fournit automatiquement cet identifiant. Modifiez-le pour choisir une autre formule à la voix."
          error={duplicate ? `Identifiant déjà utilisé par « ${duplicate.label} ».` : undefined}
        >
          <Input
            id={`ref-${suffix}`}
            autoComplete="off"
            spellCheck={false}
            value={ref}
            maxLength={64}
            onChange={(event) => {
              setRefEdited(true);
              setRef(typingSlug(event.target.value));
            }}
            onBlur={() => setRef((current) => slug(current))}
            placeholder={'ex. ' + example.ref}
          />
        </Field>
        <Field
          id={`owner-${suffix}`}
          label="Propriétaire"
          help="Gardez « Le foyer » pour partager cette source ou choisissez une personne pour lui en réserver l’accès."
          error={
            missingOwner
              ? 'Cette personne ne fait plus partie du foyer. Choisissez un autre propriétaire.'
              : undefined
          }
        >
          <OwnerSelect
            id={`owner-${suffix}`}
            value={owner}
            onChange={setOwner}
            profiles={
              missingOwner
                ? [...profiles, { id: owner, name: 'Personne supprimée', createdAt: 0 }]
                : profiles
            }
          />
        </Field>
        <Field
          id={`enabled-${suffix}`}
          label="État"
          help="Désactiver la source conserve ses réglages et suspend son utilisation."
        >
          <EnabledSelect id={`enabled-${suffix}`} value={enabled} onChange={setEnabled} />
        </Field>
      </FormOptions>
      {Object.keys(errors).length > 0 && (
        <p className="text-sm text-destructive" role="alert">
          {errors[''] ?? 'Réglage incomplet : corrigez les champs signalés.'}
        </p>
      )}
      {instruction && (
        <p
          id={`source-instruction-${suffix}`}
          className="text-xs text-muted-foreground"
          role="status"
        >
          {instruction}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={!canSave}
          aria-describedby={instruction ? `source-instruction-${suffix}` : undefined}
        >
          <Check />
          {checking ? 'Enregistrement…' : instance ? 'Enregistrer' : 'Ajouter'}
        </Button>
        {/* Grisé pendant la vérification : elle enchaîne sur l’enregistrement. */}
        <Button type="button" variant="ghost" size="sm" disabled={checking} onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </form>
  );
}

function SearchPicker({
  autoFocus = false,
  id,
  definition,
  field,
  values,
  query,
  onQueryChange,
  error,
  allowClear,
  onSelect,
}: {
  autoFocus?: boolean;
  id: string;
  definition: AddonDefinitionView;
  field: AddonSearchFieldView;
  values: Record<string, string>;
  query: string;
  onQueryChange: (value: string) => void;
  error?: string;
  allowClear: boolean;
  onSelect: (result: AddonSearchResultView) => void;
}) {
  const errorId = `${id}-error`;
  const [results, setResults] = useState<AddonSearchResultView[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const requestId = useRef(0);
  useEffect(
    () => () => {
      requestId.current++;
    },
    [],
  );
  const dependencyMissing = field.dependsOn ? !(values[field.dependsOn] ?? '').trim() : false;
  const dependency = definition.search.find((candidate) => candidate.target === field.dependsOn);
  const selected = (field.labelTarget && values[field.labelTarget]) || values[field.target];
  const help = dependencyMissing
    ? `Choisissez d’abord « ${dependency?.label ?? 'le champ précédent'} ».`
    : definition.id === 'transit' && field.kind === 'place'
      ? 'Tapez au moins trois caractères, puis choisissez un arrêt parmi les résultats.'
      : definition.id === 'transit' && field.kind === 'route'
        ? 'Sans choix, toutes les directions sont incluses. Lancez une recherche vide pour voir la liste.'
        : 'Tapez quelques lettres puis choisissez un résultat.';

  async function search() {
    if (dependencyMissing || busy) return;
    const id = ++requestId.current;
    setBusy(true);
    setNote(null);
    setResults([]);
    try {
      const response = await api.searchAddon(definition.id, {
        kind: field.kind,
        query: query.trim(),
        values,
      });
      if (id !== requestId.current) return;
      setResults(response.results);
      if (response.results.length === 0) setNote('Aucun résultat.');
    } catch (failure) {
      if (id === requestId.current) setNote(errorMessage(failure));
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{field.label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={id}
          className="min-w-0 flex-1 basis-44"
          type="search"
          autoComplete="off"
          autoFocus={autoFocus}
          value={query}
          disabled={dependencyMissing}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${errorId} ${id}-help` : `${id}-help`}
          placeholder={field.placeholder}
          onChange={(event) => {
            // Une réponse tardive ne correspond déjà plus aux lettres visibles.
            requestId.current++;
            setBusy(false);
            setResults([]);
            setNote(null);
            onQueryChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void search();
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || dependencyMissing}
          onClick={() => void search()}
        >
          <Search />
          {busy ? 'Recherche…' : 'Chercher'}
        </Button>
      </div>
      <p
        className="text-xs leading-relaxed text-muted-foreground"
        id={`${id}-help`}
        aria-live="polite"
      >
        {selected ? (
          <>
            Choix actuel · <span className="font-medium text-foreground">{selected}</span>
          </>
        ) : (
          help
        )}
      </p>
      {allowClear && selected && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            requestId.current++;
            setBusy(false);
            setResults([]);
            setNote(null);
            onSelect({ id: '', label: '' });
          }}
        >
          {field.clearLabel ?? 'Effacer la sélection'}
        </Button>
      )}
      {error && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
      {note && (
        <p className="text-xs text-muted-foreground" role="status">
          {note}
        </p>
      )}
      {results.length > 0 && (
        <ul className="divide-y rounded-md border">
          {results.map((result) => (
            <li key={result.id}>
              <button
                type="button"
                className="flex w-full min-w-0 flex-col items-start justify-between gap-1 px-3 py-2 text-left text-sm hover:bg-secondary/50 sm:flex-row sm:gap-3"
                onClick={() => {
                  onSelect(result);
                  setResults([]);
                  setNote(null);
                }}
              >
                <span className="min-w-0">{result.label}</span>
                {result.detail && (
                  <span className="text-xs text-muted-foreground">{result.detail}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ConfigField({
  id,
  name,
  field,
  required,
  value,
  error,
  autoFocus = false,
  onChange,
}: {
  id: string;
  name: string;
  field: AddonConfigField;
  required: boolean;
  value: string;
  error?: string;
  autoFocus?: boolean;
  onChange: (value: string) => void;
}) {
  const type = baseType(field);
  const nullable = isNullable(field);
  const range =
    field.minimum !== undefined && field.maximum !== undefined
      ? `De ${field.minimum.toLocaleString('fr-FR')} à ${field.maximum.toLocaleString('fr-FR')}.`
      : undefined;
  const help = field.description ?? range;
  // Plus de 400 fuseaux à ranger : seulement quand la valeur change, pas à chaque frappe
  // dans un autre champ du formulaire.
  const choices = choicesOf(field);
  const timeZone = isTimeZone(name) && !choices;
  const zoneGroups = useMemo(() => (timeZone ? timeZoneGroups(value) : []), [timeZone, value]);
  if (type === 'boolean' && !choices) {
    // Interrupteur : un réglage oui ou non se lit et se change d’un geste.
    const described = [error ? `${id}-error` : '', help ? `${id}-help` : '']
      .filter(Boolean)
      .join(' ');
    return (
      <div className="flex min-w-0 items-start gap-3 rounded-md border p-3">
        <Switch
          id={id}
          autoFocus={autoFocus}
          checked={value === 'true'}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          onCheckedChange={(checked) => onChange(checked ? 'true' : 'false')}
        />
        <div className="min-w-0 space-y-1">
          <Label className="leading-snug" htmlFor={id}>
            {labelOf(name, field)}
          </Label>
          {error && (
            <p id={`${id}-error`} className="text-xs text-destructive">
              {error}
            </p>
          )}
          {help && (
            <p id={`${id}-help`} className="text-xs text-muted-foreground">
              {help}
            </p>
          )}
        </div>
      </div>
    );
  }
  return (
    <Field
      id={id}
      className="min-w-0"
      label={
        <>
          {labelOf(name, field)}
          {required && !nullable && (
            <span className="text-muted-foreground" aria-hidden="true">
              *
            </span>
          )}
        </>
      }
      help={help}
      error={error}
    >
      {timeZone ? (
        <NativeSelect
          id={id}
          wrapperClassName="w-full"
          className="w-full"
          autoFocus={autoFocus}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {(nullable || !value) && (
            <NativeSelectOption value="">
              {nullable ? noneLabel(field) : 'Choisir…'}
            </NativeSelectOption>
          )}
          {zoneGroups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.zones.map((zone) => (
                <NativeSelectOption key={zone.value} value={zone.value}>
                  {zone.label}
                </NativeSelectOption>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
      ) : choices ? (
        <ChoiceSelect
          id={id}
          field={field}
          value={value}
          autoFocus={autoFocus}
          onChange={onChange}
        />
      ) : type === 'number' ? (
        <DecimalInput
          id={id}
          autoFocus={autoFocus}
          value={value}
          required={required && !nullable}
          onChange={(event) => onChange(event.target.value)}
          placeholder={exampleOf(field) ?? (nullable ? 'Facultatif' : undefined)}
        />
      ) : (
        <Input
          id={id}
          autoFocus={autoFocus}
          value={value}
          inputMode={type === 'integer' ? 'numeric' : 'text'}
          pattern={field.pattern}
          maxLength={field.maxLength}
          min={field.minimum}
          max={field.maximum}
          type={type === 'integer' ? 'number' : 'text'}
          step={type === 'integer' ? 1 : undefined}
          required={required && !nullable}
          onChange={(event) => onChange(event.target.value)}
          placeholder={exampleOf(field) ?? (nullable ? 'Facultatif' : undefined)}
        />
      )}
    </Field>
  );
}

/** Liste déroulante d’un champ à choix ; « Aucun » en tête si le champ est facultatif. */
function ChoiceSelect({
  id,
  field,
  value,
  autoFocus = false,
  'aria-invalid': invalid,
  'aria-describedby': described,
  onChange,
}: {
  id: string;
  field: AddonConfigField;
  value: string;
  autoFocus?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  onChange: (value: string) => void;
}) {
  const choices = choicesOf(field) ?? [];
  // Une valeur enregistrée qui n’est plus proposée reste visible, pour être corrigée.
  const entity = field.format === HOME_ASSISTANT_ENTITY_FORMAT;
  const unknown = value && !choices.some((choice) => choice.value === value);
  return (
    <NativeSelect
      id={id}
      wrapperClassName="w-full"
      className="w-full"
      autoFocus={autoFocus}
      value={value}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={described}
      onChange={(event) => onChange(event.target.value)}
    >
      {(isNullable(field) || !value) && (
        <NativeSelectOption value="">
          {isNullable(field) ? noneLabel(field) : 'Choisir…'}
        </NativeSelectOption>
      )}
      {unknown && (
        <NativeSelectOption value={value}>
          {value} {entity ? '(hors sélection)' : '(non proposé)'}
        </NativeSelectOption>
      )}
      {choices.map((choice) => (
        <NativeSelectOption key={choice.value} value={choice.value}>
          {choice.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** Une cellule d’une ligne de liste : choix, oui-non, nombre ou texte. */
function CellInput({
  id,
  label,
  field,
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  field: AddonConfigField;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const type = baseType(field);
  const errorId = `${id}-error`;
  return (
    <div className="min-w-0 flex-1 basis-full space-y-1 sm:basis-32">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {choicesOf(field) ? (
        <ChoiceSelect
          id={id}
          field={field}
          value={value}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          onChange={onChange}
        />
      ) : type === 'boolean' ? (
        <div className="flex h-9 items-center">
          <Switch
            id={id}
            checked={value === 'true'}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onCheckedChange={(checked) => onChange(checked ? 'true' : 'false')}
          />
        </div>
      ) : type === 'number' ? (
        <DecimalInput
          id={id}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
          placeholder={exampleOf(field)}
        />
      ) : (
        <Input
          id={id}
          value={value}
          inputMode={type === 'integer' ? 'numeric' : 'text'}
          type={type === 'integer' ? 'number' : 'text'}
          maxLength={field.maxLength}
          min={field.minimum}
          max={field.maximum}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
          placeholder={exampleOf(field) ?? (isNullable(field) ? 'Facultatif' : undefined)}
        />
      )}
      {error && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Liste répétée (`type: "array"`) : une ligne par élément, une cellule par propriété d’un
 * élément objet, ajout et retrait dans les bornes `minItems` et `maxItems`.
 */
function ListField({
  id,
  name,
  field,
  value,
  errorAt,
  onChange,
}: {
  id: string;
  name: string;
  field: AddonConfigField;
  value: string;
  errorAt: (path: string) => string | undefined;
  onChange: (value: string) => void;
}) {
  const rows = listRows(value);
  const properties = itemProperties(field);
  const item = field.items ?? {};
  const max = field.maxItems ?? 20;
  const min = field.minItems ?? 0;
  const write = (next: ListRow[]) => onChange(JSON.stringify(next));
  const setCell = (index: number, key: string | null, text: string) =>
    write(
      rows.map((row, i) =>
        i !== index
          ? row
          : key === null
            ? text
            : { ...(typeof row === 'string' ? {} : row), [key]: text },
      ),
    );
  const error = errorAt(name);
  const help =
    field.description ??
    (max < 20 || min > 0 ? `De ${min} à ${max} ${max > 1 ? 'éléments' : 'élément'}.` : undefined);
  return (
    <fieldset
      className="col-span-full min-w-0 space-y-3 rounded-md border p-3"
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <legend className="px-1 text-sm font-medium">{labelOf(name, field)}</legend>
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
      {rows.length === 0 && (
        <p className="text-xs text-muted-foreground">Aucun élément pour l’instant.</p>
      )}
      {rows.map((row, index) => (
        <div key={index} className="flex flex-wrap items-start gap-2 border-b pb-2 last:border-b-0">
          {properties ? (
            properties.map(([key, cell]) => (
              <CellInput
                key={key}
                id={`${id}-${index}-${key}`}
                label={cell.title ?? key}
                field={cell}
                value={typeof row === 'string' ? '' : (row[key] ?? '')}
                error={errorAt(`${name}/${index}/${key}`)}
                onChange={(text) => setCell(index, key, text)}
              />
            ))
          ) : (
            <CellInput
              id={`${id}-${index}`}
              label={`${item.title ?? 'Élément'} ${index + 1}`}
              field={item}
              value={typeof row === 'string' ? row : ''}
              error={errorAt(`${name}/${index}`)}
              onChange={(text) => setCell(index, null, text)}
            />
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto sm:mt-5"
            disabled={rows.length <= min}
            aria-label={`Retirer la ligne ${index + 1}`}
            onClick={() => write(rows.filter((_, i) => i !== index))}
          >
            <Trash2 />
            <span className="sm:hidden">Retirer la ligne {index + 1}</span>
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={rows.length >= max}
        onClick={() => write([...rows, newRow(field)])}
      >
        <Plus />
        Ajouter
      </Button>
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
