import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  voiceProviderKey,
  voiceProviderName,
  type VoiceProvider,
  voiceProviderLabel,
  VOICE_PROVIDERS,
} from '../../../shared/voice-provider';
import type { MirrorState, SecretView } from '../../../shared/types';
import { DEFAULT_LIVE_VOICE, isLiveVoice } from '../../../shared/voices';
import { WaitForReplyField, SpeechVoiceField, XaiVoiceField } from './VoiceFields';
import { api } from '../../api';
import type { RunAction } from './types';
import { CollapsibleSection, Field, Fold, ResourceState } from './shared';
import { isSessionActive } from './format';
import { useAdminResource } from './useAdminResource';
import { MemoryProviderSettings } from './MemoryProviderSettings';
import { DelegationSettings } from './DelegationSettings';
import { SecretField } from './Secrets';
import { Button } from '../ui/button';
import { LocaliveSettings } from './LocaliveSettings';
import { LiveEndpointSettings, liveServerLabel } from './LiveEndpointSettings';
import { useLiveEndpoint } from './liveEndpointStore';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

interface VoiceProps {
  state: MirrorState;
  run: RunAction;
}

/** Un seul inventaire des clés pour la conversation et la mémoire. */
export function VoiceSettings({ state, run }: VoiceProps) {
  const [selected, setSelected] = useState<VoiceProvider | null>(null);
  const keys = useAdminResource(api.secrets);
  const [updated, setUpdated] = useState<SecretView[] | null>(null);
  return (
    <ResourceState resource={keys} loadingLabel="Lecture des services vocaux…">
      {({ secrets }) => {
        const credentials = { secrets: updated ?? secrets, run, onChanged: setUpdated };
        return (
          <>
            <Conversation
              key={state.voiceProvider ?? 'openai'}
              state={state}
              choice={selected ?? state.voiceProvider ?? 'openai'}
              setChoice={setSelected}
              {...credentials}
            />
            <MemoryProviderSettings
              voiceKey={voiceProviderKey(selected ?? state.voiceProvider ?? 'openai')}
              {...credentials}
              blocked={state.openaiBlocked}
            />
          </>
        );
      }}
    </ResourceState>
  );
}

function Conversation({
  state,
  run,
  secrets,
  onChanged,
  choice,
  setChoice,
}: VoiceProps & {
  choice: VoiceProvider;
  setChoice: (choice: VoiceProvider | null) => void;
  secrets: SecretView[];
  onChanged: (secrets: SecretView[]) => void;
}) {
  const active = state.voiceProvider ?? 'openai';

  const [saving, setSaving] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);
  const [editingKey, setEditingKey] = useState(false);
  const [accessRevision, setAccessRevision] = useState(0);
  const voice = isLiveVoice(state.speechVoice) ? state.speechVoice : DEFAULT_LIVE_VOICE;
  const secret = secrets.find((item) => item.env === voiceProviderKey(choice));
  const pending = active !== choice;
  const busy = isSessionActive(state);
  const endpoint = useLiveEndpoint(
    active === 'openai' && !!secret?.configured && !pending && !state.openaiBlocked,
  );
  const { view } = endpoint;
  const server = view && view.kind !== 'openai' ? liveServerLabel(view) : null;
  const customLive = choice === 'openai' && server !== null;
  const name = (provider: VoiceProvider) =>
    provider === 'openai' && server ? server : voiceProviderName(provider);
  const apply = async () => {
    setSaving(true);
    try {
      const ok = await run('Fournisseur vocal enregistré.', () => api.voiceProvider(choice), {
        key: 'voice-provider',
        payload: choice,
      });
      if (ok) setChoice(null);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Voix de Cornelius</CardTitle>
          <CardDescription>
            {pending
              ? name(active) + ' reste sélectionné jusqu’à la validation.'
              : 'La voix choisie s’entendra à la prochaine conversation.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-4">
            <Field
              id="voice-provider"
              label="Fournisseur de la conversation"
              className="min-w-0 flex-1 basis-56"
              help={
                busy
                  ? 'Terminez la conversation pour changer de fournisseur.'
                  : editingKey
                    ? 'Enregistrez ou effacez votre saisie avant de changer de fournisseur.'
                    : editingUrl
                      ? 'Enregistrez ou annulez le changement de serveur avant de changer de fournisseur.'
                      : undefined
              }
            >
              <NativeSelect
                id="voice-provider"
                wrapperClassName="w-full"
                disabled={busy || saving || editingUrl || editingKey}
                value={choice}
                onChange={(event) =>
                  setChoice(
                    event.target.value === active ? null : (event.target.value as VoiceProvider),
                  )
                }
              >
                {VOICE_PROVIDERS.map((provider) => (
                  <NativeSelectOption key={provider} value={provider}>
                    {provider === 'openai' && server
                      ? server + ' · Live (adresse personnalisée)'
                      : voiceProviderLabel(provider)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            {!pending && choice !== 'localive' && (
              <div className="min-w-0 flex-1 basis-56">
                {active === 'mistral' ? (
                  <p className="text-sm text-muted-foreground">
                    Voxtral 3 parle français avec la voix Marie.
                  </p>
                ) : active === 'xai' ? (
                  <XaiVoiceField run={run} />
                ) : (
                  view && <SpeechVoiceField voice={voice} run={run} kind={view.kind} />
                )}
              </div>
            )}
          </div>
          {choice === 'localive' && (
            <>
              <LocaliveSettings
                accessRevision={accessRevision}
                active={!pending}
                busy={busy || editingKey}
                blocked={state.openaiBlocked}
                run={run}
                onDirty={setEditingUrl}
                onApplied={() => setChoice(null)}
              />
              {secret && (
                <Fold
                  summary="Jeton Localive"
                  hint={secret.configured ? 'Renseigné' : 'Facultatif'}
                >
                  <div className="space-y-2 text-sm">
                    <p className="text-muted-foreground">
                      Laissez ce champ vide si Localive ne demande aucun jeton. La clé OpenAI reste
                      séparée.
                    </p>
                    <SecretField
                      key={String(secret.configured)}
                      secret={secret}
                      run={run}
                      onDraftChange={setEditingKey}
                      onChanged={(next) => {
                        setAccessRevision((value) => value + 1);
                        setEditingKey(false);
                        onChanged(next);
                      }}
                    />
                  </div>
                </Fold>
              )}
              {pending && !editingUrl && !editingKey && (
                <Button type="button" variant="ghost" onClick={() => setChoice(null)}>
                  Annuler
                </Button>
              )}
              {!pending && <WaitForReplyField enabled={state.waitForReply === true} run={run} />}
            </>
          )}
          {choice === 'openai' && (
            <ResourceState resource={endpoint.resource} loadingLabel="Lecture du serveur Live…">
              {() =>
                view && (
                  <>
                    {server && (
                      <p className="break-all text-sm text-warning">
                        {server} reçoit le son et la clé OpenAI à l’adresse {view.effectiveBaseUrl}.
                        Vérifiez que cette clé lui est destinée.
                        {view.kind === 'localive' &&
                          ' Pour utiliser un jeton séparé, choisissez Localive dans la liste des fournisseurs.'}
                      </p>
                    )}
                    <Fold summary="Serveur Live" hint={server ?? 'OpenAI · réglage avancé'}>
                      <LiveEndpointSettings
                        key={view.baseUrl}
                        view={view}
                        run={run}
                        busy={busy}
                        onDirty={setEditingUrl}
                        onSaved={endpoint.update}
                      />
                    </Fold>
                  </>
                )
              }
            </ResourceState>
          )}
          {choice === 'localive' ||
          (choice === 'openai' && (!view || editingUrl)) ? null : secret && !secret.configured ? (
            <div className="space-y-2 border-t pt-4 text-sm">
              <strong>{customLive ? 'Clé du serveur Live' : secret.label}</strong>
              <p className="text-muted-foreground">
                {customLive
                  ? 'Utilisez une clé dédiée à ce serveur. Sans authentification, saisissez une valeur fictive de huit caractères au moins. Ce champ sert aussi à la mémoire et aux images réglées sur OpenAI.'
                  : 'Vous pourrez remplacer cette clé dans Clés et accès.'}
              </p>
              <SecretField
                key={secret.env}
                secret={secret}
                inline={customLive}
                onDraftChange={setEditingKey}
                run={run}
                onChanged={onChanged}
              />
            </div>
          ) : (
            secret && <p className="text-sm text-muted-foreground">{secret.label} renseignée</p>
          )}
          {pending && choice !== 'localive' && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={
                  !secret?.configured ||
                  busy ||
                  saving ||
                  editingUrl ||
                  (choice === 'openai' && !view)
                }
                onClick={() => void apply()}
              >
                Utiliser {name(choice)}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={saving || editingUrl || editingKey}
                onClick={() => setChoice(null)}
              >
                Annuler
              </Button>
            </div>
          )}
          {active === 'openai' && !pending && view?.kind === 'localive' && (
            <WaitForReplyField enabled={state.waitForReply === true} run={run} />
          )}
        </CardContent>
      </Card>
      {active === 'openai' && !pending && view && (
        <CollapsibleSection
          icon={SlidersHorizontal}
          title="Réglages avancés"
          defaultOpen={false}
          description={'Recherches et actions · ' + liveServerLabel(view)}
        >
          <DelegationSettings
            state={state}
            run={run}
            view={view}
            reloadModels={endpoint.reloadModels}
          />
        </CollapsibleSection>
      )}
    </>
  );
}
