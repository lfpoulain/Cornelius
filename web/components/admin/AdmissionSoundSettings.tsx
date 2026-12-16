import { Volume2 } from 'lucide-react';
import {
  ADMISSION_SOUNDS,
  ADMISSION_SOUND_LABELS,
  DEFAULT_ADMISSION_SOUND,
  type AdmissionSound,
  type AdmissionSoundId,
} from '../../../shared/admission-sound';
import type { MirrorState } from '../../../shared/types';
import { api } from '../../api';
import { previewAdmissionSound } from '../../audio/admission-sound';
import type { RunAction } from './types';
import { Button } from '../ui/button';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

type Choice = AdmissionSoundId | 'none';

/** Un seul choix : aucun son, ou l’un des sons, écouté dès qu’il est choisi. */
export function AdmissionSoundSettings({ state, run }: { state: MirrorState; run: RunAction }) {
  const settings = state.admissionSound ?? DEFAULT_ADMISSION_SOUND;
  const current: Choice = settings.enabled ? settings.sound : 'none';
  const save = (choice: Choice) => {
    // « Aucun son » garde le dernier son choisi, retrouvé si le son est réactivé ailleurs.
    const next: AdmissionSound =
      choice === 'none' ? { ...settings, enabled: false } : { enabled: true, sound: choice };
    const label =
      choice === 'none'
        ? 'Son d’ouverture désactivé.'
        : 'Son « ' + ADMISSION_SOUND_LABELS[choice].label + ' » choisi.';
    return run(label, () => api.admissionSound(next), { key: 'admission-sound', payload: next });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Son d’ouverture</CardTitle>
        <CardDescription>
          Le miroir émet ce son au début de la conversation, dès que la voix est activée. Choisissez
          un son pour l’écouter sur cet appareil.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center gap-3">
          <NativeSelect
            aria-label="Son joué à l’ouverture"
            aria-describedby="admission-sound-description"
            wrapperClassName="w-full max-w-sm"
            value={current}
            onChange={(event) => {
              const choice = event.target.value as Choice;
              if (choice !== 'none') void previewAdmissionSound(choice);
              void save(choice);
            }}
          >
            <NativeSelectOption value="none">Aucun son</NativeSelectOption>
            {ADMISSION_SOUNDS.map((sound) => (
              <NativeSelectOption key={sound} value={sound}>
                {ADMISSION_SOUND_LABELS[sound].label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {current !== 'none' && (
            <Button
              variant="outline"
              size="sm"
              aria-label={'Écouter le son ' + ADMISSION_SOUND_LABELS[current].label}
              onClick={() => void previewAdmissionSound(current)}
            >
              <Volume2 />
              Écouter
            </Button>
          )}
        </div>
        <p id="admission-sound-description" className="mt-2 text-sm text-muted-foreground">
          {current === 'none'
            ? 'La conversation s’ouvre en silence.'
            : ADMISSION_SOUND_LABELS[current].detail}
        </p>
      </CardContent>
    </Card>
  );
}
