import type { MirrorState } from '../../../shared/types';
import { api } from '../../api';
import type { RunAction } from './types';
import { Switch } from '../ui/switch';
import { Label } from '../ui/label';

export function AmbientWithoutPresence({ state, run }: { state: MirrorState; run: RunAction }) {
  return (
    <div className="flex items-start gap-3 rounded-md border p-3">
      <Switch
        id="ambient-without-presence"
        checked={state.ambientWithoutPresence === true}
        aria-describedby="ambient-presence-help"
        onCheckedChange={(enabled) => {
          void run(
            enabled
              ? 'Affichage du foyer même sans présence.'
              : 'Affichage du foyer sur détection de présence.',
            () => api.ambientWithoutPresence(enabled),
            { key: 'ambient-without-presence', payload: enabled },
          );
        }}
      />
      <div className="min-w-0 space-y-1">
        <Label className="leading-snug" htmlFor="ambient-without-presence">
          Afficher le foyer même sans présence détectée
        </Label>
        <p id="ambient-presence-help" className="text-xs leading-relaxed text-muted-foreground">
          Les sources permanentes, minuteurs, réveils et rappels du foyer restent visibles même
          quand la caméra est en veille. Les sources personnelles exigent toujours un visage
          reconnu. Le mode vie privée et l’économiseur d’écran gardent la priorité.
        </p>
      </div>
    </div>
  );
}
