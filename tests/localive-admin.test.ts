import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createApp } from '../server/app.js';
import type { AppConfig } from '../server/config.js';
import type { liveConfiguration } from '../server/live/configuration.js';
import { DEFAULT_CUSTOM_PROVIDER } from '../shared/custom-provider.js';
import { DEFAULT_LOCALIVE_BASE_URL } from '../shared/localive.js';

const origin = 'http://localhost';
const password = 'mot-de-passe-test-1234';
const route = '/api/admin/localive';
const info = {
  ready: true,
  brain: 'realtime1',
  voices: { female: 'Ninon', male: 'Lucien', default: 'female' },
};
const models = JSON.stringify({ data: [{ id: 'gpt-live-1', owned_by: 'localive' }] });
const initial = { baseUrl: DEFAULT_LOCALIVE_BASE_URL, voice: 'female', info: null };

async function fixture(t: TestContext, config: Partial<AppConfig> = {}) {
  const requests: [string | undefined, string | undefined][] = [];
  const server = createServer((req, res) => {
    requests.push([req.url, req.headers.authorization]);
    if (req.url === '/attente/v1/models') return;
    if (req.url === '/refus/v1/models') return res.writeHead(401).end('jeton-confidentiel');
    res.setHeader('content-type', 'application/json');
    if (req.url?.endsWith('/models')) return res.end(models);
    if (req.url?.endsWith('/health'))
      return res.end(JSON.stringify({ ...info, ready: req.url !== '/demarrage/health' }));
    res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const services = await createApp(
    {
      databasePath: ':memory:',
      openaiKey: 'cle-openai-fictive',
      adminPassword: password,
      origins: [origin],
      secureCookies: false,
      ...config,
    },
    { timers: false },
  );
  const { app, live } = services;
  await app.ready();
  t.after(async () => {
    await setImmediate();
    await app.close();
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { origin },
    payload: { password },
  });
  const headers = {
    origin,
    cookie:
      'cornelius_admin=' + login.cookies.find((cookie) => cookie.name === 'cornelius_admin')!.value,
  };
  const read = async (url = route) => {
    const response = await app.inject({ url, headers });
    assert.equal(response.statusCode, 200, response.body);
    return response.json();
  };
  const write = (method: 'POST' | 'PUT' | 'PATCH', payload: object, url = route) =>
    app.inject({ method, url, headers, payload });
  const configuration = (satellite = false) =>
    (
      live as unknown as {
        configuration(
          id: null,
          voiceOnly: boolean,
        ): ReturnType<typeof liveConfiguration> & { localive?: unknown };
      }
    ).configuration(null, satellite);
  return { ...services, requests, server, baseUrl, read, write, configuration };
}

test('le débogage complet ne peut être activé et consulté que par un administrateur', async (t) => {
  const f = await fixture(t);
  const url = '/api/admin/logs/debug';
  const logs = '/api/admin/logs';
  assert.equal(
    (await f.app.inject({ method: 'PATCH', url, headers: { origin }, payload: { enabled: true } }))
      .statusCode,
    401,
  );
  assert.equal((await f.read(logs)).debugUntil, null);
  assert.equal((await f.write('PATCH', { enabled: 'true' }, url)).statusCode, 400);
  const response = await f.write('PATCH', { enabled: true }, url);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.ok(response.json().debugUntil > Date.now());
  f.logs.debug.record(f.logs.debug.current(), 'Demande', { message: 'contenu privé' });
  assert.equal((await f.app.inject({ url: logs })).statusCode, 401);
  assert.match(JSON.stringify(await f.read(logs)), /contenu privé/);
  assert.doesNotMatch((await f.app.inject({ url: '/api/state' })).body, /contenu privé/);
  assert.doesNotMatch((await f.write('PATCH', { enabled: false }, url)).body, /contenu privé/);
  assert.equal((await f.read(logs)).debugUntil, null);
});

test('Localive exige une session admin et valide la destination et la voix avant tout appel', async (t) => {
  const f = await fixture(t);
  const { baseUrl } = f;
  assert.deepEqual(await f.read(), initial);
  for (const method of ['GET', 'POST', 'PUT'] as const) {
    const response = await f.app.inject({
      method,
      url: route,
      headers: { origin },
      ...(method !== 'GET' && { payload: { baseUrl, voice: 'male' } }),
    });
    assert.equal(response.statusCode, 401, response.body);
  }
  for (const address of [42, 'https://api.openai.com/v1', baseUrl + '?token=secret'])
    assert.equal((await f.write('POST', { baseUrl: address })).statusCode, 400);
  for (const voice of [null, 'cedar', 'Ninon'])
    assert.equal((await f.write('PUT', { baseUrl, voice })).statusCode, 400);
  assert.equal(
    (await f.write('PATCH', { provider: 'localive' }, '/api/admin/voice-provider')).statusCode,
    400,
  );
  assert.deepEqual(f.requests, []);
  assert.deepEqual(await f.read(), initial);
  assert.equal(f.live.provider(), 'openai');
});

test('Un essai, un moteur en démarrage ou un accès refusé ne changent pas les réglages', async (t) => {
  const f = await fixture(t);
  const { baseUrl } = f;
  const preview = await f.write('POST', { baseUrl });
  assert.equal(preview.statusCode, 200, preview.body);
  assert.deepEqual(preview.json(), info);
  assert.deepEqual(f.requests, [
    ['/v1/models', undefined],
    ['/health', undefined],
  ]);
  const booting = { baseUrl: baseUrl + '/demarrage', voice: 'male' };
  assert.deepEqual((await f.write('POST', booting)).json(), { ...info, ready: false });
  assert.equal((await f.write('PUT', booting)).statusCode, 409);
  const denied = await f.write('PUT', { baseUrl: baseUrl + '/refus', voice: 'male' });
  assert.equal(denied.statusCode, 502);
  assert.match(denied.json().error, /401.*jeton/u);
  assert.doesNotMatch(denied.body, /jeton-confidentiel/u);
  assert.deepEqual(await f.read(), initial);
  assert.equal(f.live.provider(), 'openai');
  assert.equal(f.controller.snapshot().state.voiceProvider, 'openai');
  assert.ok(f.requests.every(([, authorization]) => authorization === undefined));
});

test('Localive peut être utilisé sans clé OpenAI ni jeton et sans synthèse d’annonce de secours', async (t) => {
  const f = await fixture(t, { openaiKey: undefined });
  assert.deepEqual(await f.read(), initial);
  assert.deepEqual(f.requests, []);
  const use = await f.write('PUT', { baseUrl: f.baseUrl, voice: 'male' });
  assert.equal(use.statusCode, 200, use.body);
  assert.deepEqual(use.json(), { baseUrl: f.baseUrl + '/v1', voice: 'male', info });
  assert.deepEqual(await f.read(), use.json());
  assert.equal(f.controller.snapshot().state.voiceProvider, 'localive');
  assert.equal(f.controller.snapshot().state.setup?.openaiKey, false);
  assert.equal(f.controller.snapshot().state.setup?.voiceKey, true);
  assert.equal(f.live.unavailableReason(), null);
  assert.equal(f.live.provider(), 'localive');
  assert.equal(f.live.meteredByDuration(), false);
  const announcement = await f.read('/api/admin/announce');
  assert.equal(announcement.supported, false);
  assert.match(announcement.reason, /Localive/u);
  assert.deepEqual(f.requests, [
    ['/v1/models', undefined],
    ['/health', undefined],
  ]);
});

test('Le passage à Localive et le retour à OpenAI préservent la voix, le serveur Live et la mémoire', async (t) => {
  const f = await fixture(t, { localiveKey: 'jeton-localive' });
  const endpointUrl = '/api/admin/live-endpoint';
  const memoryUrl = '/api/admin/custom-provider';
  const endpoint = await f.write(
    'PATCH',
    { baseUrl: f.baseUrl + '/historique/v1', key: 'cle-serveur' },
    endpointUrl,
  );
  assert.equal(endpoint.statusCode, 200);
  const memory = await f.write(
    'PATCH',
    {
      ...DEFAULT_CUSTOM_PROVIDER,
      baseUrl: f.baseUrl + '/memoire/v1',
      memoryModel: 'modele-memoire',
      memoryProvider: 'custom',
      memoryFallback: 'none',
    },
    memoryUrl,
  );
  assert.equal(memory.statusCode, 200);
  f.controller.setWaitForReply(true);
  f.controller.setSpeechVoice('marin');
  f.controller.setDelegationModel('modele-historique');
  const before = f.configuration();
  assert.equal(before.audio?.output?.voice, 'marin');
  assert.equal(
    before.delegation?.type === 'responses' && before.delegation.responses.model,
    'modele-historique',
  );
  assert.deepEqual(f.requests, []);
  const save = await f.write('PUT', { baseUrl: f.baseUrl, voice: 'male', token: 'jeton-localive' });
  assert.equal(save.statusCode, 200, save.body);
  assert.deepEqual(f.requests, [
    ['/v1/models', 'Bearer jeton-localive'],
    ['/health', undefined],
  ]);
  assert.doesNotMatch(save.body, /jeton-localive|cle-openai-fictive/u);
  for (const satellite of [false, true]) {
    const config = f.configuration(satellite);
    assert.equal(config.model, 'gpt-live-1');
    assert.equal(config.audio?.output?.voice, 'male');
    assert.deepEqual(config.localive, { wait_for_reply: true, wait_for_reply_scope: 'solo' });
    assert.notEqual(
      config.delegation?.type === 'responses' && config.delegation.responses.model,
      'modele-historique',
    );
  }
  f.controller.setWaitForReply(false);
  assert.deepEqual(f.configuration().localive, {
    wait_for_reply: false,
    wait_for_reply_scope: 'solo',
  });
  assert.equal(f.controller.getSpeechVoice(), 'marin');
  assert.equal((await f.read('/api/admin/announce')).supported, false);
  assert.deepEqual(await f.read(endpointUrl), endpoint.json());
  assert.deepEqual(await f.read(memoryUrl), memory.json());
  const restored = await f.write('PATCH', { provider: 'openai' }, '/api/admin/voice-provider');
  assert.equal(restored.statusCode, 200, restored.body);
  assert.equal(f.live.provider(), 'openai');
  const after = f.configuration();
  assert.equal(after.audio?.output?.voice, 'marin');
  assert.equal(
    after.delegation?.type === 'responses' && after.delegation.responses.model,
    'modele-historique',
  );
  assert.equal((await f.read('/api/admin/announce')).supported, true);
  assert.deepEqual(await f.read(endpointUrl), endpoint.json());
  assert.deepEqual(await f.read(memoryUrl), memory.json());
  assert.deepEqual(await f.read(), { ...save.json(), info: null });
  assert.equal(f.requests.length, 2);
});

async function pendingActivation(f: Awaited<ReturnType<typeof fixture>>) {
  const payload = { baseUrl: f.baseUrl + '/attente', voice: 'male' };
  const receiving = once(f.server, 'request');
  const loading = Promise.resolve(f.write('PUT', payload));
  const event = await Promise.race([receiving, loading]);
  assert.ok(Array.isArray(event), 'La requête doit atteindre le serveur simulé.');
  return {
    payload,
    finish() {
      event[1].end(models);
      return loading;
    },
  };
}

test('Le blocage IA annule une activation Localive en cours et empêche de nouvelles requêtes', async (t) => {
  const f = await fixture(t);
  const { payload, finish } = await pendingActivation(f);
  assert.equal((await f.write('POST', { blocked: true }, '/api/admin/openai')).statusCode, 200);
  assert.equal((await finish()).statusCode, 409);
  for (const method of ['PUT', 'POST'] as const)
    assert.equal((await f.write(method, payload)).statusCode, 409);
  assert.deepEqual(f.requests, [['/attente/v1/models', undefined]]);
  assert.deepEqual(await f.read(), initial);
  assert.equal(f.live.provider(), 'openai');
});

test('Une conversation ouverte pendant la vérification garde son fournisseur vocal', async (t) => {
  const f = await fixture(t);
  const { payload, finish } = await pendingActivation(f);
  f.controller.setSessionMode(4);
  f.controller.setBrowserAudioReady(true);
  f.controller.heartbeat();
  f.controller.command({ type: 'start' });
  assert.equal(f.controller.sessionState().phase, 'connecting');
  assert.equal((await finish()).statusCode, 409);
  assert.equal((await f.write('PUT', payload)).statusCode, 409);
  assert.deepEqual(f.requests, [
    ['/attente/v1/models', undefined],
    ['/attente/health', undefined],
  ]);
  assert.equal(f.live.provider(), 'openai');
  assert.deepEqual(await f.read(), initial);
  f.controller.close('Fin de test.');
});

test('Changer le jeton Localive invalide la vérification précédente sans l’envoyer automatiquement', async (t) => {
  const f = await fixture(t, { localiveKey: 'jeton-initial' });
  const { finish } = await pendingActivation(f);
  const saved = await f.write(
    'PUT',
    { value: 'nouveau-jeton', boundUrl: DEFAULT_LOCALIVE_BASE_URL },
    '/api/admin/secrets/LOCALIVE_API_KEY',
  );
  assert.equal(saved.statusCode, 200, saved.body);
  assert.equal((await finish()).statusCode, 409);
  assert.deepEqual(await f.read(), initial);
  assert.deepEqual(f.requests, [['/attente/v1/models', undefined]]);
  assert.equal((await f.write('POST', { baseUrl: f.baseUrl })).statusCode, 200);
  assert.deepEqual(f.requests.slice(1), [
    ['/v1/models', undefined],
    ['/health', undefined],
  ]);
});

test('Localive ne mélange pas les jetons de deux adresses, y compris après un échec ou une annulation', async (t) => {
  const f = await fixture(t, { localiveKey: 'jeton-env-local' });
  const a = f.baseUrl + '/a';
  const b = f.baseUrl + '/b';
  const set = (baseUrl: string, token?: string | null) =>
    f.write('PUT', { baseUrl, voice: 'female', token });
  const check = (baseUrl: string, token?: string) => f.write('POST', { baseUrl, token });
  const secret = '/api/admin/secrets/LOCALIVE_API_KEY';
  assert.equal((await set(a, 'jeton-de-a')).statusCode, 200);
  const before = await f.read();
  assert.equal((await check(b)).statusCode, 200);
  assert.equal((await check(b, 'jeton-de-b')).statusCode, 200);
  assert.equal((await set(f.baseUrl + '/refus', 'jeton-de-b')).statusCode, 502);
  assert.equal((await set(f.baseUrl + '/demarrage', 'jeton-de-b')).statusCode, 409);
  assert.equal((await set(b, 'court')).statusCode, 400);
  assert.deepEqual(await f.read(), before);
  assert.equal((await check(a + '/v1/')).statusCode, 200);
  assert.equal((await set(b, 'jeton-de-b')).statusCode, 200);
  assert.equal(
    (await f.write('PUT', { value: 'jeton-perime', boundUrl: a + '/v1' }, secret)).statusCode,
    409,
  );
  assert.equal((await check(b)).statusCode, 200);
  assert.equal((await check(a)).statusCode, 200);
  assert.equal((await set(a)).statusCode, 200);
  assert.equal((await check(a)).statusCode, 200);
  assert.equal((await set(a, 'jeton-de-a')).statusCode, 200);
  assert.equal((await set(a, null)).statusCode, 200);
  assert.equal((await check(a)).statusCode, 200);
  assert.deepEqual(
    f.requests.filter(([url]) => url?.endsWith('/models')),
    [
      ['/a/v1/models', 'Bearer jeton-de-a'],
      ['/b/v1/models', undefined],
      ['/b/v1/models', 'Bearer jeton-de-b'],
      ['/refus/v1/models', 'Bearer jeton-de-b'],
      ['/demarrage/v1/models', 'Bearer jeton-de-b'],
      ['/a/v1/models', 'Bearer jeton-de-a'],
      ['/b/v1/models', 'Bearer jeton-de-b'],
      ['/b/v1/models', 'Bearer jeton-de-b'],
      ['/a/v1/models', undefined],
      ['/a/v1/models', undefined],
      ['/a/v1/models', undefined],
      ['/a/v1/models', 'Bearer jeton-de-a'],
      ['/a/v1/models', undefined],
      ['/a/v1/models', undefined],
    ],
  );
});
