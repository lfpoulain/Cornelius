import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { webBuildReader } from '../server/web-build.js';
import { mirrorAtRest, webBuildAction } from '../web/useReloadOnNewBuild.js';

test('empreinte de l’interface : stable, puis différente après un nouveau build', () => {
  const root = mkdtempSync(join(tmpdir(), 'cornelius-web-'));
  try {
    const read = webBuildReader(root);
    assert.equal(read(), null, 'sans index.html, pas d’empreinte');
    writeFileSync(join(root, 'index.html'), '<script src="/assets/index-AAAA.js"></script>');
    const first = read();
    assert.match(first ?? '', /^[0-9a-f]{16}$/);
    assert.equal(read(), first);
    writeFileSync(join(root, 'index.html'), '<script src="/assets/index-BBBB.js"></script>');
    utimesSync(join(root, 'index.html'), new Date(), new Date(Date.now() + 5_000));
    assert.notEqual(read(), first);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  assert.equal(webBuildReader(undefined)(), null, 'sans interface construite (Vite)');
});

test('rechargement du miroir : seulement si l’interface a changé, jamais en conversation', () => {
  assert.equal(webBuildAction(undefined, 'a', true), 'remember');
  assert.equal(webBuildAction('a', 'a', true), 'none');
  assert.equal(webBuildAction('a', 'b', true), 'reload');
  assert.equal(webBuildAction('a', 'b', false), 'wait');
  assert.equal(webBuildAction('a', null, true), 'none', 'serveur sans interface construite');
  assert.equal(webBuildAction(undefined, undefined, true), 'none', 'ancien serveur sans webBuild');
});

const atRest = (
  phase: 'idle' | 'blocked' | 'connecting' | 'ready' | 'closing',
  extra: {
    player?: unknown;
    faceEnrollment?: boolean;
    voiceEnrollment?: boolean;
    announcement?: unknown;
    ringing?: boolean;
  } = {},
) =>
  mirrorAtRest({
    session: { phase } as never,
    player: (extra.player ?? null) as never,
    faceEnrollment: extra.faceEnrollment,
    voiceEnrollment: extra.voiceEnrollment,
    announcement: (extra.announcement ?? null) as never,
    alarms: { ringing: extra.ringing ? [{ id: 'reveil' }] : [] } as never,
  });

test('rechargement du miroir : la phase blocked compte comme du repos', () => {
  // Services IA bloqués, ou Cornelius pas encore configuré : personne ne parle.
  assert.equal(atRest('blocked'), true);
  assert.equal(webBuildAction('a', 'b', atRest('blocked')), 'reload');
  assert.equal(atRest('idle'), true);
  assert.equal(webBuildAction('a', 'b', atRest('connecting')), 'wait');
  assert.equal(webBuildAction('a', 'b', atRest('ready')), 'wait');
  assert.equal(webBuildAction('a', 'b', atRest('closing')), 'wait');
  assert.equal(mirrorAtRest(undefined), true, 'aucun état reçu : rien en cours');
});

test('rechargement du miroir : une alarme en train de sonner ne doit pas être coupée', () => {
  assert.equal(atRest('idle', { ringing: true }), false);
  assert.equal(atRest('blocked', { ringing: true }), false);
  assert.equal(atRest('idle', { ringing: false }), true);
});

test('rechargement du miroir : attendre la fin de la lecture', () => {
  const radio = { id: 'x', status: 'playing', title: 'Radio', volume: 5 };
  assert.equal(webBuildAction('a', 'b', atRest('idle', { player: radio })), 'wait');
  assert.equal(webBuildAction('a', 'b', atRest('blocked', { player: radio })), 'wait');
  assert.equal(webBuildAction('a', 'b', atRest('idle', { player: null })), 'reload');
});

test('rechargement du miroir : attendre la fin d’un enregistrement de visage ou de voix', () => {
  assert.equal(webBuildAction('a', 'b', atRest('idle', { faceEnrollment: true })), 'wait');
  assert.equal(webBuildAction('a', 'b', atRest('idle', { faceEnrollment: false })), 'reload');
  assert.equal(webBuildAction('a', 'b', atRest('idle', { voiceEnrollment: true })), 'wait');
  assert.equal(webBuildAction('a', 'b', atRest('idle', { voiceEnrollment: false })), 'reload');
  // Ancien serveur, sans le champ : rien ne bloque.
  assert.equal(webBuildAction('a', 'b', atRest('idle')), 'reload');
});

test('rechargement du miroir : attendre la fin d’une annonce', () => {
  const announcement = { id: 'a', text: 'Le linge est prêt.' };
  assert.equal(webBuildAction('a', 'b', atRest('idle', { announcement })), 'wait');
  assert.equal(webBuildAction('a', 'b', atRest('idle', { announcement: null })), 'reload');
});
