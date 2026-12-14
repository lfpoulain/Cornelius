import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { webBuildReader } from '../server/web-build.js';
import { webBuildAction } from '../web/useReloadOnNewBuild.js';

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
