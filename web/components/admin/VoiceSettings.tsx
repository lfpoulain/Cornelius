import { useState } from 'react';
import { Server, SlidersHorizontal } from 'lucide-react';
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
import localive from '../../assets/providers/localive.svg';
import mistral from '../../assets/providers/mistral.svg';
import openai from '../../assets/providers/openai.svg';
import xai from '../../assets/providers/xai.svg';
import type { RunAction } from './types';
import { CollapsibleSection, ResourceState } from './shared';
import { isSessionActive } from './format';
import { DelegationSettings } from './DelegationSettings';
import { SecretField, useServiceKeys } from './Secrets';
import { Button } from '../ui/button';
import { ChoiceGroup } from '../ui/choice-card';
import { LocaliveSettings } from './LocaliveSettings';
import { LiveEndpointSettings, liveServerLabel } from './LiveEndpointSettings';
import { useLiveEndpoint } from './liveEndpointStore';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

interface VoiceProps {
  state: MirrorState;
  run: RunAction;
}

// Le serveur compatible utilise le protocole Live mais il a sa propre destination et sa clé.
type Choice = VoiceProvider | 'compatible';
const logos = { openai, mistral, xai, localive } satisfies Record<VoiceProvider, string>;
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

export function VoiceSettings({ state, run, openAI }: VoiceProps & { openAI?: boolean }) {
  // Un lien direct prépare le formulaire, sans activer le fournisseur.
  const [selected, setSelected] = useState<Choice | null>(openAI ? 'openai' : null);
  const { resource: keys, setUpdated } = useServiceKeys();
  const provider = state.voiceProvider ?? 'openai';
  const endpoint = useLiveEndpoint(
    provider === 'openai' && !selected && !!state.setup?.voiceKey && !state.openaiBlocked,
  );
  const view = endpoint.view;
  const active = provider === 'openai' && view && view.kind !== 'openai' ? 'compatible' : provider;
  const choice = selected ?? active;
  return (
    <ResourceState resource={keys} loadingLabel="Lecture des services vocaux…">
      {(secrets) => (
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
              run={run}
              secrets={secrets}
              onChanged={setUpdated}
            />
          )}
        </ResourceState>
      )}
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
  const providerHelp = busy
    ? 'Terminez la conversation pour changer de fournisseur.'
    : editingKey
      ? 'Enregistrez ou effacez votre saisie avant de changer de fournisseur.'
      : editingUrl
        ? 'Enregistrez ou annulez le changement de serveur avant de changer de fournisseur.'
        : undefined;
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
          <fieldset
            className="@container min-w-0"
            disabled={locked}
            aria-describedby={providerHelp ? 'voice-provider-help' : undefined}
          >
            <legend className="mb-2 text-sm font-medium">Fournisseur de la conversation</legend>
            <div className="grid gap-3 @2xl:auto-cols-fr @2xl:grid-flow-col">
              {(local ? personal : distant).map((provider) => (
                <label
                  key={provider}
                  className="flex cursor-pointer items-center gap-3 rounded-[15px] border bg-muted px-4 py-3 text-sm font-medium transition-colors hover:border-input has-checked:border-ring/50 has-checked:bg-ring/10 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-55"
                >
                  {provider === 'compatible' ? (
                    <Server className="size-6 shrink-0" aria-hidden="true" />
                  ) : (
                    <img src={logos[provider]} alt="" className="size-6 shrink-0" />
                  )}
                  {provider === 'compatible' ? choiceName(provider) : voiceProviderLabel(provider)}
                  <input
                    className="ml-auto size-4 shrink-0 cursor-[inherit] appearance-none rounded-full border border-input checked:border-[5px] checked:border-ring checked:bg-background focus-visible:outline-none! forced-colors:appearance-auto"
                    type="radio"
                    name="voice-provider"
                    value={provider}
                    checked={choice === provider}
                    onChange={() => setChoice(provider)}
                  />
                </label>
              ))}
            </div>
            {providerHelp && (
              <p
                id="voice-provider-help"
                className="mt-2 text-xs leading-relaxed text-muted-foreground"
              >
                {providerHelp}
              </p>
            )}
          </fieldset>
          {!pending &&
            choice !== 'localive' &&
            (active === 'mistral' ? (
              <p className="text-sm text-muted-foreground">
                Voxtral 3 parle français avec la voix Marie.
              </p>
            ) : active === 'xai' ? (
              <XaiVoiceField run={run} />
            ) : (
              <SpeechVoiceField voice={voice} run={run} kind={view.kind} />
            ))}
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
          {!pending && (active === 'mistral' || active === 'xai') && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Un seul modèle gère la conversation et les outils.{' '}
              <a
                className="font-medium text-foreground underline underline-offset-4"
                href="#personality"
              >
                Personnaliser la consigne de Cornelius
              </a>
            </p>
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
