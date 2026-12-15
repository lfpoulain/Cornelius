import { useEffect, useState } from 'react';
import type { LiveEndpointView } from '../../../shared/live-endpoint';
import { api } from '../../api';
import { useAdminResource } from './useAdminResource';

/** Un seul état pour la voix et la délégation. Relu à chaque arrivée, y compris après reconnexion. */
export function useLiveEndpoint(autoList: boolean) {
  const resource = useAdminResource(api.liveEndpoint);
  const [saved, update] = useState<LiveEndpointView | null>(null);
  const view = saved ?? resource.data;
  const url = view?.effectiveBaseUrl;
  const needsModels = autoList && !!view && view.kind !== 'openai' && !view.models.length;
  useEffect(() => {
    if (!needsModels) return;
    let active = true;
    // Une lecture tardive de l’ancienne adresse ne doit jamais écraser une saisie récente.
    void api
      .liveModels()
      .then((result) => {
        if (active && result.effectiveBaseUrl === url) update(result);
      })
      .catch(() => {
        // « Relire la liste » permet une nouvelle tentative avec le détail de l’erreur.
      });
    return () => {
      active = false;
    };
  }, [needsModels, url]);
  const reloadModels = async () => {
    const next = await api.liveModels();
    update(next);
  };
  return { resource, view, update, reloadModels };
}
