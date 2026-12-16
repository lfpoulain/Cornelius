/** L’orbe vise 30 images/s, ou 4 en mouvement réduit. */
export function orbFrameTime(last: number, at: number, reducedMotion: boolean): number | null {
  if (!Number.isFinite(last)) return at;
  const interval = reducedMotion ? 250 : 1000 / 30;
  // Un horodatage arrondi à 33,3 ms valide bien la première période de 33,33 ms.
  // Appliquer la tolérance au décompte aussi évite de redessiner cette même période.
  const periods = Math.floor((at - last + 0.5) / interval);
  return periods > 0 ? last + periods * interval : null;
}

/** Cadence des rappels du navigateur, indépendante de la fréquence de dessin de l’orbe. */
export function observeDisplayRate(
  browser: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> & {
    document: EventTarget & { readonly hidden: boolean };
  },
  report: (fps: number) => void,
) {
  let handle: number | undefined;
  let start: number | undefined;
  let frames = 0;
  function loop(at: number) {
    if (browser.document.hidden) return;
    if (start === undefined) start = at;
    else {
      frames++;
      if (at - start >= 5_000) {
        report(Math.round((frames * 1000) / (at - start)));
        frames = 0;
        start = at;
      }
    }
    handle = browser.requestAnimationFrame(loop);
  }
  function reset() {
    if (handle !== undefined) browser.cancelAnimationFrame(handle);
    frames = 0;
    start = undefined;
    handle = browser.document.hidden ? undefined : browser.requestAnimationFrame(loop);
  }
  browser.document.addEventListener('visibilitychange', reset);
  reset();
  return () => {
    if (handle !== undefined) browser.cancelAnimationFrame(handle);
    browser.document.removeEventListener('visibilitychange', reset);
  };
}
