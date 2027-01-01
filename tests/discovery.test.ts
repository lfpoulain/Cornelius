import assert from 'node:assert/strict';
import test from 'node:test';
import { announceSatellites, mdnsSocketOptions } from '../server/discovery.js';

test('mDNS : hors Windows, la socket écoute toutes les adresses pour entendre les recherches', () => {
  for (const platform of ['linux', 'darwin'] as const)
    assert.deepEqual(mdnsSocketOptions('10.0.0.5', platform), {
      interface: '10.0.0.5',
      bind: '0.0.0.0',
    });
  assert.deepEqual(mdnsSocketOptions('10.0.0.5', 'win32'), { interface: '10.0.0.5' });
});

test('mDNS : une adresse inutilisable ne fait pas tomber le serveur', async () => {
  // 192.0.2.1 est réservée à la documentation : aucune machine ne la porte. Sans écouteur, l’échec
  // de multicast-dns serait une erreur que rien n’attrape, et arrêterait ce test.
  const errors: unknown[] = [];
  const withdraw = announceSatellites({
    port: 3443,
    keyFingerprint: null,
    onError: (error) => errors.push(error),
    addresses: () => ['192.0.2.1'],
  });
  await new Promise((done) => setTimeout(done, 300));
  // Hors Windows, la socket écoute toutes les adresses : elle peut s’ouvrir quand même.
  if (process.platform === 'win32') assert.ok(errors.length > 0);
  await withdraw();
});
