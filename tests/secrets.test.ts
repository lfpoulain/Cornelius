import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { createApp } from '../server/app.js';
import { validateAddonDefinition } from '../server/addons/registry.js';
import type { AppConfig } from '../server/config.js';
import { secretValueError, sourceSecretKey } from '../server/secrets.js';
import { DEFAULT_LOCALIVE_BASE_URL } from '../shared/localive.js';

const origin = 'http://localhost';
const password = 'mot-de-passe-cles';
const openaiKey = 'sk-test-admin-0123456789abcd';

async function fixture(t: TestContext, overrides: Partial<AppConfig> = {}) {
  const imageRoot = mkdtempSync(join(tmpdir(), 'cornelius-secrets-images-'));
  const services = await createApp(
    {
      databasePath: ':memory:',
      perceptionToken: 'p'.repeat(40),
      imageGenerationToken: 'i'.repeat(40),
      adminPassword: password,
      origins: [origin],
      secureCookies: false,
      ...overrides,
    } satisfies AppConfig,
    { timers: false, imageGenerationRoot: imageRoot },
  );
  await services.app.ready();
  t.after(async () => {
    await services.app.close();
    rmSync(imageRoot, { recursive: true, force: true });
  });
  const login = await services.app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { origin },
    payload: { password },
  });
  const entry = login.cookies.find((cookie) => cookie.name === 'cornelius_admin')!;
  const headers = { origin, cookie: `${entry.name}=${entry.value}` };
  return { ...services, headers };
}

test('valeurs de clé acceptées', () => {
  assert.equal(secretValueError(openaiKey), null);
  assert.ok(secretValueError('court'));
  assert.ok(secretValueError('avec un espace dedans'));
  assert.ok(secretValueError('x'.repeat(600)));
  assert.ok(secretValueError(42));
});

test('le fournisseur compatible se configure sans jamais renvoyer sa clé', async (t) => {
  const f = await fixture(t);
  const key = 'custom-provider-secret-0123456789';
  const savedKey = await f.app.inject({
    method: 'PUT',
    url: '/api/admin/secrets/CUSTOM_OPENAI_API_KEY',
    headers: f.headers,
    payload: { value: key },
  });
  assert.equal(savedKey.statusCode, 200, savedKey.body);
  assert.equal(savedKey.body.includes(key), false);

  const settings = {
    name: 'Serveur maison',
    baseUrl: 'http://127.0.0.1:11434/v1',
    memoryModel: 'memory-model',
    memoryProvider: 'custom',
    memoryFallback: 'openai',
  };
  const saved = await f.app.inject({
    method: 'PATCH',
    url: '/api/admin/custom-provider',
    headers: f.headers,
    payload: settings,
  });
  assert.equal(saved.statusCode, 200, saved.body);
  assert.equal(saved.json().name, 'Serveur maison');
  assert.equal(saved.json().keyConfigured, true);
  assert.deepEqual(saved.json().ready, { memory: true });
  assert.equal(saved.body.includes(key), false);

  for (const memoryFallback of ['openai', 'mistral', 'none']) {
    const update = await f.app.inject({
      method: 'PATCH',
      url: '/api/admin/custom-provider',
      headers: f.headers,
      payload: { ...settings, memoryFallback },
    });
    assert.equal(update.statusCode, 200, update.body);
    assert.equal(update.json().memoryFallback, memoryFallback);
  }
  const invalid = await f.app.inject({
    method: 'PATCH',
    url: '/api/admin/custom-provider',
    headers: f.headers,
    payload: { ...settings, memoryFallback: 'custom' },
  });
  assert.equal(invalid.statusCode, 400);
  const voice = await f.app.inject({
    method: 'PATCH',
    url: '/api/admin/voice-provider',
    headers: f.headers,
    payload: { provider: 'custom' },
  });
  assert.equal(voice.statusCode, 400);
  for (const method of ['PATCH', 'POST'] as const) {
    const unauthorized = await f.app.inject({
      method,
      url: method === 'PATCH' ? '/api/admin/custom-provider' : '/api/admin/custom-provider/models',
      headers: { origin },
      payload: settings,
    });
    assert.equal(unauthorized.statusCode, 401);
  }
  const unauthenticated = await f.app.inject({ url: '/api/admin/custom-provider' });
  assert.equal(unauthenticated.statusCode, 401);
});

test('la clé OpenAI se saisit dans l’administration et compte sans redémarrage', async (t) => {
  const f = await fixture(t);
  const list = await f.app.inject({ url: '/api/admin/secrets', headers: f.headers });
  assert.equal(list.statusCode, 200);
  const before = list.json().secrets;
  assert.equal(before[0].env, 'OPENAI_API_KEY');
  assert.equal(before[0].group, 'providers');
  assert.equal(before[0].configured, false);
  assert.equal(f.controller.snapshot().state.setup?.openaiKey, false);

  const saved = await f.app.inject({
    method: 'PUT',
    url: '/api/admin/secrets/OPENAI_API_KEY',
    headers: f.headers,
    payload: { value: `  ${openaiKey}  ` },
  });
  assert.equal(saved.statusCode, 200, saved.body);
  const openai = saved.json().secrets[0];
  assert.equal(
    saved.json().secrets.find((secret: { env: string }) => secret.env === 'LOCALIVE_API_KEY')
      ?.configured,
    false,
  );
  assert.deepEqual(
    { configured: openai.configured, source: openai.source, hint: openai.hint },
    { configured: true, source: 'admin', hint: 'abcd' },
  );
  // Jamais la valeur elle-même, ni dans la liste ni dans l’état diffusé.
  assert.ok(!saved.body.includes(openaiKey));
  assert.equal(f.controller.snapshot().state.setup?.openaiKey, true);
  const devices = await f.app.inject({ url: '/api/admin/devices', headers: f.headers });
  assert.equal(devices.json().apiConfigured, true);
  const logs = await f.app.inject({ url: '/api/admin/logs', headers: f.headers });
  assert.ok(!logs.body.includes(openaiKey));

  const removed = await f.app.inject({
    method: 'DELETE',
    url: '/api/admin/secrets/OPENAI_API_KEY',
    headers: f.headers,
  });
  assert.equal(removed.json().secrets[0].configured, false);
  assert.equal(f.controller.snapshot().state.setup?.openaiKey, false);
});

test('une clé de .env reste la valeur de secours, une clé saisie passe avant', async (t) => {
  const f = await fixture(t, { openaiKey: 'sk-from-env-file-wxyz' });
  const list = (await f.app.inject({ url: '/api/admin/secrets', headers: f.headers })).json();
  assert.equal(list.secrets[0].source, 'env');
  assert.equal(list.secrets[0].hint, 'wxyz');
  await f.app.inject({
    method: 'PUT',
    url: '/api/admin/secrets/OPENAI_API_KEY',
    headers: f.headers,
    payload: { value: openaiKey },
  });
  const removed = await f.app.inject({
    method: 'DELETE',
    url: '/api/admin/secrets/OPENAI_API_KEY',
    headers: f.headers,
  });
  assert.equal(removed.json().secrets[0].source, 'env');
});

test('le jeton Localive est réservé à l’administration et reste isolé de la clé OpenAI', async (t) => {
  const localiveKey = 'jeton-localive-env-1234';
  const replacement = 'jeton-localive-admin-5678';
  const { app, headers, controller, logs } = await fixture(t, { localiveKey });
  const url = '/api/admin/secrets/LOCALIVE_API_KEY';
  const payload = { value: replacement, boundUrl: DEFAULT_LOCALIVE_BASE_URL };
  const unauthorized = await app.inject({ method: 'PUT', url, headers: { origin }, payload });
  assert.equal(unauthorized.statusCode, 401);
  const list = await app.inject({ url: '/api/admin/secrets', headers });
  const saved = await app.inject({ method: 'PUT', url, headers, payload });
  const removed = await app.inject({
    method: 'DELETE',
    url,
    headers,
    payload: { boundUrl: DEFAULT_LOCALIVE_BASE_URL },
  });
  for (const [response, source, hint] of [
    [list, 'env', '1234'],
    [saved, 'admin', '5678'],
    [removed, 'env', '1234'],
  ] as const) {
    assert.equal(response.statusCode, 200);
    const secrets = response.json().secrets;
    const token = secrets.find((item: { env: string }) => item.env === 'LOCALIVE_API_KEY');
    assert.equal(token?.source, source);
    assert.equal(token.hint, hint);
    assert.equal(
      secrets.find((item: { env: string }) => item.env === 'OPENAI_API_KEY').configured,
      false,
    );
    assert.ok(!response.body.includes(localiveKey) && !response.body.includes(replacement));
  }
  assert.equal(controller.snapshot().state.setup?.openaiKey, false);
  assert.equal(controller.snapshot().state.setup?.voiceKey, false);
  logs.write('info', 'local', 'Masquage', { message: localiveKey + ' ' + replacement });
  const log = await app.inject({ url: '/api/admin/logs', headers });
  assert.equal(log.statusCode, 200);
  assert.ok(!log.body.includes(localiveKey) && !log.body.includes(replacement));
});

test('la voix, sa clé, son suivi et la mémoire restent cohérents après un changement', async (t) => {
  const { app, headers, controller } = await fixture(t, { openaiKey });
  const read = async (path: string) =>
    (await app.inject({ url: '/api/admin/' + path, headers })).json();
  const patch = (path: string, payload: object) =>
    app.inject({ method: 'PATCH', url: '/api/admin/' + path, headers, payload });
  const memory = await read('custom-provider');
  assert.equal(memory.memoryProvider, 'openai');
  const keyUrl = '/api/admin/secrets/XAI_API_KEY';
  const setKey = await app.inject({
    method: 'PUT',
    url: keyUrl,
    headers,
    payload: { value: 'cle-grok-factice' },
  });
  assert.equal(setKey.statusCode, 200);
  assert.equal((await patch('voice-provider', { provider: 'xai' })).statusCode, 200);
  assert.equal((await patch('xai-voice', { voice: 'rex' })).statusCode, 200);
  assert.equal(controller.snapshot().state.setup?.voiceKey, true);
  await app.inject({ method: 'DELETE', url: keyUrl, headers });
  // La clé OpenAI est présente, mais ne sert jamais de secours à une voix xAI.
  assert.equal(controller.snapshot().state.setup?.voiceKey, false);
  assert.equal(controller.snapshot().state.voiceProvider, 'xai');
  assert.equal((await read('voice-usage')).provider, 'xai');
  assert.deepEqual(await read('custom-provider'), memory);
  assert.equal((await patch('voice-provider', { provider: 'openai' })).statusCode, 200);
  assert.equal(controller.snapshot().state.setup?.voiceKey, true);
  assert.equal((await read('voice-usage')).provider, 'openai');
  assert.equal((await read('xai-voice')).voice, 'rex');
  assert.deepEqual(await read('custom-provider'), memory);
});

test('jetons des modules : saisis dans l’administration, lus par le module', async (t) => {
  const f = await fixture(t);
  const definitions = async () =>
    (await f.app.inject({ url: '/api/admin/addons', headers: f.headers })).json();
  const weatherSecret = (body: { definitions: unknown[] }) => {
    const list = body.definitions as {
      secrets: { env: string; configured: boolean; source: string | null; hint: string | null }[];
    }[];
    return list
      .flatMap((definition) => definition.secrets)
      .find((secret) => secret.env === 'CORNELIUS_METEO_CONCEPT_TOKEN');
  };
  const before = weatherSecret(await definitions());
  if (!before) return t.skip('module Météo absent');
  assert.equal(before.configured, false);
  const saved = await f.app.inject({
    method: 'PUT',
    url: '/api/admin/secrets/CORNELIUS_METEO_CONCEPT_TOKEN',
    headers: f.headers,
    payload: { value: 'meteo-token-0123456789' },
  });
  assert.equal(saved.statusCode, 200, saved.body);
  const updated = await definitions();
  assert.equal(weatherSecret(updated)?.configured, true);
  assert.equal(weatherSecret(updated)?.source, 'admin');
  assert.equal(weatherSecret(updated)?.hint, '6789');
  assert.equal(JSON.stringify(updated).includes('meteo-token-0123456789'), false);
});

test('aucune saisie de clé pour un module absent, même avec une ancienne adresse', async (t) => {
  const { app, headers } = await fixture(t);
  const env = 'CORNELIUS_PHOTO_DEMO_KEY';
  const listing = await app.inject({ url: '/api/admin/secrets', headers });
  assert.equal(
    listing.json().secrets.some((item: { env: string }) => item.env === env),
    false,
  );
  const attempt = await app.inject({
    method: 'PUT',
    url: '/api/admin/secrets/' + env,
    headers,
    payload: { value: 'test-only-module-key' },
  });
  assert.equal(attempt.statusCode, 404);
});

test('les groupes et icônes des jetons viennent des déclarations des modules', async (t) => {
  const f = await fixture(t);
  const { definitions } = (
    await f.app.inject({ url: '/api/admin/addons', headers: f.headers })
  ).json();
  const { secrets } = (
    await f.app.inject({ url: '/api/admin/secrets', headers: f.headers })
  ).json();
  for (const definition of definitions) {
    for (const declared of definition.secrets ?? []) {
      const secret = secrets.find((entry: { env: string }) => entry.env === declared.env);
      assert.ok(secret, declared.env);
      assert.equal(secret.group, 'modules');
      assert.equal(secret.icon, definition.display?.icon);
    }
  }
});

test('clés : réservées à l’administration, noms inconnus et valeurs invalides refusés', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.app.inject({ url: '/api/admin/secrets' })).statusCode, 401);
  const unknown = await f.app.inject({
    method: 'PUT',
    url: '/api/admin/secrets/PATH',
    headers: f.headers,
    payload: { value: 'quelque-chose-de-long' },
  });
  assert.equal(unknown.statusCode, 404);
  const invalid = await f.app.inject({
    method: 'PUT',
    url: '/api/admin/secrets/OPENAI_API_KEY',
    headers: f.headers,
    payload: { value: 'sk' },
  });
  assert.equal(invalid.statusCode, 400);
});

test('jeton par source (perSource) : priorité, repli module, isolation, masquage et suppression', async (t) => {
  const modulesDir = mkdtempSync(join(tmpdir(), 'cornelius-persource-mod-'));
  const modDir = join(modulesDir, 'photo_demo');
  mkdirSync(modDir, { recursive: true });
  writeFileSync(
    join(modDir, 'index.ts'),
    `export default {
      apiVersion: 1,
      id: 'photo_demo',
      version: '1.0.0',
      sourceLabel: 'Photothèque',
      configVersion: 1,
      dataVersion: 1,
      freshMs: 60000,
      configSchema: {
        type: 'object',
        additionalProperties: false,
        properties: { album: { type: 'string', maxLength: 40 } },
      },
      configDefaults: { album: 'tous' },
      dataSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['tail'],
        properties: { tail: { type: 'string' } },
      },
      secrets: [
        {
          name: 'apiKey',
          env: 'CORNELIUS_PHOTO_DEMO_KEY',
          label: 'une clé API Photo',
          perSource: true,
        },
      ],
      tools: [
        {
          name: 'read',
          description: 'Lire la photothèque.',
          parameters: { type: 'object', additionalProperties: false, properties: {} },
        },
      ],
      async collect(context) {
        const key = context.secret('apiKey');
        if (!key) throw new Error('Clé absente');
        return { data: { tail: key.slice(-6) } };
      },
      present(snapshot) {
        return {
          title: 'Photos',
          primaryValue: String(snapshot.data?.tail ?? ''),
          subtitle: null,
          description: null,
          items: [],
          summary: 'OK',
        };
      },
    };\n`,
  );

  const databasePath = join(modulesDir, 'cornelius.sqlite');
  const f = await fixture(t, { modulesDir, databasePath });
  // Après la fermeture du serveur (crochet enregistré avant) : sous Windows, une base SQLite
  // encore ouverte ne se supprime pas.
  t.after(() => rmSync(modulesDir, { recursive: true, force: true }));
  const keyAlice = 'immich-secret-alice-1111';
  const keyBob = 'immich-secret-bob-2222';
  const keyModule = 'immich-secret-module-9999';

  // 1. Jeton requis : refusé sans jeton de source ni repli module ; valeur invalide refusée.
  const missing = await f.app.inject({
    method: 'POST',
    url: '/api/admin/addons/instances',
    headers: f.headers,
    payload: {
      addonId: 'photo_demo',
      profileId: null,
      ref: 'alice',
      label: 'Alice',
      config: { album: 'vacances' },
    },
  });
  assert.equal(missing.statusCode, 400);

  const tooShort = await f.app.inject({
    method: 'POST',
    url: '/api/admin/addons/instances',
    headers: f.headers,
    payload: {
      addonId: 'photo_demo',
      profileId: null,
      ref: 'alice',
      label: 'Alice',
      config: { album: 'vacances' },
      secrets: { apiKey: 'court' },
    },
  });
  assert.equal(tooShort.statusCode, 400);

  // 2. Deux sources avec deux clés différentes : isolation + aucune fuite dans la réponse ni config.
  const createdAlice = await f.app.inject({
    method: 'POST',
    url: '/api/admin/addons/instances',
    headers: f.headers,
    payload: {
      addonId: 'photo_demo',
      profileId: null,
      ref: 'alice',
      label: 'Alice',
      config: { album: 'vacances' },
      secrets: { apiKey: keyAlice },
    },
  });
  assert.equal(createdAlice.statusCode, 201);
  assert.ok(!createdAlice.body.includes(keyAlice));
  const alice = createdAlice.json();
  assert.deepEqual(alice.secrets, { apiKey: { configured: true, hint: '1111' } });
  assert.deepEqual(alice.config, { album: 'vacances' });

  const createdBob = await f.app.inject({
    method: 'POST',
    url: '/api/admin/addons/instances',
    headers: f.headers,
    payload: {
      addonId: 'photo_demo',
      profileId: null,
      ref: 'bob',
      label: 'Bob',
      config: { album: 'famille' },
      secrets: { apiKey: keyBob },
    },
  });
  assert.equal(createdBob.statusCode, 201);
  assert.ok(!createdBob.body.includes(keyBob));
  const bob = createdBob.json();
  assert.deepEqual(bob.secrets, { apiKey: { configured: true, hint: '2222' } });

  const testAlice = (
    await f.app.inject({
      method: 'POST',
      url: `/api/admin/addons/instances/${alice.id}/test`,
      headers: f.headers,
    })
  ).json();
  const testBob = (
    await f.app.inject({
      method: 'POST',
      url: `/api/admin/addons/instances/${bob.id}/test`,
      headers: f.headers,
    })
  ).json();
  assert.equal(testAlice.snapshot.data.tail, 'e-1111');
  assert.equal(testBob.snapshot.data.tail, 'b-2222');

  // 3. Repli module : sans repli, effacer le jeton requis de la source est refusé.
  const clearWithoutFallback = await f.app.inject({
    method: 'PATCH',
    url: `/api/admin/addons/instances/${alice.id}`,
    headers: f.headers,
    payload: { secrets: { apiKey: null } },
  });
  assert.equal(clearWithoutFallback.statusCode, 400);

  // Ajout du jeton au niveau du module : Alice garde la priorité sur sa clé ; une nouvelle source
  // sans clé propre utilise le repli module.
  const saveModule = await f.app.inject({
    method: 'PUT',
    url: '/api/admin/secrets/CORNELIUS_PHOTO_DEMO_KEY',
    headers: f.headers,
    payload: { value: keyModule },
  });
  assert.equal(saveModule.statusCode, 200);

  const testAlicePriority = (
    await f.app.inject({
      method: 'POST',
      url: `/api/admin/addons/instances/${alice.id}/test`,
      headers: f.headers,
    })
  ).json();
  assert.equal(testAlicePriority.snapshot.data.tail, 'e-1111');

  const createdShared = await f.app.inject({
    method: 'POST',
    url: '/api/admin/addons/instances',
    headers: f.headers,
    payload: {
      addonId: 'photo_demo',
      profileId: null,
      ref: 'foyer',
      label: 'Foyer',
      config: { album: 'commun' },
    },
  });
  assert.equal(createdShared.statusCode, 201);
  const shared = createdShared.json();
  assert.deepEqual(shared.secrets, { apiKey: { configured: false, hint: null } });
  const testShared = (
    await f.app.inject({
      method: 'POST',
      url: `/api/admin/addons/instances/${shared.id}/test`,
      headers: f.headers,
    })
  ).json();
  assert.equal(testShared.snapshot.data.tail, 'e-9999');

  // Avec repli module, effacer le jeton d'Alice réussit et bascule sur le jeton module.
  const clearWithFallback = await f.app.inject({
    method: 'PATCH',
    url: `/api/admin/addons/instances/${alice.id}`,
    headers: f.headers,
    payload: { secrets: { apiKey: null } },
  });
  assert.equal(clearWithFallback.statusCode, 200);
  assert.deepEqual(clearWithFallback.json().secrets, {
    apiKey: { configured: false, hint: null },
  });
  const testAliceFallback = (
    await f.app.inject({
      method: 'POST',
      url: `/api/admin/addons/instances/${alice.id}/test`,
      headers: f.headers,
    })
  ).json();
  assert.equal(testAliceFallback.snapshot.data.tail, 'e-9999');

  // 4. Aucune fuite dans GET /api/admin/addons ni dans le journal.
  const catalog = await f.app.inject({ url: '/api/admin/addons', headers: f.headers });
  assert.ok(!catalog.body.includes(keyAlice));
  assert.ok(!catalog.body.includes(keyBob));
  assert.ok(!catalog.body.includes(keyModule));
  f.logs.write('info', 'addon', 'fuite test', { message: `fuite test ${keyBob}` });
  const logsResponse = await f.app.inject({ url: '/api/admin/logs', headers: f.headers });
  assert.ok(!logsResponse.body.includes(keyAlice));
  assert.ok(!logsResponse.body.includes(keyBob));

  // 5. Suppression avec la source : le jeton interne de Bob disparaît du SecretStore.
  const bobKey = sourceSecretKey(bob.id, 'apiKey');
  const readStored = (name: string) => {
    const db = new DatabaseSync(databasePath, { readOnly: true });
    try {
      return (
        db.prepare('SELECT value FROM secrets WHERE name = ?').get(name) as
          { value: string } | undefined
      )?.value;
    } finally {
      db.close();
    }
  };
  assert.equal(readStored(bobKey), keyBob);
  const delBob = await f.app.inject({
    method: 'DELETE',
    url: `/api/admin/addons/instances/${bob.id}`,
    headers: f.headers,
  });
  assert.equal(delBob.statusCode, 200);
  assert.equal(readStored(bobKey), undefined);

  // 6. Validation contrat : perSource doit être un booléen.
  const invalidDef = validateAddonDefinition({
    apiVersion: 1,
    id: 'bad_persource',
    version: '1.0.0',
    sourceLabel: 'Test',
    configVersion: 1,
    dataVersion: 1,
    freshMs: 60000,
    configSchema: { type: 'object' },
    configDefaults: {},
    dataSchema: { type: 'object' },
    secrets: [
      {
        name: 'apiKey',
        env: 'CORNELIUS_BAD_KEY',
        label: 'une clé',
        perSource: 'yes' as unknown as boolean,
      },
    ],
    tools: [{ name: 'read', description: 'Lire', parameters: { type: 'object' } }],
    collect: async () => ({ data: {} }),
    present: () => ({
      title: 'T',
      primaryValue: null,
      subtitle: null,
      description: null,
      items: [],
      summary: 'ok',
    }),
  });
  assert.ok(invalidDef);
});
