import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../server/app.js';
import { normalizeEntity } from '../server/home-assistant.js';
import {
  HomeAssistantSelector,
  selectionCandidates,
  selectionProvider,
} from '../server/home-assistant-selection.js';
import { DEFAULT_CUSTOM_PROVIDER } from '../shared/custom-provider.js';
import type { HomeAssistantView } from '../shared/home-assistant.js';
import type { HomeAssistantSelectionResult } from '../shared/home-assistant-selection.js';
import { fakeHomeAssistant } from './helpers/home-assistant.js';

function sensor(id: string, name: string, deviceClass: string) {
  const entity = normalizeEntity({
    entity_id: 'sensor.' + id,
    state: 'état confidentiel',
    attributes: {
      friendly_name: name,
      device_class: deviceClass,
      unit_of_measurement: 'unité privée',
    },
  });
  assert.ok(entity);
  return entity;
}

const battery = sensor('zendure_02', 'Zendure du milieu', 'battery');
const salon = sensor('sejour', 'Salon', 'temperature');
const bathroom = sensor('sdb', 'Thermomètre du haut', 'temperature');
const heater = { ...sensor('eau_chaude', 'Cumulus', 'power'), aliases: ['Prise du cellier'] };
const catalog: HomeAssistantView = {
  url: 'http://maison-privee.test',
  hasToken: true,
  enabled: false,
  connected: false,
  error: null,
  entities: [battery, salon, bathroom, heater],
  selected: [salon.id],
  revision: 1,
  knownPeopleOnly: true,
  newEntities: [],
  climateControl: false,
};
const provider = selectionProvider(DEFAULT_CUSTOM_PROVIDER, 'clé-privée')!;
const proposal = {
  id: bathroom.id,
  name: 'Salle de bains',
  aliases: ['Température de la salle d’eau'],
  reason: 'Sonde de la salle de bains.',
};
function answer(suggestions: unknown[]) {
  return Response.json({
    id: 'response',
    object: 'response',
    status: 'completed',
    output: [
      {
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: JSON.stringify({ suggestions }), annotations: [] }],
      },
    ],
  });
}
const confirm = (query: string, result: HomeAssistantSelectionResult) => ({
  query,
  ai: true,
  revision: result.revision,
  previewId: result.previewId,
  provider: result.provider!,
});

test('tri local des questions orales par nom, identifiant, classe et alias', () => {
  const ids = (query: string) =>
    selectionCandidates(catalog.entities, query).map(({ entity }) => entity.id);
  assert.deepEqual(ids('Quelle est la température de la salle d’eau ?'), [bathroom.id]);
  assert.deepEqual(ids('Il reste combien de batterie dans le Zendure du milieu ?'), [battery.id]);
  assert.deepEqual(ids('état des ballons'), [heater.id]);
  assert.deepEqual(ids('Est-ce que le chauffe-eau chauffe ?'), [heater.id]);
  assert.deepEqual(ids('prise du cellier'), [heater.id]);
  assert.deepEqual(ids('températures du séjour'), [salon.id]);
  assert.deepEqual(ids('champignons'), []);
  assert.deepEqual(ids('quel est le niveau maintenant ?'), []);
});

test('1 300 appareils et plusieurs demandes, 60 résultats distincts sans évincer les petites catégories', () => {
  const entities = Array.from({ length: 1298 }, (_, i) =>
    sensor('piece_' + i, 'Sonde ' + i, 'temperature'),
  );
  entities.push(battery, heater);
  const matches = selectionCandidates(
    entities,
    'Toutes les sondes de température des pièces, la batterie des trois Zendure et l’état du cumulus',
  );
  const ids = matches.map(({ entity }) => entity.id);
  assert.equal(ids.length, 60);
  assert.equal(new Set(ids).size, 60);
  assert.ok(ids.includes(battery.id));
  assert.ok(ids.includes(heater.id));
});

test('aperçu local sans IA, puis données minimales et résultats limités aux candidats non cochés', async () => {
  const calls: Request[] = [];
  const selector = new HomeAssistantSelector(
    () => provider,
    async (input, init) => {
      calls.push(new Request(input, init));
      return answer([
        proposal,
        proposal,
        { ...proposal, id: battery.id },
        { ...proposal, id: salon.id },
        { ...proposal, id: 'sensor.inconnu' },
      ]);
    },
  );
  const query = 'Les sondes de température';
  const local = await selector.suggest(catalog, { query, revision: 1 });
  assert.equal(calls.length, 0);
  assert.equal(local.suggestions.length, 2);
  assert.equal(local.suggestions.find((x) => x.id === salon.id)?.selected, true);
  assert.ok(local.provider?.includes('OpenAI'));
  const result = await selector.suggest(catalog, confirm(query, local));
  assert.equal(calls.length, 1);
  const request = calls[0]!;
  assert.equal(request.url, 'https://api.openai.com/v1/responses');
  const body = await request.json();
  assert.equal(body.store, false);
  assert.equal(body.tools, undefined);
  assert.equal(body.text.format.strict, true);
  assert.deepEqual(JSON.parse(body.input), {
    query,
    candidates: [{ id: bathroom.id, name: bathroom.name, deviceClass: 'temperature' }],
  });
  assert.deepEqual(result.suggestions[0], { ...proposal, selected: false });
  assert.equal(result.suggestions.length, 2);
  assert.equal(result.suggestions[1]?.name, salon.name);
  assert.ok(!JSON.stringify(result).includes(provider.key));
  assert.deepEqual(catalog.selected, [salon.id]);
});

test('un aperçu modifié ne part jamais chez un autre fournisseur ou avec de nouveaux appareils', async () => {
  const settings = {
    ...DEFAULT_CUSTOM_PROVIDER,
    memoryProvider: 'custom' as const,
    baseUrl: 'https://local.test/v1',
    memoryModel: 'maison',
  };
  let active = selectionProvider(settings, 'secret');
  let calls = 0;
  const selector = new HomeAssistantSelector(
    () => active,
    async () => {
      calls++;
      return answer([]);
    },
  );
  const local = await selector.suggest(catalog, { query: 'ballon', revision: 1 });
  assert.deepEqual(local.suggestions[0]?.aliases, heater.aliases);
  const request = confirm('ballon', local);
  for (const changed of [
    { ...catalog, revision: 2 },
    { ...catalog, entities: [] },
  ]) {
    await assert.rejects(selector.suggest(changed, request), { status: 409 });
  }
  await assert.rejects(selector.suggest(catalog, { ...request, query: 'autre demande' }), {
    status: 409,
  });
  active = selectionProvider({ ...settings, baseUrl: 'https://local.test/autre' }, 'secret');
  await assert.rejects(selector.suggest(catalog, request), { status: 409 });
  active = null;
  await assert.rejects(selector.suggest(catalog, request), { status: 409 });
  const offline = await selector.suggest(catalog, { query: 'ballon', revision: 1 });
  assert.equal(offline.provider, null);
  assert.equal(offline.suggestions[0]?.id, heater.id);
  assert.equal(calls, 0);
});

test('les réponses non conformes ou refusées ne transmettent pas les détails du fournisseur', async () => {
  for (const output of [
    answer([{ ...proposal, aliases: ['nom\ninvalide'] }]),
    answer([{ ...proposal, name: 't'.repeat(121) }]),
    answer([{ ...proposal, state: 'privé' }]),
    Response.json({ status: 'incomplete', output: [] }),
    Response.json({ error: { message: provider.key } }, { status: 401 }),
  ]) {
    const selector = new HomeAssistantSelector(
      () => provider,
      async () => output,
    );
    const local = await selector.suggest(catalog, { query: 'sdb', revision: 1 });
    await assert.rejects(
      selector.suggest(catalog, confirm('sdb', local)),
      (error: Error) =>
        error.message.includes('recherche locale') && !error.message.includes(provider.key),
    );
  }
});

test('proposition Mistral ou serveur personnalisé sur le seul fournisseur annoncé', async () => {
  for (const kind of ['mistral', 'custom'] as const) {
    const selected = selectionProvider(
      {
        ...DEFAULT_CUSTOM_PROVIDER,
        memoryProvider: kind,
        baseUrl: 'https://local.test/v1',
        memoryModel: 'test',
      },
      'secret',
    );
    const calls: Request[] = [];
    const selector = new HomeAssistantSelector(
      () => selected,
      async (input, init) => {
        const request = new Request(input, init);
        calls.push(request);
        if (request.url.endsWith('/responses'))
          return Response.json({ error: {} }, { status: 404 });
        return Response.json({
          id: 'reply',
          object: 'chat.completion',
          model: 'test',
          created: 123,
          usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: { role: 'assistant', content: JSON.stringify({ suggestions: [proposal] }) },
            },
          ],
        });
      },
    );
    const local = await selector.suggest(catalog, { query: 'sdb', revision: 1 });
    const result = await selector.suggest(catalog, confirm('sdb', local));
    assert.equal(result.suggestions[0]?.name, proposal.name);
    assert.deepEqual(
      calls.map((request) => request.url),
      kind === 'custom'
        ? ['https://local.test/v1/responses', 'https://local.test/v1/chat/completions']
        : ['https://api.mistral.ai/v1/chat/completions'],
    );
    const body = await calls.at(-1)!.json();
    assert.equal(body.response_format.type, 'json_schema');
    assert.deepEqual(JSON.parse(body.messages[1].content).candidates, [
      { id: bathroom.id, name: bathroom.name, deviceClass: 'temperature' },
    ]);
  }
});

test('API admin, aucun enregistrement implicite ni appel HA, blocage IA avant et pendant une demande', async (t) => {
  const fake = await fakeHomeAssistant();
  let calls = 0;
  let started!: () => void;
  const pending = new Promise<void>((resolve) => {
    started = resolve;
  });
  const origin = 'http://localhost';
  const { app } = await createApp(
    {
      databasePath: ':memory:',
      adminPassword: 'test-admin-password',
      origins: [origin],
      secureCookies: false,
      openaiKey: 'test-key',
    },
    {
      timers: false,
      homeAssistantSelectionFetch: async (_input, init) => {
        calls++;
        started();
        return new Promise<Response>((resolve) =>
          init?.signal?.addEventListener('abort', () => resolve(answer([proposal]))),
        );
      },
    },
  );
  t.after(async () => {
    await app.close();
    await fake.close();
  });
  const root = '/api/admin/home-assistant';
  const url = root + '/suggest';
  const query = 'lampes du séjour';
  const payload = { query, revision: 1 };
  assert.equal(
    (await app.inject({ method: 'POST', url, headers: { origin }, payload })).statusCode,
    401,
  );
  const login = await app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { origin },
    payload: { password: 'test-admin-password' },
  });
  const entry = login.cookies.find((item) => item.name === 'cornelius_admin')!;
  const headers = { origin, cookie: entry.name + '=' + entry.value };
  const post = (body: object) => app.inject({ method: 'POST', url, headers, payload: body });
  const configured = await app.inject({
    method: 'PUT',
    url: root,
    headers,
    payload: { url: fake.url, token: fake.token, revision: 0 },
  });
  assert.equal(configured.statusCode, 200);
  const before = fake.wsCalls.length;
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url,
        headers: { ...headers, origin: 'https://autre.test' },
        payload,
      })
    ).statusCode,
    403,
  );
  for (const invalid of [
    { ...payload, ai: true },
    { ...payload, query: '   ' },
    { ...payload, query: 'x'.repeat(501) },
    { ...payload, entities: [] },
  ]) {
    assert.equal((await post(invalid)).statusCode, 400);
  }
  const local = (await post(payload)).json<HomeAssistantSelectionResult>();
  assert.deepEqual(
    local.suggestions.map((item) => item.id),
    ['light.salon'],
  );
  const request = confirm(query, local);
  assert.equal(calls, 0);
  const inflight = post(request).then((response) => response.statusCode);
  await pending;
  assert.equal((await post(request)).statusCode, 409);
  const blocked = await app.inject({
    method: 'POST',
    url: '/api/admin/openai',
    headers,
    payload: { blocked: true },
  });
  assert.equal(blocked.statusCode, 200);
  assert.equal(await inflight, 502);
  assert.equal((await post(request)).statusCode, 409);
  const offline = (await post(payload)).json<HomeAssistantSelectionResult>();
  assert.equal(offline.provider, null);
  assert.equal(offline.suggestions[0]?.id, 'light.salon');
  assert.equal(calls, 1);
  const after = await app.inject({ url: root, headers });
  assert.deepEqual(after.json().selected, []);
  assert.equal(after.json().revision, 1);
  assert.equal(fake.wsCalls.length, before);
  assert.deepEqual(fake.calls, []);
});
