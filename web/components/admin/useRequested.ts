import { useCallback, useEffect, useRef, useState } from 'react';

/** Réglages comparables quel que soit l’ordre de leurs champs. */
function keyOf(value: unknown): string {
  return JSON.stringify(
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.entries(value)
          .filter(([, entry]) => entry !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : 1))
      : value,
  );
}

/**
 * Valeur d’un réglage enregistré sans bouton. Le choix demandé s’affiche tant que le serveur ne
 * l’a pas confirmé, et un second choix rapide part de lui, pas de l’état encore en retard. Refusé,
 * l’affichage revient à ce que le serveur a gardé ; accepté, il suit le prochain état du serveur
 * (un volume changé entre-temps à la voix, par exemple).
 */
export function useRequested<T>(saved: T) {
  const [requested, setRequested] = useState<{ value: T; accepted: boolean } | null>(null);
  const savedKey = keyOf(saved);
  useEffect(() => {
    setRequested((current) =>
      current && (current.accepted || keyOf(current.value) === savedKey) ? null : current,
    );
  }, [savedKey]);
  const request = async (value: T, send: () => Promise<boolean>) => {
    const mine = { value, accepted: false };
    setRequested(mine);
    const ok = await send();
    setRequested((current) => (current !== mine ? current : ok ? { value, accepted: true } : null));
    return ok;
  };
  return [requested ? requested.value : saved, request] as const;
}

/**
 * Enregistrement d’un curseur : une fois posé, pas à chaque cran. En quittant la page avant ce
 * délai, le dernier cran part quand même.
 */
export function useSettled(delayMs = 400) {
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; go: () => void } | null>(null);
  useEffect(() => () => waiting.current?.go(), []);
  return useCallback(
    (send: () => Promise<boolean>) =>
      new Promise<boolean>((resolve) => {
        if (waiting.current) clearTimeout(waiting.current.timer);
        const go = () => {
          clearTimeout(timer);
          waiting.current = null;
          void send().then(resolve);
        };
        const timer = setTimeout(go, delayMs);
        waiting.current = { timer, go };
      }),
    [delayMs],
  );
}
