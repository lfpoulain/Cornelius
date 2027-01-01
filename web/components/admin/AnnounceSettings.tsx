import { useEffect, useState } from 'react';
import {
  ANNOUNCE_MAX_LENGTH_MAX,
  ANNOUNCE_MAX_LENGTH_MIN,
  type AnnounceView,
} from '../../../shared/announce';
import { ServiceKey } from './Secrets';
import { api } from '../../api';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import type { RunAction } from './types';

/**
 * Home Assistant → Annonces : Home Assistant fait parler le miroir (POST /api/announce).
 * Désactivé par défaut ; la voix est celle du fournisseur choisi pour la conversation.
 */
export function AnnounceSettings({ run }: { run: RunAction }) {
  const [view, setView] = useState<AnnounceView | null>(null);
  const [length, setLength] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void api
      .announce()
      .then((next) => {
        if (cancelled) return;
        setView(next);
        setLength(String(next.maxLength));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  if (!view)
    return failed ? (
      <p className="text-sm text-destructive" role="alert">
        Réglages des annonces indisponibles. Rechargez la page.
      </p>
    ) : null;
  const parsed = Number(length);
  const validLength =
    Number.isInteger(parsed) &&
    parsed >= ANNOUNCE_MAX_LENGTH_MIN &&
    parsed <= ANNOUNCE_MAX_LENGTH_MAX;
  const save = (label: string, next: { enabled: boolean; maxLength: number }) =>
    run(label, async () => {
      const saved = await api.setAnnounce(next);
      setView(saved);
      setLength(String(saved.maxLength));
    });
  return (
    <section className="space-y-3 rounded-md border p-4" aria-labelledby="announce-title">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <Label id="announce-title" htmlFor="announce-enabled">
            Annonces
          </Label>
          <p className="text-xs text-muted-foreground">
            Une automatisation de Home Assistant fait parler le miroir (« Quelqu’un sonne à la porte
            »). Le texte part chez le fournisseur vocal choisi pour être lu ; il n’est gardé ni dans
            la base ni dans le journal. Une annonce ne coupe jamais une conversation.
          </p>
        </div>
        <Switch
          id="announce-enabled"
          checked={view.enabled}
          onCheckedChange={(enabled) =>
            void save(enabled ? 'Annonces activées.' : 'Annonces désactivées.', {
              enabled,
              maxLength: view.maxLength,
            })
          }
        />
      </div>
      <div className="space-y-2 border-t pt-3">
        <h4 className="text-sm font-medium">Jeton de déclenchement</h4>
        <p className="text-xs text-muted-foreground">
          Un mot de passe que vous inventez, long et difficile à deviner. Recopiez-le ensuite dans
          l’en-tête Authorization de Home Assistant. Une fois défini, il protège aussi le démarrage
          d’une conversation par le réseau local.
        </p>
        {view.enabled && !view.tokenConfigured && (
          <p className="text-xs text-destructive" role="status">
            Annonces bloquées sans jeton.
          </p>
        )}
        <ServiceKey
          env="CORNELIUS_TRIGGER_TOKEN"
          run={run}
          onConfigured={(tokenConfigured) =>
            setView((current) => current && { ...current, tokenConfigured })
          }
        />
      </div>
      {!view.supported && view.reason && (
        <p className="text-xs text-destructive" role="status">
          {view.reason}
        </p>
      )}
      <div className="flex items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="announce-max-length">Longueur maximale (caractères)</Label>
          <Input
            id="announce-max-length"
            type="number"
            inputMode="numeric"
            min={ANNOUNCE_MAX_LENGTH_MIN}
            max={ANNOUNCE_MAX_LENGTH_MAX}
            className="w-28"
            value={length}
            aria-invalid={!validLength}
            onChange={(event) => setLength(event.target.value)}
            onBlur={() => {
              if (!validLength) {
                setLength(String(view.maxLength));
                return;
              }
              if (parsed !== view.maxLength)
                void save(`Annonces : ${parsed} caractères au plus.`, {
                  enabled: view.enabled,
                  maxLength: parsed,
                });
            }}
          />
        </div>
        <p className="pb-2 text-xs text-muted-foreground">
          Ce mois-ci : {view.usage.month.count} annonce{view.usage.month.count > 1 ? 's' : ''},{' '}
          {view.usage.month.characters} caractères.
        </p>
      </div>
    </section>
  );
}
