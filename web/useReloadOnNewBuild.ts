import { useCallback, useEffect, useRef } from 'react';
import type { SessionPhase } from '../shared/types';

/** Intervalle de vérification de l’interface servie (aussi vérifiée à chaque redémarrage du serveur). */
export const WEB_BUILD_CHECK_MS = 60_000;

const reloadPage = () => location.reload();

export type WebBuildAction = 'remember' | 'reload' | 'wait' | 'none';

/**
 * Décide quoi faire d’une empreinte lue sur /api/health.
 * - loaded : empreinte de la page affichée (undefined tant qu’aucune n’a été lue) ;
 * - served : empreinte servie maintenant (null sans interface construite, par exemple sous Vite) ;
 * - idle : aucune conversation en cours — on ne coupe jamais quelqu’un en pleine phrase.
 */
export function webBuildAction(
  loaded: string | undefined,
  served: string | null | undefined,
  idle: boolean,
): WebBuildAction {
  if (!served) return 'none';
  if (loaded === undefined) return 'remember';
  if (served === loaded) return 'none';
  return idle ? 'reload' : 'wait';
}

/**
 * Recharge le miroir quand le serveur sert une nouvelle interface (mise à jour, `npm run build`).
 * Sans cela, un écran en mode kiosque garde l’ancienne page jusqu’à un rechargement manuel, et
 * les nouveautés de l’interface n’apparaissent pas alors que le serveur est déjà à jour.
 */
export function useReloadOnNewBuild(
  phase: SessionPhase | undefined,
  bootId: string | undefined,
  reload: () => void = reloadPage,
) {
  const loaded = useRef<string | undefined>(undefined);
  const pending = useRef(false);
  const idle = phase === undefined || phase === 'idle';
  const idleRef = useRef(idle);
  idleRef.current = idle;

  const check = useCallback(async () => {
    try {
      const response = await fetch('/api/health', { cache: 'no-store' });
      if (!response.ok) return;
      const { webBuild } = (await response.json()) as { webBuild?: string | null };
      const action = webBuildAction(loaded.current, webBuild, idleRef.current);
      if (action === 'remember') loaded.current = webBuild ?? undefined;
      else if (action === 'reload') reload();
      else if (action === 'wait') pending.current = true;
    } catch {
      // Serveur injoignable (redémarrage en cours) : la prochaine vérification suffira.
    }
  }, [reload]);

  useEffect(() => {
    void check();
    const timer = setInterval(() => void check(), WEB_BUILD_CHECK_MS);
    return () => clearInterval(timer);
  }, [check]);

  // Un nouveau bootId signale un redémarrage du serveur, souvent après une mise à jour.
  useEffect(() => {
    if (bootId && loaded.current !== undefined) void check();
  }, [bootId, check]);

  // Mise à jour repérée pendant une conversation : recharger dès qu’elle se termine.
  useEffect(() => {
    if (pending.current && idle) {
      pending.current = false;
      reload();
    }
  }, [idle, reload]);
}
