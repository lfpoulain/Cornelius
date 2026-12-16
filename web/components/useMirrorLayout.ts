import { useLayoutEffect, useRef } from 'react';

// Les lignes de liste et les sources sont indivisibles. Un miroir ne défile pas.
// On garde la valeur ou, pour une liste sans valeur principale, son premier résultat.
function fitCard(card: HTMLElement) {
  const body = card.querySelector<HTMLElement>('.card-body');
  const surface = card.querySelector<HTMLElement>('.card-surface');
  if (!body || !surface || !card.getClientRects().length) return;
  const fits = () =>
    body.scrollHeight <= body.clientHeight + 1 && surface.scrollHeight <= surface.clientHeight + 1;
  if (fits()) return;
  card.dataset.dense = '';
  if (fits()) return;
  const rows = [...body.querySelectorAll<HTMLElement>('.card-items > div')];
  const value = body.querySelector('.card-value');
  const candidates = [
    ...rows.slice(1).reverse(),
    value || rows.length ? body.querySelector('.card-description') : null,
    card.querySelector('.card-source'),
    value ? body.querySelector('.card-items') : null,
    value ? body.querySelector('.card-media-picture') : null,
    card.querySelector('.card-kicker'),
    value || rows.length ? body.querySelector('.card-subtitle') : null,
  ];
  for (const part of candidates) {
    if (!part?.getClientRects().length) continue;
    part.setAttribute('data-omit', '');
    if (fits()) return;
  }
  card.dataset.summary = '';
}

function arrange(mirror: HTMLElement) {
  const permanent = mirror.querySelector<HTMLElement>('.mirror-permanent');
  const cards = [...mirror.querySelectorAll<HTMLElement>('.display-card')];
  const main = mirror.querySelector<HTMLElement>('.mirror-card-rail-main');
  const secondary = mirror.querySelector<HTMLElement>('.mirror-card-rail-secondary');
  const portrait = mirror.clientHeight >= mirror.clientWidth;
  if (!permanent && !cards.length) return;
  for (const part of mirror.querySelectorAll('[data-omit]')) part.removeAttribute('data-omit');
  for (const card of cards) {
    delete card.dataset.dense;
    delete card.dataset.summary;
  }
  if (permanent) {
    // Les alarmes, la lecture audio et la ligne d’état ont la priorité sur les relevés.
    // L’orbe est centrée indépendamment de la grille, son disque occupe 63 % de son ancre.
    const orb = mirror.querySelector<HTMLElement>('.mirror-orb-anchor')!;
    const top = mirror.querySelector<HTMLElement>('.mirror-top')!;
    permanent.dataset.room = 'full';
    const limit = Math.min(
      top.getBoundingClientRect().bottom + 1,
      (mirror.clientHeight - orb.offsetWidth * 0.65) / 2,
    );
    for (const level of ['full', 'short', 'compact', 'minimal', 'none']) {
      permanent.dataset.room = level;
      // Sur un téléphone couché, une ligne de plus en haut peut rogner les deux
      // cartes de droite. Réserver la hauteur de deux titres et de leurs marges.
      if (permanent.getBoundingClientRect().bottom > limit) continue;
      if (portrait || !secondary || secondary.clientHeight >= 114 || level === 'minimal') break;
    }
  }
  // Les cartes complémentaires en portrait prennent de la hauteur à la principale.
  // Si même un résumé ne rentre pas, on rend cette place à la réponse en cours.
  if (main && secondary && portrait && main.clientHeight < 130)
    secondary.setAttribute('data-omit', '');
  for (const card of cards) fitCard(card);
}

/** Recalcul uniquement à l’arrivée d’un contenu, au chargement des polices ou si l’espace
 * disponible change. Les attributs de présentation et l’animation de l’orbe sont ignorés. */
export function useMirrorLayout() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const mirror = ref.current;
    if (!mirror) return;
    const update = () => arrange(mirror);
    const mutations = new MutationObserver(update);
    const sizes = new ResizeObserver(update);
    sizes.observe(mirror);
    for (const part of mirror.querySelectorAll(
      '.mirror-footer, .mirror-orb-anchor, .mirror-header',
    ))
      sizes.observe(part);
    for (const part of mirror.querySelectorAll('.mirror-top, .mirror-stack'))
      mutations.observe(part, { childList: true, subtree: true, characterData: true });
    document.fonts.addEventListener('loadingdone', update);
    update();
    return () => {
      mutations.disconnect();
      sizes.disconnect();
      document.fonts.removeEventListener('loadingdone', update);
    };
  }, []);
  return ref;
}
