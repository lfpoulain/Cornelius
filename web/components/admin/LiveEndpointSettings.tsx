import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_LIVE_BASE_URL,
  liveBaseUrlError,
  type LiveEndpointView,
} from '../../../shared/live-endpoint';
import { api } from '../../api';
import type { RunAction } from './types';
import { Field } from './shared';
import { useUnsavedChanges } from './unsaved';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

/** Nom du serveur Live, tel que l’administration le montre. */
export function liveServerLabel(view: LiveEndpointView): string {
  if (view.kind === 'openai') return 'OpenAI';
  if (view.kind === 'localive') return 'Localive';
  return 'Serveur compatible';
}

function sourceLabel(view: LiveEndpointView): string {
  if (view.source === 'admin') return 'réglé ici';
  if (view.source === 'env') return 'fichier .env';
  return 'par défaut';
}

/** Serveur Live : OpenAI par défaut, ou un serveur compatible tenu à la maison (Localive…). */
export function LiveEndpointSettings({
  view,
  run,
  busy,
  onDirty,
  onSaved,
}: {
  view: LiveEndpointView;
  run: RunAction;
  busy: boolean;
  onDirty: (editing: boolean) => void;
  onSaved: (view: LiveEndpointView) => void;
}) {
  const [value, setValue] = useState(view.baseUrl);
  const dirty = value.trim() !== view.baseUrl;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  const error = value.trim() ? liveBaseUrlError(value) : null;
  const save = (baseUrl: string) =>
    run(
      baseUrl ? 'Serveur Live enregistré.' : 'Serveur Live par défaut rétabli.',
      async () => {
        const saved = await api.saveLiveEndpoint(baseUrl);
        setValue(saved.baseUrl);
        onSaved(saved);
      },
      { key: 'live-endpoint' },
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && !error && dirty) void save(value.trim());
  };
  return (
    <form className="space-y-3" onSubmit={submit}>
      <Field
        id="live-endpoint"
        label="Serveur Live"
        error={error}
        help={
          <>
            Si le champ reste vide, Cornelius utilise{' '}
            {view.envBaseUrl ? `le serveur du fichier .env (${view.envBaseUrl})` : 'OpenAI'}. Pour
            un serveur compatible, indiquez son adresse avec /v1. La clé OpenAI lui est envoyée.
            Pour Localive, choisissez directement ce fournisseur dans la liste.
          </>
        }
      >
        <Input
          id="live-endpoint"
          disabled={busy}
          type="url"
          inputMode="url"
          spellCheck={false}
          className="font-mono"
          placeholder={view.envBaseUrl || DEFAULT_LIVE_BASE_URL}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button type="submit" size="sm" disabled={busy || !!error || !dirty}>
          Enregistrer
        </Button>
        {dirty && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setValue(view.baseUrl)}>
            Annuler
          </Button>
        )}
        {view.baseUrl && !dirty && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void save('')}
          >
            Revenir à {view.envBaseUrl ? '.env' : 'OpenAI'}
          </Button>
        )}
        <Badge variant={view.kind === 'openai' ? 'outline' : 'secondary'}>
          {liveServerLabel(view)} · {sourceLabel(view)}
        </Badge>
        <code className="break-all text-xs text-muted-foreground">{view.effectiveBaseUrl}</code>
      </div>
    </form>
  );
}
