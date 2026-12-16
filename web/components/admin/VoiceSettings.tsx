import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  voiceProviderKey,
  voiceProviderName,
  type VoiceProvider,
  voiceProviderLabel,
  VOICE_PROVIDERS,
} from '../../../shared/voice-provider';
import {
  DEFAULT_LIVE_BASE_URL,
  LIVE_SERVER_KEY,
  type LiveEndpointView,
} from '../../../shared/live-endpoint';
import type { MirrorState, SecretView } from '../../../shared/types';
import { DEFAULT_LIVE_VOICE, isLiveVoice } from '../../../shared/voices';
import { WaitForReplyField, SpeechVoiceField, XaiVoiceField } from './VoiceFields';
import { api } from '../../api';
import type { RunAction } from './types';
import { CollapsibleSection, Field, ResourceState } from './shared';
import { isSessionActive } from './format';
import { useAdminResource } from './useAdminResource';
import { MemoryProviderSettings } from './MemoryProviderSettings';
import { DelegationSettings } from './DelegationSettings';
import { SecretField } from './Secrets';
import { Button } from '../ui/button';
import { ChoiceGroup } from '../ui/choice-card';
import { LocaliveSettings } from './LocaliveSettings';
import { LiveEndpointSettings, liveServerLabel } from './LiveEndpointSettings';
import { useLiveEndpoint } from './liveEndpointStore';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

interface VoiceProps {
  state: MirrorState;
  run: RunAction;
}

// Le serveur compatible utilise le protocole Live mais il a sa propre destination et sa clé.
type Choice = VoiceProvider | 'compatible';
const distant = VOICE_PROVIDERS.filter((id) => id !== 'localive');
const personal = ['localive', 'compatible'] as const;
const destinations = [
  { value: 'remote', label: 'Distant', description: 'Services tiers · OpenAI, Mistral ou xAI' },
  {
    value: 'personal',
    label: 'Local / personnalisé',
    description: 'Localive ou votre serveur compatible Live',
  },
] as const;
const isPersonal = (id: Choice) => id === 'localive' || id === 'compatible';
const choiceName = (id: Choice) =>
  id === 'compatible' ? 'Serveur compatible Live' : voiceProviderName(id);
const choiceKey = (id: Choice) => (id === 'compatible' ? LIVE_SERVER_KEY : voiceProviderKey(id));

/** Un seul inventaire des clés pour la conversation et la mémoire. */
export function VoiceSettings({ state, run }: VoiceProps) {
  const [selected, setSelected] = useState<Choice | null>(null);
  const keys = useAdminResource(api.secrets);
  const [updated, setUpdated] = useState<SecretView[] | null>(null);
  const provider = state.voiceProvider ?? 'openai';
  const endpoint = useLiveEndpoint(
    provider === 'openai' && !selected && !!state.setup?.voiceKey && !state.openaiBlocked,
  );
  const view = endpoint.view;
  const active = provider === 'openai' && view && view.kind !== 'openai' ? 'compatible' : provider;
  const choice = selected ?? active;
  return (
    <ResourceState resource={keys} loadingLabel="Lecture des services vocaux…">
      {({ secrets }) => {
        const credentials = { secrets: updated ?? secrets, run, onChanged: setUpdated };
        return (
          <>
            <ResourceState resource={endpoint.resource} loadingLabel="Lecture du serveur Live…">
              {(initial) => (
                <Conversation
                  key={provider}
                  state={state}
                  view={view ?? initial}
                  endpoint={endpoint}
                  active={active}
                  choice={choice}
                  setChoice={(id) => setSelected(id === active ? null : id)}
                  {...credentials}
                />
              )}
            </ResourceState>
            <MemoryProviderSettings
              voiceKey={choiceKey(choice)}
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
  active,
  endpoint,
  view,
}: VoiceProps & {
  choice: Choice;
  active: Choice;
  setChoice: (choice: Choice | null) => void;
  secrets: SecretView[];
  onChanged: (secrets: SecretView[]) => void;
  view: LiveEndpointView;
  endpoint: ReturnType<typeof useLiveEndpoint>;
}) {
  const [saving, setSaving] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);
  const [editingKey, setEditingKey] = useState(false);
  const voice = isLiveVoice(state.speechVoice) ? state.speechVoice : DEFAULT_LIVE_VOICE;
  const secret = secrets.find((item) => item.env === choiceKey(choice));
  const pending = active !== choice;
  const busy = isSessionActive(state);
  const locked = busy || saving || editingUrl || editingKey;
  const local = isPersonal(choice);
  const saved = () => {
    setEditingUrl(false);
    setEditingKey(false);
    setChoice(null);
  };
  const apply = async () => {
    setSaving(true);
    try {
      const ok = await run(
        'Fournisseur vocal enregistré.',
        async () => {
          if (choice === 'openai') {
            // L’adresse officielle doit primer sur une ancienne adresse, y compris dans .env.
            endpoint.update(await api.saveLiveEndpoint(DEFAULT_LIVE_BASE_URL));
          } else await api.voiceProvider(choice);
        },
        {
          key: 'voice-provider',
          payload: choice,
        },
      );
      if (ok) saved();
    } finally {
      setSaving(false);
    }
  };
  const keyChanged = (next: SecretView[]) => {
    setEditingKey(false);
    onChanged(next);
    if (choice === 'compatible' || (choice === 'openai' && view.legacyKey)) {
      // Si la relecture échoue, l'ancien catalogue reste masqué. La rubrique
      // « Réglages avancés » permet une nouvelle vérification.
      void endpoint.accessChanged().catch(() => {});
    }
  };
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Voix de Cornelius</CardTitle>
          <CardDescription>
            {pending
              ? choiceName(active) + ' reste sélectionné jusqu’à la validation.'
              : 'La voix choisie s’entendra à la prochaine conversation.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ChoiceGroup
            legend="Type de service"
            hideLegend
            options={destinations}
            disabled={locked}
            value={local ? 'personal' : 'remote'}
            onValueChange={(next) => {
              const toPersonal = next === 'personal';
              setChoice(
                isPersonal(active) === toPersonal ? null : toPersonal ? 'localive' : 'openai',
              );
            }}
          />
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
                disabled={locked}
                value={choice}
                onChange={(event) => setChoice(event.target.value as Choice)}
              >
                {(local ? personal : distant).map((provider) => (
                  <NativeSelectOption key={provider} value={provider}>
                    {provider === 'compatible'
                      ? choiceName(provider)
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
                  <SpeechVoiceField voice={voice} run={run} kind={view.kind} />
                )}
              </div>
            )}
          </div>
          {choice === 'localive' && secret && (
            <>
              <LocaliveSettings
                secret={secret}
                onChanged={keyChanged}
                active={!pending}
                busy={busy || editingKey}
                blocked={state.openaiBlocked}
                run={run}
                onDirty={setEditingUrl}
                onApplied={saved}
              />
              {!pending && <WaitForReplyField enabled={state.waitForReply === true} run={run} />}
            </>
          )}
          {choice === 'compatible' && secret && (
            <LiveEndpointSettings
              view={view}
              run={run}
              busy={busy}
              active={!pending}
              secret={secret}
              onDirty={setEditingUrl}
              onChanged={keyChanged}
              onSaved={(next) => {
                endpoint.update(next);
                saved();
              }}
            />
          )}
          {!local && secret && (
            <div className="space-y-2 border-t pt-4 text-sm">
              <strong>{secret.label}</strong>
              {choice === 'openai' && view.legacyKey && (
                <p className="text-sm break-words text-warning">
                  Cette clé sert aussi à {view.customBaseUrl}. Vérifiez qu’elle est destinée à
                  OpenAI avant de l’utiliser. Pour séparer les accès, enregistrez d’abord une clé
                  dédiée dans « Serveur compatible Live ».
                </p>
              )}
              <SecretField
                key={secret.env + String(secret.configured)}
                secret={secret}
                onDraftChange={setEditingKey}
                run={run}
                onChanged={keyChanged}
              />
            </div>
          )}
          {pending && !local && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={!secret?.configured || locked}
                onClick={() => void apply()}
              >
                Utiliser {choiceName(choice)}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={saving || editingKey}
                onClick={() => setChoice(null)}
              >
                Annuler
              </Button>
            </div>
          )}
          {pending && local && !editingUrl && !editingKey && (
            <Button type="button" variant="ghost" onClick={() => setChoice(null)}>
              Annuler
            </Button>
          )}
          {active === 'compatible' && !pending && view.kind === 'localive' && (
            <WaitForReplyField enabled={state.waitForReply === true} run={run} />
          )}
        </CardContent>
      </Card>
      {(active === 'openai' || active === 'compatible') && !pending && (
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
