import assert from 'node:assert/strict';
import test from 'node:test';
import { createHttpClient } from '../server/addons/http.js';
import { createApp } from '../server/app.js';
import { HomeAssistant } from '../server/home-assistant.js';
import { HomeAssistantRepository } from '../server/home-assistant-store.js';
import { openDatabase } from '../server/storage.js';
import { fakeHomeAssistant, haState } from './helpers/home-assistant.js';

const id = 'light.salon';
const label = { name: 'Lampe de lecture', aliases: ['Coin lecture', 'Ma liseuse'] };
const labels = { [id]: label };

test('noms locaux dans les outils, après actualisation et redémarrage, sans écriture dans Home Assistant', async (t) => {
  const fake = await fakeHomeAssistant();
  const db = openDatabase(':memory:');
  const connect = () => new HomeAssistant(new HomeAssistantRepository(db), createHttpClient());
  let home = connect();
  t.after(async () => {
    home.dispose();
    db.close();
    await fake.close();
  });
  const connection = { url: fake.url, token: fake.token };
  await home.configure({ ...connection, revision: 0 });
  home.select({ selected: [id], labels, revision: 1 });
  home.setAccess({ enabled: true, knownPeopleOnly: true, revision: 2 });
  const verify = () => {
    assert.deepEqual(home.view().labels, labels);
    assert.deepEqual(home.tools(false), []);
    const description = home
      .tools(true)
      .find((item) => item.name === 'home_assistant__control')!.description;
    for (const name of [label.name, ...label.aliases]) assert.ok(description.includes(name));
    assert.doesNotMatch(description, /Lampe du salon|Salon cosy|Autre nom Assist/);
  };
  verify();
  fake.aliases.set(id, ['Autre nom Assist']);
  await home.refresh();
  verify();
  const original = home.view().entities.find((entity) => entity.id === id)!;
  assert.equal(original.name, 'Lampe du salon');
  assert.deepEqual(original.aliases, ['Autre nom Assist']);
  home.dispose();
  home = connect();
  verify();
  await home.refresh();
  verify();
  assert.equal((await home.moduleState(id, new AbortController().signal, true))?.name, label.name);
  await home.configure({ ...connection, revision: home.view().revision });
  verify();
  const other = await fakeHomeAssistant();
  t.after(() => other.close());
  await home.configure({ url: other.url, token: other.token, revision: home.view().revision });
  assert.deepEqual(home.view().labels, {});
  assert.deepEqual(home.view().selected, []);
  assert.deepEqual(home.tools(), []);
  assert.deepEqual(fake.calls, []);
  assert.deepEqual(other.calls, []);
});

test('PUT /selection valide les libellés, préserve les anciens clients et oublie les noms retirés', async (t) => {
  const fake = await fakeHomeAssistant();
  const origin = 'http://localhost';
  const password = 'test-admin-password';
  const { app } = await createApp(
    { databasePath: ':memory:', adminPassword: password, origins: [origin], secureCookies: false },
    { timers: false },
  );
  t.after(async () => {
    await app.close();
    await fake.close();
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { origin },
    payload: { password },
  });
  const entry = login.cookies.find((item) => item.name === 'cornelius_admin')!;
  const headers = { origin, cookie: entry.name + '=' + entry.value };
  const root = '/api/admin/home-assistant';
  const save = (payload: object) =>
    app.inject({ method: 'PUT', url: root + '/selection', headers, payload });
  const ids = Array.from({ length: 101 }, (_, index) => 'sensor.t_' + index);
  for (const sensorId of ids) fake.states.set(sensorId, haState(sensorId));
  const configured = await app.inject({
    method: 'PUT',
    url: root,
    headers,
    payload: { url: fake.url, token: fake.token, revision: 0 },
  });
  assert.equal(configured.statusCode, 200);
  assert.equal((await save({ selected: ids, revision: 1 })).statusCode, 400);
  for (const invalid of [
    { name: '  ', aliases: [] },
    { ...label, name: 'x'.repeat(121) },
    { ...label, name: 'deux\nlignes' },
    { ...label, aliases: ['  '] },
    { ...label, aliases: ['a', 'a'] },
    { ...label, aliases: ['x'.repeat(121)] },
    { ...label, aliases: ['nom\tprivé'] },
    { ...label, aliases: Array.from({ length: 11 }, (_, i) => 'nom ' + i) },
    { ...label, enabled: true },
  ]) {
    const response = await save({ selected: [id], labels: { [id]: invalid }, revision: 1 });
    assert.equal(response.statusCode, 400, response.body);
  }
  assert.equal((await save({ selected: ['switch.bureau'], labels, revision: 1 })).statusCode, 400);
  const trimmed = {
    name: ' ' + label.name + ' ',
    aliases: [' Coin lecture', 'Coin lecture ', 'Ma liseuse'],
  };
  const saved = await save({ selected: [id], labels: { [id]: trimmed }, revision: 1 });
  assert.equal(saved.statusCode, 200, saved.body);
  assert.deepEqual(saved.json().labels, labels);
  assert.equal((await save({ selected: [id], labels: {}, revision: 1 })).statusCode, 409);
  const legacy = await save({ selected: [id, 'switch.bureau'], revision: 2 });
  assert.equal(legacy.statusCode, 200);
  assert.deepEqual(legacy.json().labels, labels);
  const unselected = await save({ selected: ['switch.bureau'], revision: 3 });
  assert.deepEqual(unselected.json().labels, {});
  assert.deepEqual((await save({ selected: [id], revision: 4 })).json().labels, {});
  assert.deepEqual((await save({ selected: [id], labels, revision: 5 })).json().labels, labels);
  assert.deepEqual((await save({ selected: [id], labels: {}, revision: 6 })).json().labels, {});
  assert.deepEqual((await save({ selected: [id], labels, revision: 7 })).json().labels, labels);
  const disconnected = await app.inject({
    method: 'DELETE',
    url: root,
    headers,
    payload: { revision: 8 },
  });
  assert.equal(disconnected.statusCode, 200);
  assert.deepEqual(disconnected.json().labels, {});
  assert.deepEqual((await app.inject({ url: root, headers })).json().selected, []);
  assert.deepEqual(fake.calls, []);
});

test('une erreur de sauvegarde des noms annule aussi le changement de sélection et de révision', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const repository = new HomeAssistantRepository(db);
  const before = repository.save({ ...repository.get(), selected: [id], labels });
  db.exec(
    "CREATE TRIGGER refuse_labels BEFORE UPDATE ON home_assistant_labels BEGIN SELECT RAISE(ABORT, 'test'); END",
  );
  assert.throws(() => repository.save({ ...before, selected: [], labels: {} }), /test/);
  assert.deepEqual(repository.get(), before);
});
