import { useState } from 'react';
import { XAI_VOICES } from '../../../shared/voice-provider';
import {
  DEFAULT_LIVE_VOICE,
  FRENCH_VOICES,
  LIVE_VOICES,
  LOCALIVE_VOICE_BY_GENDER,
  localiveGender,
  voiceLabel,
  type LiveVoice,
} from '../../../shared/voices';
import type { LiveServerKind } from '../../../shared/live-endpoint';
import { api } from '../../api';
import type { RunAction } from './types';
import { Field, ResourceState } from './shared';
import { useAdminResource } from './useAdminResource';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';

/**
 * Localive seulement : le micro est ignoré de la fin de la demande à la fin de la lecture.
 * Localive l’applique lui-même, au moment où il valide la fin de la phrase.
 */
export function WaitForReplyField({ enabled, run }: { enabled: boolean; run: RunAction }) {
  return (
    <label className="admin-mode-option admin-wake-option">
      <input
        type="checkbox"
        aria-label="Attendre la réponse avant de réécouter"
        aria-describedby="wait-for-reply-detail"
        checked={enabled}
        onChange={(event) => {
          const next = event.target.checked;
          void run(
            next
              ? 'Dès la prochaine conversation, l’écoute reprendra à la fin de chaque réponse.'
              : 'Dès la prochaine conversation, vous pourrez interrompre Cornelius s’il est seul sur Localive.',
            () => api.waitForReply(next),
            { key: 'wait-for-reply', payload: { enabled: next } },
          );
        }}
      />
      <span className="admin-mode-card">
        <span className="admin-mode-top">
          <strong>Attendre la réponse avant de réécouter</strong>
          <span className="admin-checkbox" aria-hidden="true" />
        </span>
        <span className="admin-mode-detail" id="wait-for-reply-detail">
          {enabled
            ? 'Pendant la réflexion et la lecture, Cornelius ignore les voix, même « stop ».'
            : 'Vous pouvez interrompre Cornelius pendant sa réponse.'}{' '}
          Si plusieurs conversations utilisent Localive en même temps, Localive peut imposer la
          pause.
        </span>
      </span>
    </label>
  );
}

const others = LIVE_VOICES.filter((item) => !FRENCH_VOICES.includes(item));

/**
 * Voix demandée au serveur Live. Le réglage historique Localive via une URL personnalisée utilise les
 * voix (Phonon), dont il ne retient que le genre : on ne propose alors que ce choix.
 */
export function SpeechVoiceField({
  voice,
  run,
  kind,
}: {
  voice: LiveVoice;
  run: RunAction;
  kind: LiveServerKind;
}) {
  const choose = (next: LiveVoice, label: string) =>
    void run(label, () => api.speechVoice(next), { key: 'speech-voice', payload: next });
  if (kind === 'localive') {
    const gender = localiveGender(voice);
    return (
      <Field
        className="min-w-0"
        id="speech-voice"
        label="Voix de Localive"
        help="Localive parle avec ses propres voix : choisissez-les dans son administration (Voix). Cornelius lui demande seulement la voix féminine ou masculine."
      >
        <NativeSelect
          id="speech-voice"
          wrapperClassName="w-full"
          className="w-full"
          value={gender}
          onChange={(event) => {
            const next = event.target.value === 'male' ? 'male' : 'female';
            choose(
              LOCALIVE_VOICE_BY_GENDER[next],
              next === 'male' ? 'Voix masculine de Localive.' : 'Voix féminine de Localive.',
            );
          }}
        >
          <NativeSelectOption value="female">Voix féminine</NativeSelectOption>
          <NativeSelectOption value="male">Voix masculine</NativeSelectOption>
        </NativeSelect>
      </Field>
    );
  }
  const compatible = kind === 'compatible';
  return (
    <Field
      className="min-w-0"
      id="speech-voice"
      label="Voix"
      help={
        compatible
          ? 'Voix d’OpenAI : un serveur compatible peut la remplacer par la sienne.'
          : FRENCH_VOICES.includes(voice)
            ? 'Voix française : Brise est féminine, Sillage est masculine.'
            : 'Le rendu et l’accent varient selon la voix. Brise et Sillage sont les voix françaises du catalogue OpenAI.'
      }
    >
      <NativeSelect
        id="speech-voice"
        wrapperClassName="w-full"
        className="w-full"
        value={voice}
        onChange={(event) => {
          const next = event.target.value as LiveVoice;
          choose(next, `Voix : ${voiceLabel(next)}.`);
        }}
      >
        <optgroup label="Conseillées pour le français">
          {FRENCH_VOICES.map((item) => (
            <NativeSelectOption key={item} value={item}>
              {voiceLabel(item)}
              {item === DEFAULT_LIVE_VOICE ? ' (par défaut)' : ''}
            </NativeSelectOption>
          ))}
        </optgroup>
        <optgroup label="Autres voix">
          {others.map((item) => (
            <NativeSelectOption key={item} value={item}>
              {voiceLabel(item)}
              {item === DEFAULT_LIVE_VOICE ? ' (par défaut)' : ''}
            </NativeSelectOption>
          ))}
        </optgroup>
      </NativeSelect>
    </Field>
  );
}

/** Voix de Grok Voice : enregistrée sur le serveur, entendue à la prochaine conversation. */
export function XaiVoiceField({ run }: { run: RunAction }) {
  const resource = useAdminResource(api.xaiVoice);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <ResourceState resource={resource} loadingLabel="Lecture de la voix de Grok…">
      {({ voice }) => (
        <Field id="xai-voice" label="Voix de Grok">
          <NativeSelect
            id="xai-voice"
            wrapperClassName="w-full"
            value={saved ?? voice}
            onChange={(event) => {
              const next = event.target.value;
              void run(
                'Voix de Grok enregistrée.',
                async () => {
                  const result = await api.setXaiVoice(next);
                  setSaved(result.voice);
                },
                { key: 'xai-voice', payload: next },
              );
            }}
          >
            {XAI_VOICES.map((item) => (
              <NativeSelectOption key={item.id} value={item.id}>
                {item.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}
    </ResourceState>
  );
}
