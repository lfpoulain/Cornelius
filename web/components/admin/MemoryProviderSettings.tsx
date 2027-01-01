import { useState } from 'react';
import { Brain } from 'lucide-react';
import {
  defaultMemoryFallback,
  validCustomProviderSettings,
  type CustomProviderSettings,
  type CustomProviderView,
  type MemoryProvider,
} from '../../../shared/custom-provider';
import { voiceProviderKey, voiceProviderName } from '../../../shared/voice-provider';
import type { SecretView } from '../../../shared/types';
import { api } from '../../api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { SecretField, useServiceKeys } from './Secrets';
import { CollapsibleSection, Field, ResourceState } from './shared';
import { useAdminResource } from './useAdminResource';
import { useUnsavedChanges } from './unsaved';
import type { RunAction } from './types';

interface Props {
  run: RunAction;
  blocked: boolean;
}

export function MemoryProviderSettings(props: Props) {
  const resource = useAdminResource(api.customProvider);
  const { resource: keys, setUpdated } = useServiceKeys();
  return (
    <ResourceState resource={resource} loadingLabel="Lecture du fournisseur mémoire…">
      {(initial) => (
        <ResourceState resource={keys} loadingLabel="Lecture de l’accès…">
          {(secrets) => (
            <MemoryFields {...props} initial={initial} secrets={secrets} onChanged={setUpdated} />
          )}
        </ResourceState>
      )}
    </ResourceState>
  );
}

function settings({
  name,
  baseUrl,
  memoryModel,
  memoryProvider,
  memoryFallback,
}: CustomProviderSettings) {
  return { name, baseUrl, memoryModel, memoryProvider, memoryFallback };
}

function keyFor(provider: MemoryProvider) {
  return provider === 'custom' ? 'CUSTOM_OPENAI_API_KEY' : voiceProviderKey(provider);
}

function MemoryFields({
  initial,
  secrets,
  run,
  blocked,
  onChanged,
}: Props & {
  initial: CustomProviderView;
  secrets: SecretView[];
  onChanged: (next: SecretView[]) => void;
}) {
  const [saved, setSaved] = useState(settings(initial));
  const [form, setForm] = useState(saved);
  const [list, setList] = useState({ url: saved.baseUrl, models: initial.models });
  const [busy, setBusy] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const custom = form.memoryProvider === 'custom';
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  useUnsavedChanges(dirty);
  const models = list.url === form.baseUrl.trim() ? list.models : [];
  const secretFor = (provider: MemoryProvider) =>
    secrets.find((item) => item.env === keyFor(provider));
  const secret = secretFor(form.memoryProvider);
  const fallback = custom && form.memoryFallback !== 'none' ? secretFor(form.memoryFallback) : null;
  const keyField = (key: SecretView) => (
    <fieldset className="min-w-0 space-y-2" disabled={!!editingKey && editingKey !== key.env}>
      <legend className="font-medium">{key.label}</legend>
      {key.env !== 'CUSTOM_OPENAI_API_KEY' && !key.configured && (
        <p className="text-muted-foreground">
          Les autres fonctions qui utilisent ce fournisseur partagent cette clé.
        </p>
      )}
      <SecretField
        key={key.env + String(key.configured)}
        secret={key}
        run={run}
        onDraftChange={(dirty) => setEditingKey(dirty ? key.env : null)}
        onChanged={(next) => {
          if (key.env === 'CUSTOM_OPENAI_API_KEY') setList({ url: '', models: [] });
          onChanged(next);
          setEditingKey(null);
        }}
      />
    </fieldset>
  );
  const missingServer = custom && (!form.baseUrl.trim() || !form.memoryModel.trim());
  const invalid = custom && form.baseUrl.trim() && !validCustomProviderSettings(form);
  const available =
    !!secret?.configured && !missingServer && !invalid && (!fallback || fallback.configured);
  const summary =
    saved.memoryProvider === 'custom'
      ? 'Mon serveur · ' +
        (saved.memoryFallback === 'none'
          ? 'sans secours'
          : 'secours ' + voiceProviderName(saved.memoryFallback))
      : voiceProviderName(saved.memoryProvider);
  const missing = !secretFor(saved.memoryProvider)?.configured
    ? 'clé manquante : rien n’est retenu'
    : saved.memoryProvider === 'custom' && (!saved.baseUrl || !saved.memoryModel)
      ? 'serveur à compléter'
      : saved.memoryProvider === 'custom' &&
          saved.memoryFallback !== 'none' &&
          !secretFor(saved.memoryFallback)?.configured
        ? 'clé de secours manquante'
        : null;
  const discover = async () => {
    setBusy(true);
    const url = form.baseUrl.trim();
    try {
      await run('Liste des modèles reçue.', async () => {
        const result = await api.discoverCustomProviderModels(url);
        setList({ url, models: result.models });
      });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      await run('Fournisseur mémoire enregistré.', async () => {
        const next = settings(await api.saveCustomProvider(form));
        setSaved(next);
        setForm(next);
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <CollapsibleSection
      icon={Brain}
      title="Extraction des souvenirs"
      description={
        summary +
        (dirty
          ? ' · modifications non enregistrées'
          : missing
            ? ' · ' + missing
            : ' · après la conversation')
      }
      defaultOpen={false}
    >
      <fieldset
        disabled={busy}
        className="min-w-0 space-y-4 text-sm"
        aria-label="Fournisseur des souvenirs"
      >
        <p className="text-muted-foreground">
          Pour les personnes qui l’autorisent, ce service reçoit leurs paroles transcrites et leurs
          souvenirs après la conversation. Le choix du fournisseur vaut pour tout le foyer.
        </p>
        <Field id="custom-memoryProvider" label="Fournisseur mémoire">
          <NativeSelect
            id="custom-memoryProvider"
            wrapperClassName="w-full max-w-sm"
            disabled={!!editingKey}
            value={form.memoryProvider}
            onChange={(event) => {
              const memoryProvider = event.target.value as MemoryProvider;
              setForm({
                ...form,
                memoryProvider,
                memoryFallback: defaultMemoryFallback(memoryProvider),
              });
            }}
          >
            <NativeSelectOption value="openai">OpenAI (par défaut)</NativeSelectOption>
            <NativeSelectOption value="mistral">Mistral</NativeSelectOption>
            <NativeSelectOption value="custom">
              Mon serveur (API compatible OpenAI)
            </NativeSelectOption>
          </NativeSelect>
        </Field>
        {secret && keyField(secret)}
        {custom && (
          <>
            <Field
              id="custom-baseUrl"
              label="URL de base"
              error={invalid ? 'Vérifiez l’adresse HTTP ou HTTPS et le nom du modèle.' : null}
              help="Incluez /v1. La détection envoie la clé mémoire à cette adresse sans activer le serveur."
            >
              <Input
                id="custom-baseUrl"
                type="url"
                placeholder="http://serveur:port/v1"
                value={form.baseUrl}
                onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
              />
            </Field>
            <datalist id="custom-provider-models">
              {models.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
            <Field
              id="custom-memoryModel"
              label="Modèle mémoire"
              help={
                blocked
                  ? 'Détection indisponible pendant le blocage des services IA.'
                  : models.length
                    ? 'Choisissez un modèle dans la liste ou saisissez son nom.'
                    : 'Saisissez son nom ou détectez les modèles après avoir renseigné la clé et l’adresse.'
              }
            >
              <div className="flex flex-wrap gap-2">
                <Input
                  id="custom-memoryModel"
                  maxLength={160}
                  className="min-w-0 flex-[1_1_14rem]"
                  list="custom-provider-models"
                  value={form.memoryModel}
                  onChange={(event) => setForm({ ...form, memoryModel: event.target.value })}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    blocked ||
                    !!editingKey ||
                    !secret?.configured ||
                    !form.baseUrl.trim() ||
                    !!invalid
                  }
                  onClick={() => void discover()}
                >
                  Détecter les modèles
                </Button>
              </div>
            </Field>
            <Field
              id="custom-memoryFallback"
              label="Secours mémoire"
              help={
                form.memoryFallback === 'none'
                  ? 'En cas d’échec, aucun autre service ne reçoit ces données.'
                  : 'Si le serveur échoue, les paroles et souvenirs sont envoyés à ' +
                    voiceProviderName(form.memoryFallback) +
                    '.'
              }
            >
              <NativeSelect
                id="custom-memoryFallback"
                disabled={!!editingKey}
                value={form.memoryFallback}
                onChange={(event) =>
                  setForm({
                    ...form,
                    memoryFallback: event.target.value as CustomProviderSettings['memoryFallback'],
                  })
                }
              >
                <NativeSelectOption value="none">Aucun</NativeSelectOption>
                <NativeSelectOption value="openai">OpenAI</NativeSelectOption>
                <NativeSelectOption value="mistral">Mistral</NativeSelectOption>
              </NativeSelect>
            </Field>
            {fallback && keyField(fallback)}
          </>
        )}
        {dirty && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={!available || !!editingKey}
              className="h-auto whitespace-normal"
              onClick={() => void save()}
            >
              Enregistrer la configuration
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={!!editingKey}
              onClick={() => setForm(saved)}
            >
              Annuler
            </Button>
          </div>
        )}
      </fieldset>
    </CollapsibleSection>
  );
}
