import type { MirrorState } from './types.js';
import type { AddonDisplay } from './addons.js';

// L’ordre des tuiles est celui de « Sur le miroir », indépendamment des favoris
// du navigateur ou de l’ordre dans lequel le serveur a chargé les modules.
const dailyOrder = ['clock', 'weather', 'transit', 'ragator'];
type Module = { id: string; sourceLabel: string; display?: AddonDisplay | null };

export function compareModules(a: Module, b: Module): number {
  const rank = ({ id }: Module) => dailyOrder.indexOf(id) + 1 || dailyOrder.length + 1;
  return (
    Number(a.display?.group === 'home') - Number(b.display?.group === 'home') ||
    rank(a) - rank(b) ||
    (a.display?.name ?? a.sourceLabel).localeCompare(b.display?.name ?? b.sourceLabel, 'fr') ||
    a.id.localeCompare(b.id)
  );
}

/**
 * undefined : ne rien afficher ; null : sources du foyer uniquement.
 *
 * Sans présence détectée (personne devant le miroir, caméra éteinte en veille ou indisponible),
 * rien ne s'affiche, sauf si l'option « même sans présence détectée » est active : alors les
 * sources du foyer seulement, jamais une source personnelle (#91).
 */
export function ambientProfile(state: MirrorState): string | null | undefined {
  if (
    !state.browserConnected ||
    state.privacyBlocked ||
    (state.privacyMode && state.presence.peopleCount > 1)
  )
    return undefined;
  if (
    state.presence.health !== 'ok' ||
    state.presence.state === 'absent' ||
    state.presence.peopleCount === 0
  )
    return state.ambientWithoutPresence ? null : undefined;
  const profileId = state.dataProfileId;
  if (!profileId || state.presence.recognizedProfileIds?.includes(profileId) === false) return null;
  return state.presence.people.some((person) => person.profileId === profileId) ? profileId : null;
}
