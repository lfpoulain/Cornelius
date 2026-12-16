import { createContext, useCallback, useContext, useEffect, useId, useRef } from 'react';

export type RegisterUnsaved = (key: string, dirty: boolean) => void;

export const UnsavedChangesContext = createContext<RegisterUnsaved>(() => {});

/** Un changement de personne démonte son formulaire. Ne compter ici que les brouillons
 * de ce formulaire, en gardant la protection de sortie pour toute la rubrique. */
export function usePersonDrafts() {
  const parent = useContext(UnsavedChangesContext);
  const drafts = useRef(new Set<string>());
  const register = useCallback<RegisterUnsaved>(
    (key, dirty) => {
      if (dirty) drafts.current.add(key);
      else drafts.current.delete(key);
      parent(key, dirty);
    },
    [parent],
  );
  const confirmChange = useCallback(
    () =>
      drafts.current.size === 0 ||
      window.confirm('Changer de personne et abandonner les modifications non enregistrées ?'),
    [],
  );
  return { register, confirmChange };
}

/** Signale un brouillon non enregistré : l’admin demande confirmation avant de quitter la rubrique. */
export function useUnsavedChanges(dirty: boolean) {
  const register = useContext(UnsavedChangesContext);
  const key = useId();
  useEffect(() => {
    register(key, dirty);
    return () => register(key, false);
  }, [register, key, dirty]);
}
