import { useEffect, useState, type FormEvent } from 'react';
import { secretValueError } from '../../../shared/secrets';
import type { SecretView } from '../../../shared/types';
import {
  normalizeLocaliveBaseUrl,
  type LocaliveInfo,
  type LocaliveSettingsView,
  type LocaliveVoice,
} from '../../../shared/localive';
import { api, errorMessage } from '../../api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { Field, Fold, ResourceState } from './shared';
import type { RunAction } from './types';
import { useAdminResource } from './useAdminResource';
import { useUnsavedChanges } from './unsaved';

interface Props {
  secret: SecretView;
  onChanged: (secrets: SecretView[]) => void;
  active: boolean;
  busy: boolean;
  blocked: boolean;
  run: RunAction;
  onDirty: (dirty: boolean) => void;
  onApplied: () => void;
}

export function LocaliveSettings(props: Props) {
  const resource = useAdminResource(api.localive);
  return (
    <ResourceState resource={resource} loadingLabel="Lecture des réglages de Localive…">
      {(initial) => <LocaliveFields {...props} initial={initial} />}
    </ResourceState>
  );
}

function addressError(value: string) {
  if (!value) return 'Indiquez l’adresse de Localive.';
  try {
    normalizeLocaliveBaseUrl(value);
    return null;
  } catch (error) {
    return errorMessage(error);
  }
}

function voiceLabel(voice: LocaliveVoice, voices: LocaliveInfo['voices']) {
  const gender = voice === 'female' ? 'féminine' : 'masculine';
  return voices ? `${voices[voice]} · voix ${gender}` : `Voix ${gender}`;
}

function LocaliveFields({
  initial,
  secret,
  onChanged,
  active,
  busy,
  blocked,
  run,
  onDirty,
  onApplied,
}: Props & { initial: LocaliveSettingsView }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  // undefined garde le jeton du même serveur, null retire celui de l’administration.
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(
    () => active && !blocked && !addressError(initial.baseUrl),
  );
  const [failure, setFailure] = useState<string | null>(null);
  const baseUrl = draft.baseUrl.trim();
  const invalid = addressError(baseUrl);
  const normalized = invalid ? null : normalizeLocaliveBaseUrl(baseUrl);
  const moved = normalized !== saved.baseUrl;
  const stored = normalized === secret.boundUrl && secret.source === 'admin';
  const env = !!normalized && normalized === secret.envUrl;
  const tokenError = token ? secretValueError(token) : null;
  const dirty = baseUrl !== saved.baseUrl || draft.voice !== saved.voice || token !== undefined;
  const { info } = draft;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirty(dirty || saving);
  }, [dirty, saving, onDirty]);

  function draftToken(next: string | null | undefined) {
    setToken(next);
    setChecking(false);
    setFailure(null);
    setDraft((value) => ({ ...value, info: null }));
  }

  // Seul le serveur actif est interrogé à l’ouverture. Une réponse tardive ne doit pas
  // attribuer les voix de l’ancienne adresse à celle que l’utilisateur vient de saisir.
  useEffect(() => {
    if (!checking) return;
    if (blocked) {
      setChecking(false);
      return;
    }
    let current = true;
    void api.inspectLocalive(baseUrl, token).then(
      (result) => {
        if (!current) return;
        setDraft((value) => ({ ...value, info: result }));
        if (token === undefined)
          setSaved((value) => (value.baseUrl === baseUrl ? { ...value, info: result } : value));
        setChecking(false);
      },
      (error) => {
        if (!current) return;
        setFailure(errorMessage(error));
        setDraft((value) => ({ ...value, info: null }));
        setChecking(false);
      },
    );
    return () => {
      current = false;
    };
  }, [checking, blocked, baseUrl, token]);

  const canCheck = !blocked && !checking && !saving && !invalid && !tokenError;
  const canSave = canCheck && !busy && (!active || dirty);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setFailure(null);
    try {
      const ok = await run(
        'Réglages de Localive enregistrés.',
        async () => {
          const next = await api.useLocalive(baseUrl, draft.voice, token);
          setSaved(next);
          setDraft(next);
          setToken(undefined);
          if (moved || token !== undefined) onChanged((await api.secrets()).secrets);
        },
        { key: 'voice-provider', onError: (error) => setFailure(errorMessage(error)) },
      );
      if (ok) onApplied();
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="flex flex-wrap gap-4">
        <Field
          id="localive-url"
          label="Adresse de Localive"
          className="min-w-0 flex-1 basis-64"
          help={
            <>
              Adresse du serveur accessible depuis Cornelius, avec ou sans /v1.
              {moved && !invalid && secret.configured && (
                <span className="mt-1 block text-warning">
                  Le jeton du serveur précédent reste associé à son adresse jusqu’à validation.
                  {secret.source === 'admin' &&
                    ' Valider la nouvelle adresse remplacera cet accès.'}
                </span>
              )}
            </>
          }
          error={invalid}
        >
          <Input
            id="localive-url"
            type="url"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            disabled={saving}
            value={draft.baseUrl}
            onChange={(event) => {
              const next = event.target.value;
              setToken(undefined);
              setChecking(false);
              setFailure(null);
              setDraft({
                ...draft,
                baseUrl: next,
                info: next.trim() === saved.baseUrl ? saved.info : null,
              });
            }}
          />
        </Field>
        <Field id="localive-voice" label="Voix de Localive" className="min-w-0 flex-1 basis-48">
          <NativeSelect
            id="localive-voice"
            wrapperClassName="w-full"
            disabled={saving}
            value={draft.voice}
            onChange={(event) =>
              setDraft({ ...draft, voice: event.target.value === 'male' ? 'male' : 'female' })
            }
          >
            <NativeSelectOption value="female">
              {voiceLabel('female', info?.voices ?? null)}
            </NativeSelectOption>
            <NativeSelectOption value="male">
              {voiceLabel('male', info?.voices ?? null)}
            </NativeSelectOption>
          </NativeSelect>
        </Field>
      </div>
      <Fold
        summary="Jeton Localive"
        hint={
          token
            ? 'À enregistrer'
            : token === null
              ? 'À retirer'
              : stored
                ? 'Renseigné'
                : env
                  ? 'Fichier .env'
                  : 'Facultatif'
        }
      >
        <Field
          id="localive-token"
          label="Jeton Localive"
          error={tokenError}
          help={
            env && (!stored || token === null)
              ? 'Le jeton du fichier .env est réservé à cette adresse. Saisissez une autre valeur pour le remplacer.'
              : stored && token !== null
                ? 'Laissez vide pour garder le jeton actuel, ou saisissez son remplaçant.'
                : 'Laissez vide si Localive ne demande aucun jeton. Le jeton sera vérifié avant l’enregistrement.'
          }
        >
          <Input
            id="localive-token"
            type="password"
            autoComplete="off"
            spellCheck={false}
            disabled={saving || !!invalid}
            value={token ?? ''}
            placeholder={stored && token !== null ? 'Jeton déjà renseigné' : 'Jeton facultatif'}
            onChange={(event) => draftToken(event.target.value || undefined)}
          />
        </Field>
        {stored && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => draftToken(token === null ? undefined : null)}
          >
            {token === null ? 'Garder le jeton' : 'Retirer le jeton'}
          </Button>
        )}
      </Fold>
      <div className="flex flex-wrap items-center gap-2">
        {(!active || dirty) && (
          <Button type="submit" disabled={!canSave}>
            {active ? 'Enregistrer' : 'Utiliser Localive'}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={!canCheck}
          onClick={() => {
            setFailure(null);
            setChecking(true);
          }}
        >
          Vérifier la connexion
        </Button>
        {dirty && (
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              setChecking(false);
              setFailure(null);
              setToken(undefined);
              setDraft(saved);
            }}
          >
            Annuler les modifications
          </Button>
        )}
      </div>
      {failure && !blocked ? (
        <p role="alert" className="text-sm break-words text-destructive">
          {failure}
        </p>
      ) : (
        <p role="status" className="text-sm break-words text-muted-foreground">
          {blocked ? (
            'Débloquez les services IA pour vérifier ou utiliser Localive.'
          ) : checking || saving ? (
            'Vérification de Localive…'
          ) : info ? (
            <>
              {info.ready === false ? (
                <span className="text-warning">
                  Localive n’est pas encore prêt. Réessayez dans un instant.
                </span>
              ) : info.ready ? (
                'Localive est prêt.'
              ) : (
                'Localive est joignable.'
              )}
              {info.brain && ` Moteur · ${info.brain}`}
            </>
          ) : (
            !invalid &&
            'Vérifiez la connexion pour afficher les noms des voix si le serveur les fournit.'
          )}
        </p>
      )}
      {active && !dirty && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          Un seul modèle comprend la voix et choisit les outils. Vous pouvez le changer dans la
          rubrique Cerveau de Localive.{' '}
          <a
            className="font-medium text-foreground underline underline-offset-4"
            href="#personality"
          >
            Personnaliser les consignes de Cornelius
          </a>
        </p>
      )}
    </form>
  );
}
