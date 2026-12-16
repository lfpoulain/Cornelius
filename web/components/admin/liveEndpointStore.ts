import { useEffect, useRef, useState } from 'react';
import type { LiveEndpointView } from '../../../shared/live-endpoint';
import { api } from '../../api';
import { useAdminResource } from './useAdminResource';

/** Un seul état pour la voix et la délégation. Relu à chaque arrivée, y compris après reconnexion. */
export function useLiveEndpoint(autoList: boolean) {
  const resource = useAdminResource(api.liveEndpoint);
  const [saved, setSaved] = useState<LiveEndpointView | null>(null);
  const revision = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const view = saved ?? resource.data;
  const url = view?.effectiveBaseUrl;
  const needsModels =
    !refreshing && autoList && !!view && view.kind !== 'openai' && !view.models.length;
  const update = (next: LiveEndpointView) => {
    revision.current++;
    setRefreshing(false);
    setSaved(next);
  };
  // Le serveur identifié et ses modèles dépendent de la clé, même à adresse inchangée.
  const accessChanged = async () => {
    const request = ++revision.current;
    setRefreshing(true);
    if (view)
      setSaved({
        ...view,
        models: [],
        legacyKey: false,
        kind: view.kind === 'openai' ? 'openai' : 'compatible',
      });
    try {
      const current = await api.liveEndpoint();
      if (request === revision.current) setSaved(current);
    } finally {
      if (request === revision.current) setRefreshing(false);
    }
  };
  useEffect(() => {
    if (!needsModels) return;
    let active = true;
    const request = revision.current;
    // Une lecture tardive de l’ancienne adresse ne doit jamais écraser une saisie récente.
    void api
      .liveModels()
      .then((result) => {
        if (active && request === revision.current && result.effectiveBaseUrl === url)
          setSaved(result);
      })
      .catch(() => {
        // « Relire la liste » permet une nouvelle tentative avec le détail de l’erreur.
      });
    return () => {
      active = false;
    };
  }, [needsModels, url]);
  const reloadModels = async () => {
    const request = revision.current;
    const next = await api.liveModels();
    if (request === revision.current && next.effectiveBaseUrl === url) update(next);
  };
  return { resource, view, update, reloadModels, accessChanged };
}
