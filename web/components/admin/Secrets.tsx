import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, KeyRound } from 'lucide-react';
import type { SecretView } from '../../../shared/types';
import { secretValueError } from '../../../shared/secrets';
import { api } from '../../api';
import type { RunAction } from './types';
import { ConfirmAction, ResourceState } from './shared';
import { useAdminResource } from './useAdminResource';
import { useUnsavedChanges } from './unsaved';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function status(secret: SecretView): string {
  const end = secret.hint ? ` (se termine par ${secret.hint})` : '';
  return secret.source === 'admin' ? `Dans l’administration${end}` : `Dans le fichier .env${end}`;
}

/**
 * Saisie d’une clé : la valeur part au serveur et n’en revient jamais. Une clé saisie ici passe
 * avant celle du fichier .env ; l’effacer fait revenir celle de .env.
 */
export function SecretField({
  secret,
  run,
  onChanged,
  inline = false,
  onDraftChange,
  onCancel,
}: {
  secret: SecretView;
  run: RunAction;
  onChanged: (secrets: SecretView[]) => void;
  /** Dans le bandeau d’un module : la saisie seule, sans état ni lien. */
  inline?: boolean;
  onDraftChange?: (dirty: boolean) => void;
  onCancel?: () => void;
}) {
  const [editing, setEditing] = useState(!secret.configured);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  useUnsavedChanges(value.length > 0);
  const [confirming, setConfirming] = useState(false);
  // « Effacer » disparaît pendant la confirmation : la ref lui rend le focus après « Annuler ».
  const eraseButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const invalid = secretValueError(value);
  const showError = !!value && !!invalid;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !!invalid) return;
    setSaving(true);
    const ok = await run(
      `Enregistrement de « ${secret.label} » terminé.`,
      async () => {
        const result = await api.saveSecret(secret.env, value, secret.boundUrl);
        onChanged(result.secrets);
      },
      { key: `secret-save-${secret.env}` },
    );
    setSaving(false);
    if (ok) {
      setValue('');
      onDraftChange?.(false);
      setEditing(false);
    }
  };
  return (
    <div className="min-w-0 max-w-full space-y-3">
      {!inline && secret.configured && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge className="whitespace-normal" variant="secondary">
            {status(secret)}
          </Badge>
          {!editing && !confirming && (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              Remplacer
            </Button>
          )}
          {secret.source === 'admin' && !editing && !confirming && (
            <Button ref={eraseButton} variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Effacer
            </Button>
          )}
        </div>
      )}
      {confirming && (
        <ConfirmAction
          message={`Effacer la valeur enregistrée ici pour « ${secret.label} » ? Celle du fichier .env, s’il y en a une, reprendra sa place.`}
          confirmLabel="Effacer"
          returnFocusTo={eraseButton}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void run(`Effacé : ${secret.label}.`, async () => {
              const result = await api.deleteSecret(secret.env, secret.boundUrl);
              onChanged(result.secrets);
            });
          }}
        />
      )}
      {editing && secret.source === 'env' && (
        <p className="text-xs text-muted-foreground">
          La nouvelle valeur aura priorité sur le fichier .env.
        </p>
      )}
      {editing && (
        <form className="flex flex-wrap gap-2" onSubmit={(event) => void save(event)}>
          <label htmlFor={id} className="sr-only">
            {secret.label}
          </label>
          <Input
            id={id}
            type="password"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 basis-48 font-mono"
            placeholder="Collez la valeur ici"
            value={value}
            aria-invalid={showError || undefined}
            aria-describedby={showError ? id + '-error' : undefined}
            disabled={saving}
            onChange={(event) => {
              setValue(event.target.value);
              onDraftChange?.(event.target.value.length > 0);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={saving || !!invalid}>
              Enregistrer
            </Button>
            {(secret.configured || onCancel) && (
              <Button
                type="button"
                disabled={saving}
                variant="ghost"
                size="sm"
                onClick={() => {
                  setValue('');
                  setEditing(false);
                  onDraftChange?.(false);
                  onCancel?.();
                }}
              >
                Annuler
              </Button>
            )}
          </div>
          {showError && (
            <p id={id + '-error'} className="w-full text-xs text-destructive">
              {invalid}
            </p>
          )}
        </form>
      )}
      {secret.url && !inline && editing && (
        <a
          className="inline-flex max-w-full items-center gap-1 text-sm font-medium text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
          href={secret.url}
          target="_blank"
          rel="noreferrer"
        >
          Obtenir la clé sur {hostOf(secret.url)}
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      )}
    </div>
  );
}

/** L’API ne renvoie que l’origine et le suffixe des clés. Les modules intégrés qui
 * partagent un service demandent le champ de ce seul service, au point d’utilisation. */
function useServiceKeys() {
  const load = useCallback(() => api.secrets().then(({ secrets }) => secrets), []);
  const resource = useAdminResource(load);
  const [updated, setUpdated] = useState<SecretView[] | null>(null);
  return { resource: { ...resource, data: updated ?? resource.data }, setUpdated };
}

export function ServiceKey({
  env,
  run,
  onConfigured,
}: {
  env: 'CORNELIUS_TRIGGER_TOKEN' | 'OPENAI_API_KEY';
  run: RunAction;
  onConfigured?: (configured: boolean) => void;
}) {
  const { resource, setUpdated } = useServiceKeys();
  return (
    <ResourceState resource={resource} loadingLabel="Lecture de l’accès…">
      {(secrets) => {
        const secret = secrets.find((item) => item.env === env);
        return secret ? (
          <SecretField
            key={env + String(secret.configured)}
            secret={secret}
            run={run}
            onChanged={(next) => {
              setUpdated(next);
              onConfigured?.(!!next.find((item) => item.env === env)?.configured);
            }}
          />
        ) : (
          <p role="status">Accès indisponible.</p>
        );
      }}
    </ResourceState>
  );
}

export function Secrets({ run }: { run: RunAction }) {
  const { resource, setUpdated } = useServiceKeys();
  // Compatibilité avec les anciens liens directs, sans proposer le catalogue des clés.
  const [target, setTarget] = useState(() =>
    location.hash === '#access/annonces'
      ? 'CORNELIUS_TRIGGER_TOKEN'
      : location.hash === '#access/openai'
        ? 'OPENAI_API_KEY'
        : '',
  );
  return (
    <Card id="secrets">
      <CardHeader>
        <CardTitle>Clés et jetons</CardTitle>
        <CardDescription>
          Ajoutez une clé en choisissant votre fournisseur de conversation ou de mémoire. Les jetons
          des modules se gèrent directement dans le module installé.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ResourceState resource={resource} loadingLabel="Lecture des clés…">
          {(secrets) => {
            const visible = secrets.filter(
              (item) => item.env === target || (item.group === 'providers' && item.configured),
            );
            return visible.length > 0 ? (
              <div className="divide-y border-y">
                {visible.map((secret) => (
                  <article
                    key={secret.env}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
                      <KeyRound className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      <div className="min-w-0 break-words">
                        <h3 className="text-sm font-semibold">{secret.label}</h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">{secret.usedBy}</p>
                      </div>
                    </div>
                    <SecretField
                      key={String(secret.configured) + (secret.boundUrl ?? '')}
                      secret={secret}
                      run={run}
                      onChanged={setUpdated}
                      onCancel={
                        secret.env === target && !secret.configured
                          ? () => setTarget('')
                          : undefined
                      }
                    />
                  </article>
                ))}
              </div>
            ) : null;
          }}
        </ResourceState>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="outline">
            <a href="#assistant">Modèle de conversation</a>
          </Button>
          <Button asChild variant="outline">
            <a href="#modules">Accès des modules</a>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
