import { useEffect, useState, type FormEvent } from 'react';
import {
  isOfficialLiveEndpoint,
  normalizeLiveBaseUrl,
  liveBaseUrlError,
  type LiveEndpointView,
} from '../../../shared/live-endpoint';
import { secretValueError } from '../../../shared/secrets';
import type { SecretView } from '../../../shared/types';
import { api } from '../../api';
import type { RunAction } from './types';
import { Field, Fold } from './shared';
import { SecretField } from './Secrets';
import { useUnsavedChanges } from './unsaved';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

/** Nom du serveur Live, tel que l’administration le montre. */
export function liveServerLabel(view: LiveEndpointView): string {
  if (view.kind === 'openai') return 'OpenAI';
  if (view.kind === 'localive') return 'Localive';
  return 'Serveur compatible';
}

/** Adresse et clé forment une seule demande. Une nouvelle adresse ne reçoit jamais la clé précédente. */
export function LiveEndpointSettings({
  view,
  run,
  busy,
  active,
  secret,
  onDirty,
  onSaved,
  onChanged,
}: {
  view: LiveEndpointView;
  run: RunAction;
  busy: boolean;
  active: boolean;
  secret: SecretView;
  onDirty: (editing: boolean) => void;
  onSaved: (view: LiveEndpointView) => void;
  onChanged: (secrets: SecretView[]) => void;
}) {
  const initial = view.kind === 'openai' ? (view.customBaseUrl ?? '') : view.effectiveBaseUrl;
  const [value, setValue] = useState(initial);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingKey, setEditingKey] = useState(false);
  const url = normalizeLiveBaseUrl(value);
  const changed = url !== initial;
  const legacy = url === view.customBaseUrl && !!view.legacyKey && !secret.configured;
  const needsKey =
    url !== view.customBaseUrl || (secret.configured ? secret.boundUrl !== url : !legacy);
  const dirty = changed || key.length > 0;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirty(dirty || editingKey || saving);
  }, [dirty, editingKey, saving, onDirty]);

  const error =
    liveBaseUrlError(value) ??
    (url && isOfficialLiveEndpoint(url)
      ? 'Pour utiliser OpenAI, choisissez « Distant » puis « OpenAI ».'
      : null);
  const keyError = needsKey ? secretValueError(key) : null;
  const canSave = !busy && !saving && !editingKey && !!url && !error && !keyError;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      await run(
        'Serveur Live enregistré.',
        async () => {
          const next = await api.saveLiveEndpoint(url, needsKey ? key : undefined);
          setValue(url);
          setKey('');
          try {
            if (needsKey) onChanged((await api.secrets()).secrets);
          } finally {
            onSaved(next);
          }
        },
        { key: 'voice-provider' },
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <form className="space-y-3" onSubmit={(event) => void save(event)}>
        <Field
          id="live-endpoint"
          label="Serveur Live"
          error={error}
          help="Indiquez l’adresse de votre serveur compatible avec l’API GPT Live, avec /v1."
        >
          <Input
            id="live-endpoint"
            disabled={busy || saving || editingKey}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            placeholder="http://192.168.1.50:8000/v1"
            value={value}
            onChange={(event) => {
              setKey('');
              setValue(event.target.value);
            }}
          />
        </Field>
        {needsKey && (
          <Field
            id="live-server-key"
            label={secret.label}
            error={key ? keyError : null}
            help={
              changed && secret.configured
                ? 'La nouvelle clé remplacera celle du serveur précédent. Utilisez une clé dédiée à cette adresse.'
                : 'Utilisez une clé dédiée à ce serveur. Sans authentification, saisissez une valeur fictive de huit caractères au moins.'
            }
          >
            <Input
              id="live-server-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="Clé dédiée au serveur"
              value={key}
              disabled={!url || !!error || busy || saving}
              onChange={(event) => setKey(event.target.value)}
            />
          </Field>
        )}
        {legacy && (
          <p className="text-sm break-words text-warning">
            Cette ancienne configuration transmet encore la clé OpenAI d’origine à ce serveur.
            Enregistrez une clé dédiée ci-dessous pour les séparer.
            {view.kind === 'localive' &&
              ' Pour utiliser un jeton Localive, choisissez directement Localive dans la liste.'}
          </p>
        )}
        {(!active || dirty || needsKey) && (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!canSave}>
              {active ? 'Enregistrer' : 'Utiliser ce serveur'}
            </Button>
            {dirty && (
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setValue(initial);
                  setKey('');
                }}
              >
                Annuler les modifications
              </Button>
            )}
          </div>
        )}
      </form>
      {!needsKey && (
        <Fold summary={secret.label} hint={legacy ? 'À séparer' : 'Renseignée'}>
          <SecretField
            key={String(secret.configured)}
            secret={secret}
            run={run}
            onDraftChange={setEditingKey}
            onChanged={onChanged}
          />
        </Fold>
      )}
    </div>
  );
}
