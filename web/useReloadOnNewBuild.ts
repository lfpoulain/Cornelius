import { useCallback, useEffect, useRef } from 'react';
import type { MirrorState } from '../shared/types';

/** Intervalle de vérification de l’interface servie (aussi vérifiée à chaque redémarrage du serveur). */
export const WEB_BUILD_CHECK_MS = 60_000;

const reloadPage = () => location.reload();

export type WebBuildAction = 'remember' | 'reload' | 'wait' | 'none';

/**
 * Décide quoi faire d’une empreinte lue sur /api/health.
 * - loaded : empreinte de la page affichée (undefined tant qu’aucune n’a été lue) ;
 * - served : empreinte servie maintenant (null sans interface construite, par exemple sous Vite) ;
 * - idle : le miroir est au repos (voir `mirrorAtRest`) — on ne coupe jamais une conversation,
 *   une radio ou un enregistrement de visage ou de voix.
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
 * Le miroir est au repos et peut se recharger sans rien couper :
 * - phase `idle`, ou `blocked` (services IA bloqués, Cornelius pas encore configuré) : personne
 *   ne parle, comme pour le mot d’appel côté serveur ;
 * - rien ne joue, aucune annonce n’est lue et aucune alarme ne sonne ;
 * - aucun enregistrement de visage ou de voix en cours (caméra ou micro du navigateur).
 * Sans état encore reçu, rien n’est en cours.
 */
export function mirrorAtRest(
  state:
    | Pick<
        MirrorState,
        'session' | 'player' | 'faceEnrollment' | 'voiceEnrollment' | 'announcement' | 'alarms'
      >
    | null
    | undefined,
): boolean {
  if (!state) return true;
  return (
    (state.session.phase === 'idle' || state.session.phase === 'blocked') &&
    !state.player &&
    !state.announcement &&
    !state.alarms?.ringing.length &&
    !state.faceEnrollment &&
    !state.voiceEnrollment
  );
}

/**
 * Recharge le miroir quand le serveur sert une nouvelle interface (mise à jour, `npm run build`).
 * Sans cela, un écran en mode kiosque garde l’ancienne page jusqu’à un rechargement manuel, et
 * les nouveautés de l’interface n’apparaissent pas alors que le serveur est déjà à jour.
 */
export function useReloadOnNewBuild(
  idle: boolean,
  bootId: string | undefined,
  reload: () => void = reloadPage,
) {
  const loaded = useRef<string | undefined>(undefined);
  const previousBoot = useRef(bootId);
  const request = useRef(0);
  const pending = useRef(false);
  const idleRef = useRef(idle);
  idleRef.current = idle;

  const check = useCallback(async () => {
    const current = ++request.current;
    try {
      const response = await fetch('/api/health', { cache: 'no-store' });
      if (!response.ok) return;
      const { webBuild } = (await response.json()) as { webBuild?: string | null };
      if (current !== request.current) return;
      const action = webBuildAction(loaded.current, webBuild, idleRef.current);
      pending.current = action === 'wait';
      if (action === 'remember') loaded.current = webBuild ?? undefined;
      else if (action === 'reload') reload();
    } catch {
      // Serveur injoignable (redémarrage en cours) : la prochaine vérification suffira.
    }
  }, [reload]);

  useEffect(() => {
    void check();
    const timer = setInterval(() => void check(), WEB_BUILD_CHECK_MS);
    return () => {
      request.current++;
      clearInterval(timer);
    };
  }, [check]);

  // Le serveur peut redémarrer au moment où le miroir revient au repos. Une seule
  // vérification pour les deux événements évite de recharger deux fois la page.
  useEffect(() => {
    const restarted = bootId && previousBoot.current !== bootId;
    previousBoot.current = bootId;
    if ((restarted && loaded.current !== undefined) || (pending.current && idle)) void check();
  }, [bootId, idle, check]);
}
