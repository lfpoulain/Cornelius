import assert from 'node:assert/strict';
import test from 'node:test';
import { ambientProfile } from '../shared/ambient.js';
import { ownerAlone } from '../server/alarms.js';
import type { MirrorState } from '../shared/types.js';

const PID = 'profil-1';

/**
 * Mode « la voix ouvre, la caméra confirme » : avant la confirmation du visage, l'identité est
 * provisoire. Le miroir montre le prénom (activeProfile) et la caméra peint la présence, mais
 * dataProfileId reste null. Les lecteurs d'état doivent alors se comporter comme au foyer, puis
 * comme pour la personne une fois le visage confirmé (dataProfileId renseigné).
 */
function mirror(dataProfileId: string | null): MirrorState {
  return {
    browserConnected: true,
    privacyMode: false,
    profiles: [{ id: PID, name: 'Alex' }],
    activeProfile: { id: PID, name: 'Alex' },
    dataProfileId,
    presence: {
      health: 'ok',
      state: 'present',
      peopleCount: 1,
      people: [{ trackId: '0', profileId: PID }],
    },
  } as unknown as MirrorState;
}

test('provisoire : les modules personnels et le texte des rappels restent au foyer', () => {
  const provisoire = mirror(null);
  // Modules d'ambiance : au foyer (null), pas les sources personnelles de la personne.
  assert.equal(ambientProfile(provisoire), null);
  // Le texte d'un rappel personnel ne s'affiche pas tant que le visage n'est pas confirmé.
  assert.equal(ownerAlone(provisoire, PID), false);
});

test('visage confirmé : modules personnels et rappels reviennent à la personne', () => {
  const confirme = mirror(PID);
  assert.equal(ambientProfile(confirme), PID);
  assert.equal(ownerAlone(confirme, PID), true);
});
