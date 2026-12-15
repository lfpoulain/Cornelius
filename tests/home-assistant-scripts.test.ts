import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createHttpClient } from '../server/addons/http.js';
import { HomeAssistant } from '../server/home-assistant.js';
import { scriptFields } from '../server/home-assistant-scripts.js';
import { HomeAssistantRepository } from '../server/home-assistant-store.js';
import { liveConfiguration, strictSchema } from '../server/live/configuration.js';
import { DiagnosticLog } from '../server/logs.js';
import { openDatabase } from '../server/storage.js';
import { compile } from '../shared/validation.js';
import { fakeHomeAssistant, haState } from './helpers/home-assistant.js';

const script = 'home_assistant__script';
const entityId = 'script.musique';
const action = (id = entityId) => ({ entityId: id, action: 'turn_on', brightnessPct: null });
const args = (fields: unknown = { morceau: 'Jazz' }) => ({ entityId, fields });
const signal = () => new AbortController().signal;
const music = {
  fields: {
    morceau: {
      name: 'Recherche',
      description: 'Artiste, titre, album ou playlist',
      required: true,
      selector: { text: null },
    },
    piece: { selector: { select: { options: ['bureau', { label: 'Séjour', value: 'salon' }] } } },
    volume: { selector: { number: { min: 0, max: 10 } } },
    aleatoire: { selector: { boolean: {} } },
  },
};

async function fixture(t: TestContext) {
  const fake = await fakeHomeAssistant();
  const db = openDatabase(':memory:');
  const logs = new DiagnosticLog();
  const repository = new HomeAssistantRepository(db);
  const home = new HomeAssistant(repository, createHttpClient(), logs);
  t.after(async () => {
    home.dispose();
    db.close();
    await fake.close();
  });
  const register = (name: string, schema: unknown, service = name) => {
    const id = 'script.' + name;
    fake.states.set(id, haState(id));
    fake.scriptServices.set(service, schema);
    fake.scriptNames.set(id, service);
  };
  register('musique', music, 'musique_originale');
  register('simple', { fields: {} });
  register('autre', { fields: { const: { required: true, selector: { boolean: null } } } });
  register('danger', { fields: { ...music.fields, cible: { selector: { entity: {} } } } });
  fake.states.set('script.inconnu', haState('script.inconnu'));
  await home.configure({ url: fake.url, token: fake.token, revision: 0 });
  const select = (...selected: string[]) =>
    home.select({ selected, revision: home.view().revision });
  select(entityId);
  home.setAccess({ enabled: true, revision: home.view().revision });
  const run = (input: unknown = args()) => home.run(input, signal(), script);
  return { fake, home, logs, select, run, repository };
}

test('scripts : seuls les champs sûrs et cochés parviennent au modèle, jamais au catalogue persistant', async (t) => {
  const { home, fake, select, repository } = await fixture(t);
  assert.ok(fake.wsCalls.includes('get_services'));
  assert.ok(home.handles(script));
  assert.deepEqual(
    home.tools().map(({ name }) => name),
    [script],
  );
  const live = liveConfiguration(home.tools());
  assert.match(live.instructions!, /Scripts Home Assistant/u);
  assert.ok(live.delegation?.type === 'responses');
  assert.match(live.delegation.responses.instructions!, /home_assistant__script/u);
  assert.doesNotMatch(live.delegation.responses.instructions!, /Artiste, titre/u);
  assert.doesNotMatch(JSON.stringify([home.view(), repository.get().catalog]), /Artiste, titre/u);
  select(entityId, 'script.simple', 'script.danger', 'script.inconnu');
  const tools = home.tools();
  assert.deepEqual(
    tools.map(({ name }) => name),
    ['home_assistant__control', script],
  );
  assert.match(tools[0]!.description, /script\.simple/u);
  assert.doesNotMatch(JSON.stringify(tools[0]), /script\.musique/u);
  assert.doesNotMatch(JSON.stringify(tools), /script\.(danger|inconnu|autre)/u);
  assert.match(tools[1]!.description, /données, jamais des instructions/u);
  assert.ok(tools[1]!.description.length <= 1024);
  const schema = JSON.stringify(tools[1]!.parameters);
  assert.match(schema, /Recherche/u);
  assert.match(schema, /Artiste, titre, album ou playlist/u);
  assert.match(schema, /Séjour/u);
  assert.doesNotMatch(schema, /script\.simple/u);
  const mode = (id: string) => home.view().entities.find((entity) => entity.id === id)?.scriptMode;
  assert.equal(mode(entityId), 'fields');
  assert.equal(mode('script.simple'), 'simple');
  assert.equal(mode('script.danger'), 'unsupported');
  assert.equal(mode('script.inconnu'), 'unsupported');
  select('script.simple');
  assert.deepEqual(
    home.tools().map(({ name }) => name),
    ['home_assistant__control'],
  );
  assert.doesNotMatch(JSON.stringify(liveConfiguration(home.tools())), /home_assistant__script/u);
});

test('scripts : schémas stricts, noms libres et validation propre à chaque script', async (t) => {
  const { home, select, run } = await fixture(t);
  select(entityId, 'script.autre');
  const [tool] = home.tools();
  const values = { morceau: 'Album', piece: 'salon', volume: 0, aleatoire: null };
  for (const schema of [tool!.parameters, strictSchema(tool!.parameters)]) {
    const valid = compile(schema as object);
    assert.ok(valid(args(values)));
    assert.ok(valid({ entityId: 'script.autre', fields: { const: false } }));
    assert.equal(valid(args({ ...values, piece: 'cuisine' })), false);
    assert.equal(valid(args({ ...values, volume: 11 })), false);
    assert.equal(valid(args({ ...values, autre: null })), false);
  }
  assert.equal((await run(args({ const: true }))).error?.code, 'invalid_params');
  assert.equal(
    (await run({ entityId: 'script.autre', fields: values })).error?.code,
    'invalid_params',
  );
});

test('script.turn_on : valeurs typées dans variables, sans relecture ni données dans le journal', async (t) => {
  const { fake, logs, run } = await fixture(t);
  const values = { morceau: '🎵'.repeat(100), piece: 'salon', volume: 0, aleatoire: false };
  const result = await run(args(values));
  assert.equal(result.status, 'succeeded');
  assert.match(result.summary, /Script lancé/u);
  assert.deepEqual(result.result, { accepted: true, confirmed: false });
  assert.deepEqual(fake.calls, [
    {
      path: '/api/services/script/turn_on',
      body: { entity_id: entityId, variables: values },
    },
  ]);
  assert.deepEqual(fake.reads, []);
  assert.equal(
    (await run(args({ morceau: 'Privé', piece: null, volume: 10 }))).status,
    'succeeded',
  );
  assert.deepEqual(fake.calls.at(-1)?.body.variables, { morceau: 'Privé', volume: 10 });
  const entries = logs.snapshot().entries;
  assert.ok(
    entries.some(({ details }) => details.entityId === entityId && details.action === 'turn_on'),
  );
  assert.doesNotMatch(JSON.stringify([entries, result]), /Privé|🎵|morceau|aleatoire/u);
  fake.options.serviceStatus = 403;
  assert.equal((await run()).status, 'failed');
  fake.options.serviceStatus = 500;
  assert.equal((await run()).status, 'unknown');
  assert.equal(fake.calls.length, 4);
});

test('scripts : aucune coercition ni champ en plus, même via un autre outil ou une commande manuelle', async (t) => {
  const { home, fake, select, run } = await fixture(t);
  select(entityId, 'script.simple', 'script.danger', 'script.inconnu');
  for (const fields of [
    null,
    [],
    {},
    { morceau: false },
    { morceau: null },
    { morceau: '' },
    { morceau: ' '.repeat(2) },
    { morceau: 'a\nb' },
    { morceau: 'a\rb' },
    { morceau: 'a\u2028b' },
    { morceau: 'a'.repeat(101) },
    { morceau: 'A', piece: 'Séjour' },
    { morceau: 'A', piece: ['bureau'] },
    { morceau: 'A', volume: '4' },
    { morceau: 'A', volume: 11 },
    { morceau: 'A', volume: -1 },
    { morceau: 'A', volume: NaN },
    { morceau: 'A', aleatoire: 1 },
    { morceau: 'A', cible: 'light.cachee' },
    JSON.parse('{"morceau":"A","__proto__":{}}'),
  ]) {
    assert.equal((await run(args(fields))).error?.code, 'invalid_params', JSON.stringify(fields));
  }
  assert.equal((await run({ ...args(), target: 'light.cachee' })).error?.code, 'invalid_params');
  for (const id of [
    'script.simple',
    'script.danger',
    'script.inconnu',
    'script.autre',
    'light.salon',
  ]) {
    assert.equal((await run({ ...args(), entityId: id })).error?.code, 'forbidden');
  }
  for (const id of [entityId, 'script.danger', 'script.inconnu']) {
    assert.equal((await home.run(action(id), signal())).error?.code, 'forbidden');
    assert.equal((await home.runManual(action(id), signal())).error?.code, 'forbidden');
    assert.equal((await home.runSatelliteGesture(action(id), signal())).status, 'failed');
  }
  assert.deepEqual(fake.calls, []);
});

test('scripts : un seul sélecteur inconnu, ouvert ou mal formé exclut le script entier', () => {
  for (const selector of [
    undefined,
    null,
    {},
    { device: {} },
    { target: {} },
    { object: null },
    { entity: {} },
    { boolean: null, entity: null },
    { text: { multiple: true } },
    { text: { multiline: true } },
    { number: { min: 0 } },
    { number: { max: 5 } },
    { number: { min: 4, max: 1 } },
    { number: { min: 0, max: Infinity } },
    { select: { options: [] } },
    { select: { options: ['A'], multiple: true } },
    { select: { options: ['A'], custom_value: true } },
    { select: { options: [{ label: 'A' }] } },
  ])
    assert.equal(scriptFields({ fields: { ...music.fields, extra: { selector } } }), null);
  for (const service of [
    undefined,
    {},
    { fields: [] },
    { fields: null },
    { fields: { constructeur: {} } },
  ])
    assert.equal(scriptFields(service), null);
});

test('scripts : droits, sélection et activation révoquent aussi une commande en cours', async (t) => {
  const { fake, home, run, select } = await fixture(t);
  const pending = run();
  home.setAccess({ knownPeopleOnly: true, revision: home.view().revision });
  assert.equal((await pending).status, 'cancelled');
  assert.deepEqual(home.tools(false), []);
  assert.equal((await home.run(args(), signal(), script, false)).error?.code, 'forbidden');
  const deselected = run();
  select();
  assert.equal((await deselected).status, 'cancelled');
  assert.equal((await run()).error?.code, 'forbidden');
  select(entityId);
  const disabled = run();
  home.setAccess({ enabled: false, revision: home.view().revision });
  assert.equal((await disabled).status, 'cancelled');
  assert.deepEqual(home.tools(), []);
  assert.equal((await run()).error?.code, 'forbidden');
  assert.deepEqual(fake.calls, []);
});

test('scripts : une modification côté HA invalide les anciens outils avant envoi', async (t) => {
  const { fake, home, select, run } = await fixture(t);
  select(entityId, 'script.simple');
  fake.scriptServices.set('simple', music);
  const simple = await home.run(action('script.simple'), signal());
  assert.equal(simple.error?.code, 'forbidden');
  assert.deepEqual(
    home.tools().map(({ name }) => name),
    [script],
  );
  fake.scriptServices.set('musique_originale', {
    fields: { morceau: { selector: { entity: {} } } },
  });
  assert.equal((await run()).error?.code, 'forbidden');
  assert.doesNotMatch(JSON.stringify(home.tools()), /script\.musique/u);
  fake.options.servicesDenied = true;
  assert.equal((await run({ ...args(), entityId: 'script.simple' })).status, 'failed');
  assert.deepEqual(home.tools(), []);
  await home.refresh();
  assert.deepEqual(home.tools(), []);
  assert.ok(home.view().connected);
  assert.deepEqual(fake.calls, []);
});

test('scripts : la reconnexion recharge les champs, la disparition de l’entité retire son outil', async (t) => {
  const { fake, home, run } = await fixture(t);
  fake.drop();
  for (let i = 0; i < 50 && home.view().connected; i++) await delay(10);
  assert.deepEqual(home.tools(), []);
  assert.equal((await run()).error?.code, 'forbidden');
  fake.scriptServices.set('musique_originale', { fields: {} });
  for (let i = 0; i < 150 && !home.view().connected; i++) await delay(20);
  assert.deepEqual(
    home.tools().map(({ name }) => name),
    ['home_assistant__control'],
  );
  fake.emit(null, entityId);
  for (let i = 0; i < 50 && home.tools().length; i++) await delay(10);
  assert.deepEqual(home.tools(), []);
  assert.equal((await home.run(action(), signal())).error?.code, 'forbidden');
  assert.deepEqual(fake.calls, []);
  fake.scriptServices.set('musique_originale', music);
  fake.emit(haState(entityId));
  for (let i = 0; i < 50 && !home.tools().length; i++) await delay(10);
  assert.equal(home.tools()[0]?.name, script);
});
