import type { MirrorState } from '../../../shared/types';
import { api } from '../../api';
import type { RunAction } from './types';
import { Switch } from '../ui/switch';
import { Label } from '../ui/label';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

export function PrivacyMode({ state, run }: { state: MirrorState; run: RunAction }) {
  const enabled = state.privacyMode;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Mode vie privée</CardTitle>
        <CardDescription>
          Quand la caméra du miroir détecte plusieurs personnes, Cornelius bloque toute nouvelle
          conversation et{' '}
          {state.session.mode === 4
            ? 'termine la conversation en cours si elle est associée à un profil.'
            : 'termine la conversation en cours.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="privacy-mode">
            {enabled ? 'Mode vie privée activé' : 'Mode vie privée désactivé'}
          </Label>
          <Switch
            id="privacy-mode"
            checked={enabled}
            onCheckedChange={(checked) => {
              void run(checked ? 'Mode vie privée activé.' : 'Mode vie privée désactivé.', () =>
                api.privacy(checked),
              );
            }}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Ce réglage nécessite une caméra allumée. Il ne détecte pas les voix autour de vous et ne
          ferme pas les conversations des satellites.
        </p>
      </CardContent>
    </Card>
  );
}
