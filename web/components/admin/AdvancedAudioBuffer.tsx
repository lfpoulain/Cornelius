import type { MirrorState } from '../../../shared/types';
import { api } from '../../api';
import type { RunAction } from './types';
import { Mic } from 'lucide-react';
import { CollapsibleSection } from './shared';
import { Switch } from '../ui/switch';
import { Label } from '../ui/label';

/** Micro gardé prêt sur cet ordinateur, pour parler sans attendre l’ouverture. */
export function AdvancedAudioBuffer({ state, run }: { state: MirrorState; run: RunAction }) {
  return (
    <CollapsibleSection
      icon={Mic}
      title="Micro gardé prêt"
      description={state.advancedAudioBuffer ? 'Activé · Bêta' : 'Désactivé · Bêta'}
      defaultOpen={false}
    >
      <p className="text-sm text-muted-foreground" id="advanced-audio-buffer-detail">
        Pour dire « Cornelius, allume la lumière » d’une traite, le micro reste prêt sur le miroir.
        Le son est envoyé au service vocal seulement après l’ouverture de la conversation. Ce mode
        expérimental peut retarder la réponse.
      </p>
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="advanced-audio-buffer">Garder le micro prêt</Label>
        <Switch
          id="advanced-audio-buffer"
          aria-describedby="advanced-audio-buffer-detail"
          checked={state.advancedAudioBuffer}
          onCheckedChange={(enabled) => {
            void run(
              enabled ? 'Micro gardé prêt : activé.' : 'Micro gardé prêt : désactivé.',
              () => api.advancedAudioBuffer(enabled),
              { key: 'advanced-audio-buffer', payload: enabled },
            );
          }}
        />
      </div>
    </CollapsibleSection>
  );
}
