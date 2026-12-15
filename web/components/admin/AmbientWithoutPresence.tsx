import type { MirrorState } from '../../../shared/types';
import { api } from '../../api';
import type { RunAction } from './types';
import { Switch } from '../ui/switch';
import { Label } from '../ui/label';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

/** Affichage permanent du foyer même sans présence détectée (#91). */
export function AmbientWithoutPresence({ state, run }: { state: MirrorState; run: RunAction }) {
  const enabled = state.ambientWithoutPresence === true;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Affichage permanent sans présence</CardTitle>
        <CardDescription>
          Les informations permanentes des sources du foyer (heure, météo, transports…) restent
          affichées même quand personne n’est détecté devant le miroir, par exemple quand la caméra
          est éteinte en veille. Les sources personnelles, comme l’agenda, n’apparaissent toujours
          que pour la personne reconnue.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="ambient-without-presence">
            {enabled ? 'Affiché même sans présence' : 'Affiché seulement devant le miroir'}
          </Label>
          <Switch
            id="ambient-without-presence"
            checked={enabled}
            onCheckedChange={(checked) => {
              void run(
                checked
                  ? 'Affichage permanent même sans présence.'
                  : 'Affichage permanent seulement devant le miroir.',
                () => api.ambientWithoutPresence(checked),
              );
            }}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Le mode vie privée garde la priorité : avec plusieurs personnes, rien ne s’affiche.
          L’économiseur d’écran masque toujours l’affichage.
        </p>
      </CardContent>
    </Card>
  );
}
