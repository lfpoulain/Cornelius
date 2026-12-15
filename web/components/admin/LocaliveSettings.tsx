import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { Field, ResourceState } from './shared';
import type { RunAction } from './types';
import { useAdminResource } from './useAdminResource';
import { useUnsavedChanges } from './unsaved';

interface Props {
  accessRevision: number;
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
  accessRevision,
  active,
  busy,
  blocked,
  run,
  onDirty,
  onApplied,
}: Props & { initial: LocaliveSettingsView }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(
    () => active && !blocked && !addressError(initial.baseUrl),
  );
  const [failure, setFailure] = useState<string | null>(null);
  const baseUrl = draft.baseUrl.trim();
  const invalid = addressError(baseUrl);
  const dirty = baseUrl !== saved.baseUrl || draft.voice !== saved.voice;
  const { info } = draft;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirty(dirty || saving);
  }, [dirty, saving, onDirty]);

  // Le résultat dépend du jeton. Garder l’adresse en cours de saisie et attendre
  // une nouvelle vérification explicite avant d’y envoyer le nouveau jeton.
  const lastAccess = useRef(accessRevision);
  useEffect(() => {
    if (accessRevision === lastAccess.current) return;
    lastAccess.current = accessRevision;
    setChecking(false);
    setFailure(null);
    setSaved((value) => ({ ...value, info: null }));
    setDraft((value) => ({ ...value, info: null }));
  }, [accessRevision]);

  // Seul le serveur actif est interrogé à l’ouverture. Une réponse tardive ne doit pas
  // attribuer les voix de l’ancienne adresse à celle que l’utilisateur vient de saisir.
  useEffect(() => {
    if (!checking) return;
    if (blocked) {
      setChecking(false);
      return;
    }
    let current = true;
    void api.inspectLocalive(baseUrl).then(
      (result) => {
        if (!current) return;
        setDraft((value) => ({ ...value, info: result }));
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
  }, [checking, blocked, baseUrl]);

  const canCheck = !blocked && !checking && !saving && !invalid;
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
          const next = await api.useLocalive(baseUrl, draft.voice);
          setSaved(next);
          setDraft(next);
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
              {baseUrl !== saved.baseUrl && !invalid && (
                <span className="mt-1 block text-warning">
                  La vérification enverra le jeton Localive à cette adresse si vous en avez
                  configuré un.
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
    </form>
  );
}
