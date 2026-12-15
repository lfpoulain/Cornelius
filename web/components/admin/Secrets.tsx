import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, KeyRound, Plus } from 'lucide-react';
import type { SecretView } from '../../../shared/types';
import { secretValueError } from '../../../shared/secrets';
import { api } from '../../api';
import { addonIcon } from './addon-icons';
import type { RunAction } from './types';
import { ConfirmAction, ResourceState } from './shared';
import { useAdminResource } from './useAdminResource';
import { useUnsavedChanges } from './unsaved';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { Label } from '../ui/label';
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
        const result = await api.saveSecret(secret.env, value);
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
              const result = await api.deleteSecret(secret.env);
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

function SecretCard({
  secret,
  run,
  onChanged,
  onDraftChange,
  onCancel,
}: {
  secret: SecretView;
  run: RunAction;
  onChanged: (secrets: SecretView[]) => void;
  onDraftChange?: (dirty: boolean) => void;
  onCancel?: () => void;
}) {
  const Icon = secret.group === 'modules' ? addonIcon(secret.icon) : KeyRound;
  return (
    <article className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
      <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 break-words">
          <h3 className="text-sm font-semibold">{secret.label}</h3>
          {!secret.label.includes(secret.usedBy) && (
            <p className="mt-0.5 text-xs text-muted-foreground">{secret.usedBy}</p>
          )}
          {!secret.configured && secret.note && (
            <p className="mt-1 text-xs text-muted-foreground">{secret.note}</p>
          )}
        </div>
      </div>
      <SecretField
        key={String(secret.configured)}
        secret={secret}
        run={run}
        onChanged={onChanged}
        onDraftChange={onDraftChange}
        onCancel={onCancel}
      />
    </article>
  );
}

/** Une seule nouvelle clé à la fois. Les clés existantes restent gérables, même pour
 * un service désactivé ou lorsqu’elles viennent du fichier .env. */
function SecretList({
  secrets,
  run,
  onChanged,
}: {
  secrets: SecretView[];
  run: RunAction;
  onChanged: (secrets: SecretView[]) => void;
}) {
  // Les raccourcis des modules ne ciblent que des services connus, jamais une valeur.
  const [choice, setChoice] = useState<string | null>(() => {
    const target =
      location.hash === '#access/annonces'
        ? 'CORNELIUS_TRIGGER_TOKEN'
        : location.hash === '#access/openai'
          ? 'OPENAI_API_KEY'
          : null;
    return secrets.some((item) => item.env === target && !item.configured) ? target : null;
  });
  const [dirty, setDirty] = useState(false);
  const configured = secrets.filter((item) => item.configured);
  const available = secrets
    .filter((item) => !item.configured)
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  const selected = available.find((item) => item.env === choice);

  function closePicker() {
    setChoice(null);
    setDirty(false);
  }

  return (
    <div className="space-y-4">
      {configured.length > 0 ? (
        <div className="divide-y border-y">
          {configured.map((secret) => (
            <SecretCard key={secret.env} secret={secret} run={run} onChanged={onChanged} />
          ))}
        </div>
      ) : (
        choice === null && (
          <p className="text-sm text-muted-foreground">
            Aucune clé enregistrée. Ajoutez uniquement celle du service que vous utilisez.
          </p>
        )
      )}
      {choice !== null && (
        <div className="rounded-xl border bg-muted/20 p-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-60 space-y-2">
              <Label htmlFor="secret-service">Service à configurer</Label>
              <NativeSelect
                id="secret-service"
                wrapperClassName="w-full"
                value={choice}
                disabled={dirty}
                onChange={(event) => setChoice(event.target.value)}
              >
                <NativeSelectOption value="">Choisir un service…</NativeSelectOption>
                {available.map((item) => (
                  <NativeSelectOption key={item.env} value={item.env}>
                    {item.env === 'XAI_API_KEY' ? 'Clé xAI (Grok Voice)' : item.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {!selected && (
              <Button variant="ghost" onClick={closePicker}>
                Annuler
              </Button>
            )}
          </div>
          {selected && (
            <SecretCard
              key={selected.env}
              secret={selected}
              run={run}
              onDraftChange={setDirty}
              onCancel={closePicker}
              onChanged={(next) => {
                onChanged(next);
                closePicker();
              }}
            />
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {choice === null && available.length > 0 && (
          <Button variant="outline" onClick={() => setChoice('')}>
            <Plus />
            Ajouter une clé
          </Button>
        )}
        <a className="text-sm text-primary underline underline-offset-4" href="#assistant">
          Choisir la voix et le fournisseur mémoire
        </a>
      </div>
    </div>
  );
}

/** Clés des fournisseurs IA et jetons des modules, saisis sans toucher au fichier .env. */
export function Secrets({ run }: { run: RunAction }) {
  const load = useCallback(() => api.secrets().then((result) => result.secrets), []);
  const resource = useAdminResource(load);
  const [updated, setUpdated] = useState<SecretView[] | null>(null);
  const shown = { ...resource, data: updated ?? resource.data };
  return (
    <Card id="secrets">
      <CardHeader>
        <CardTitle>Clés et jetons</CardTitle>
        <CardDescription>
          Les changements s’appliquent sans redémarrage. Seuls les quatre derniers caractères
          peuvent être affichés.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ResourceState resource={shown} loadingLabel="Lecture des clés…">
          {(secrets) => <SecretList secrets={secrets} run={run} onChanged={setUpdated} />}
        </ResourceState>
      </CardContent>
    </Card>
  );
}
