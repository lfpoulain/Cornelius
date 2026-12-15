import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { type TestContext } from 'node:test';
import { inspectLocalive } from '../server/localive.js';
import {
  DEFAULT_LOCALIVE_BASE_URL,
  isLocaliveVoice,
  LocaliveError,
  normalizeLocaliveBaseUrl,
} from '../shared/localive.js';

const models = JSON.stringify({ data: [{ id: 'gpt-live-1', owned_by: 'localive' }] });
const unknown = { voices: null, ready: null, brain: null };

async function fixture(t: TestContext, handle: RequestListener) {
  const server = createServer(handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
}

test('Localive accepte une adresse de serveur ou de proxy et deux identifiants de voix', () => {
  assert.equal(normalizeLocaliveBaseUrl(''), DEFAULT_LOCALIVE_BASE_URL);
  assert.equal(normalizeLocaliveBaseUrl(' http://127.0.0.1:8787/ '), DEFAULT_LOCALIVE_BASE_URL);
  for (const suffix of ['', '/', '/v1', '/v1//'])
    assert.equal(
      normalizeLocaliveBaseUrl('https://maison/voix' + suffix),
      'https://maison/voix/v1',
    );
  for (const address of [
    'https://api.openai.com/v1',
    'http://API.OpenAI.com.:8888/proxy',
    'ftp://maison',
    'invalide',
    'https://moi:secret@maison',
    'https://maison/?jeton=secret',
    'https://maison/#partie',
    'https://maison/' + 'a'.repeat(512),
  ])
    assert.throws(() => normalizeLocaliveBaseUrl(address), LocaliveError);
  assert.deepEqual(['male', 'female', 'cedar', 'Lucien', null].filter(isLocaliveVoice), [
    'male',
    'female',
  ]);
});

test('Localive vérifie les modèles puis demande les voix sans jeton, sous le même préfixe', async (t) => {
  const requests: unknown[] = [];
  const voices = { female: 'Hélène', male: 'Lucien', default: 'male' };
  const url = await fixture(t, (req, res) => {
    requests.push([req.method, req.url, req.headers.authorization]);
    res.end(
      req.url?.endsWith('/models')
        ? models
        : JSON.stringify({
            ready: false,
            voices,
            brain: 'realtime1',
            brain_file: 'privé',
            error: 'privé',
          }),
    );
  });
  const result = await inspectLocalive(url + '/proxy/v1/', 'jeton-local', t.signal);
  assert.deepEqual(requests, [
    ['GET', '/proxy/v1/models', 'Bearer jeton-local'],
    ['GET', '/proxy/health', undefined],
  ]);
  assert.deepEqual(result, { ready: false, voices, brain: 'realtime1' });
});

test('Localive sans jeton conserve la détection si le proxy masque ou ralentit /health', async (t) => {
  const requests: unknown[] = [];
  const url = await fixture(t, (req, res) => {
    requests.push([req.url, req.headers.authorization]);
    if (req.url?.endsWith('/models')) res.end(models);
    else if (req.url === '/health') res.writeHead(404).end();
    else res.write('{"ready":');
  });
  assert.deepEqual(await inspectLocalive(url, undefined, t.signal), unknown);
  assert.deepEqual(await inspectLocalive(url + '/lent', '', t.signal), unknown);
  assert.deepEqual(requests, [
    ['/v1/models', undefined],
    ['/health', undefined],
    ['/lent/v1/models', undefined],
    ['/lent/health', undefined],
  ]);
});

test('Localive ne publie ni chemin de voix, ni fichier de modèle, ni jeton', async (t) => {
  const voices = {
    female: String.raw`C:\maison\Alice.safetensors`,
    male: 'Lucien',
    default: 'female',
  };
  const url = await fixture(t, (req, res) => {
    res.end(
      req.url === '/v1/models'
        ? models
        : JSON.stringify({
            ready: true,
            voices,
            brain: '/home/personne/modele.gguf',
          }),
    );
  });
  for (const privateLabel of [
    voices.female,
    'Alice.SAFETENSORS',
    'jeton-local',
    'Bearer sensible',
  ]) {
    voices.female = privateLabel;
    assert.deepEqual(await inspectLocalive(url, 'jeton-local', t.signal), {
      voices: { female: 'Voix personnalisée', male: 'Lucien', default: 'female' },
      ready: true,
      brain: null,
    });
  }
});

test('Localive refuse une redirection, les jetons invalides et les réponses étrangères ou démesurées', async (t) => {
  const paths: string[] = [];
  const url = await fixture(t, (req, res) => {
    paths.push(req.url!);
    if (req.url === '/redirection/v1/models') res.writeHead(302, { location: '/ailleurs' }).end();
    else if (req.url === '/protege/v1/models') res.writeHead(401).end('jeton-secret');
    else if (req.url === '/occupe/v1/models') res.writeHead(503).end('jeton-secret');
    else if (req.url === '/invalide/v1/models') res.end('jeton-secret');
    else if (req.url === '/declare/v1/models')
      res.writeHead(200, { 'Content-Length': 1024 * 1024 }).write(' ');
    else if (req.url === '/gros/v1/models') {
      res.write(' '.repeat(64 * 1024));
      res.end(models);
    } else res.end('{"data":[{"id":"gpt-live-1","owned_by":"autre"}]}');
  });
  const cases = [
    ['redirection', /Redirection/u],
    ['protege', /401.*jeton Localive/u],
    ['occupe', /indisponible.*503/u],
    ['invalide', /ne se présente pas comme Localive/u],
    ['autre', /ne se présente pas comme Localive/u],
    ['declare', /volumineuse/u],
    ['gros', /volumineuse/u],
  ] as const;
  for (const [prefix, message] of cases)
    await assert.rejects(inspectLocalive(url + '/' + prefix, 'jeton-secret', t.signal), (error) => {
      assert.ok(error instanceof LocaliveError);
      assert.match(error.message, message);
      assert.doesNotMatch(error.message, /jeton-secret/u);
      return true;
    });
  assert.deepEqual(
    paths,
    cases.map(([prefix]) => '/' + prefix + '/v1/models'),
  );
});

test('Une annulation pendant la lecture des voix invalide toute la détection', async (t) => {
  const abort = new AbortController();
  const url = await fixture(t, (req, res) => {
    if (req.url === '/v1/models') res.end(models);
    else abort.abort();
  });
  await assert.rejects(inspectLocalive(url, undefined, abort.signal), /annulée/u);
});
