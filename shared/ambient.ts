import type { MirrorState } from './types.js';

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
