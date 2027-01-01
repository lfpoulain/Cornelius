import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import {
  clipped,
  HomeAssistant,
  normalizeEntity,
  sensorReading,
} from '../server/home-assistant.js';
import { HomeAssistantRepository } from '../server/home-assistant-store.js';
import { HOME_ASSISTANT_CUT, HOME_ASSISTANT_UNREACHABLE } from '../server/home-assistant-socket.js';
import { openDatabase } from '../server/storage.js';
import { createHttpClient } from '../server/addons/http.js';
import { validators } from '../shared/validation.js';
import { DiagnosticLog } from '../server/logs.js';
import { fakeHomeAssistant, haState } from './helpers/home-assistant.js';

async function fixture(t: TestContext, confirmWindowMs?: number) {
  const fake = await fakeHomeAssistant();
  const db = openDatabase(':memory:');
  const repository = new HomeAssistantRepository(db);
  const logs = new DiagnosticLog();
  const home = new HomeAssistant(repository, createHttpClient(), logs, confirmWindowMs);
  t.after(async () => {
    home.dispose();
    db.close();
    await fake.close();
  });
  await home.configure({ url: fake.url, token: fake.token, revision: 0 });
  // La sélection puis l’autorisation : deux enregistrements distincts, comme dans l’administration.
  const select = (selected = ['light.salon', 'switch.bureau'], enabled = true) => {
    home.select({ selected, revision: home.view().revision });
    return home.setAccess({ enabled, revision: home.view().revision });
  };
  return { fake, db, repository, home, select, logs };
}
const command = (
  entityId = 'light.salon',
  action = 'turn_on',
  brightnessPct: number | null = null,
) => ({ entityId, action, brightnessPct });
const signal = () => new AbortController().signal;
async function until(predicate: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await delay(20);
  }
  assert.ok(predicate(), 'Condition non atteinte');
}

test('connexion, découverte des lumières, prises et capteurs, secret absent des vues et outils', async (t) => {
  const f = await fixture(t);
  assert.equal(f.home.view().connected, true);
  assert.equal(f.home.view().entities.length, 6);
  assert.equal(f.home.view().entities.find((e) => e.id === 'light.salon')?.brightness, true);
  // Une serrure est lisible, jamais commandable.
  assert.equal(f.home.view().entities.find((e) => e.id === 'lock.porte')?.domain, 'lock');
  assert.deepEqual(f.home.tools(), []);
  f.select();
  assert.equal(f.home.tools().length, 1);
  assert.equal(f.home.tools()[0]!.name, 'home_assistant__control');
  assert.ok(!JSON.stringify([f.home.view(), f.home.tools()]).includes(f.fake.token));
  assert.ok(!JSON.stringify(f.home.tools()).includes('light.cachee'));
  assert.equal(f.repository.get().token, f.fake.token);
  const restored = new HomeAssistant(f.repository, createHttpClient());
  assert.deepEqual(restored.view().selected, ['light.salon', 'switch.bureau']);
  assert.equal(restored.view().connected, false);
  restored.dispose();
});

test('alias Assist chargés, filtrés pour Luna et actualisés sans copier les anciennes valeurs', async (t) => {
  const f = await fixture(t);
  const salon = () => f.home.view().entities.find((entity) => entity.id === 'light.salon');
  assert.deepEqual(salon()?.aliases, ['Lumière du canapé', 'Salon cosy']);
  assert.ok(f.fake.wsCalls.includes('config/entity_registry/get_entries'));
  f.select(['light.salon']);
  let contextRefreshes = 0;
  f.home.onAliasesChanged = () => contextRefreshes++;
  const tool = () => JSON.stringify(f.home.tools());
  assert.ok(tool().includes('Lumière du canapé'));
  assert.ok(!tool().includes('Bureau secret'));
  assert.ok(!tool().includes('Lampe cachée'));
  f.fake.aliases.set('switch.bureau', ['Prise du bureau bis']);
  f.fake.emitRegistry('switch.bureau');
  await until(
    () =>
      f.home.view().entities.find((entity) => entity.id === 'switch.bureau')?.aliases[0] ===
      'Prise du bureau bis',
  );
  assert.equal(contextRefreshes, 0);
  f.fake.states.set('light.salon', haState('light.salon', 'on', true));
  f.fake.emit(f.fake.states.get('light.salon')!);
  await until(() => salon()?.state === 'on');
  assert.deepEqual(salon()?.aliases, ['Lumière du canapé', 'Salon cosy']);

  f.fake.aliases.set('light.salon', ['Coin détente']);
  f.fake.emitRegistry('light.salon');
  await until(() => salon()?.aliases[0] === 'Coin détente');
  assert.deepEqual(salon()?.aliases, ['Coin détente']);
  assert.equal(contextRefreshes, 1);
  assert.ok(tool().includes('Coin détente'));
  assert.ok(!tool().includes('ancienne valeur'));
  assert.ok(!tool().includes('Lumière du canapé'));

  f.fake.aliases.delete('light.salon');
  f.fake.emitRegistry('light.salon');
  await until(() => salon()?.aliases.length === 0);
  assert.ok(!tool().includes('Coin détente'));
  f.fake.aliases.set('light.salon', ['Après reconnexion']);
  f.fake.drop();
  await until(() => !f.home.view().connected);
  await until(() => f.home.view().connected);
  assert.deepEqual(salon()?.aliases, ['Après reconnexion']);
});

const announced = (logs: DiagnosticLog) =>
  logs
    .snapshot()
    .entries.filter((entry) => entry.event === 'Nouvel appareil Home Assistant à cocher')
    .map((entry) => entry.details.entityId);

test('un appareil apparu dans Home Assistant est signalé « nouveau » jusqu’au choix des appareils', async (t) => {
  const f = await fixture(t);
  // Première connexion : tout le catalogue est connu.
  assert.deepEqual(f.home.view().newEntities, []);
  f.select(['light.salon']);
  f.fake.states.set('switch.gyrophare', haState('switch.gyrophare'));
  f.fake.emit(f.fake.states.get('switch.gyrophare')!);
  await until(() => f.home.view().entities.some((entity) => entity.id === 'switch.gyrophare'));
  assert.deepEqual(f.home.view().newEntities, ['switch.gyrophare']);
  assert.deepEqual(announced(f.logs), ['switch.gyrophare']);
  // Signalé, jamais utilisable sans être coché.
  assert.ok(!JSON.stringify(f.home.tools()).includes('switch.gyrophare'));
  // Les autorisations et une reconnexion à la même adresse ne valent pas examen.
  f.home.setAccess({ enabled: false, revision: f.home.view().revision });
  f.home.setAccess({ knownPeopleOnly: true, revision: f.home.view().revision });
  await f.home.configure({ url: f.fake.url, revision: f.home.view().revision });
  assert.deepEqual(f.home.view().newEntities, ['switch.gyrophare']);
  // Un nouvel état du même appareil n’ajoute pas de ligne au journal.
  f.fake.emit({ ...f.fake.states.get('switch.gyrophare')!, state: 'on' });
  await until(
    () => f.home.view().entities.find((e) => e.id === 'switch.gyrophare')?.state === 'on',
  );
  assert.deepEqual(announced(f.logs), ['switch.gyrophare']);
  // L’enregistrement de la sélection vaut « vu », même après un redémarrage.
  f.home.select({ selected: ['light.salon'], revision: f.home.view().revision });
  assert.deepEqual(f.home.view().newEntities, []);
  const restored = new HomeAssistant(f.repository, createHttpClient());
  assert.deepEqual(restored.view().newEntities, []);
  restored.dispose();
});

test('un appareil déjà connu qui disparaît puis revient n’est pas nouveau', async (t) => {
  const f = await fixture(t);
  f.select(['light.salon']);
  // Rechargement d’une intégration : l’entité est retirée puis réapparaît.
  for (const id of ['light.salon', 'switch.bureau']) {
    f.fake.emit(null, id);
    await until(() => !f.home.view().entities.some((entity) => entity.id === id));
    f.fake.emit(f.fake.states.get(id)!);
    await until(() => f.home.view().entities.some((entity) => entity.id === id));
  }
  assert.deepEqual(f.home.view().newEntities, []);
  assert.deepEqual(announced(f.logs), []);
});

test('un appareil ajouté pendant un arrêt est signalé et journalisé à la reconnexion', async (t) => {
  const f = await fixture(t);
  f.select(['light.salon']);
  f.home.dispose();
  f.fake.states.set('switch.gyrophare', haState('switch.gyrophare'));
  const logs = new DiagnosticLog();
  const restored = new HomeAssistant(f.repository, createHttpClient(), logs);
  t.after(() => restored.dispose());
  restored.start();
  await until(() => restored.view().connected);
  assert.deepEqual(restored.view().newEntities, ['switch.gyrophare']);
  assert.deepEqual(announced(logs), ['switch.gyrophare']);
});

test('lecture individuelle des alias si la lecture groupée est indisponible', async (t) => {
  const f = await fixture(t);
  f.select(['light.salon']);
  f.fake.aliases.set('light.salon', ['Canapé de secours']);
  f.fake.options.aliasBatchDenied = true;
  await f.home.refresh();
  assert.deepEqual(f.home.view().entities.find((entity) => entity.id === 'light.salon')?.aliases, [
    'Canapé de secours',
  ]);
  assert.ok(JSON.stringify(f.home.tools()).includes('Canapé de secours'));
});

test('refuse les entités, domaines, actions et paramètres non autorisés sans effet', async (t) => {
  const f = await fixture(t);
  f.select();
  for (const args of [
    command('lock.porte'),
    command('light.cachee'),
    command('all'),
    command('light.salon', 'toggle'),
    command('light.salon', 'turn_on', 101),
    command('light.salon', 'turn_on', 0),
    { ...command(), service: 'lock.unlock' },
    { ...command(), entityId: ['light.salon'] },
    command('switch.bureau', 'turn_on', 50),
    command('light.salon', 'turn_off', 50),
  ])
    assert.equal((await f.home.run(args, signal())).status, 'failed');
  assert.equal(f.fake.calls.length, 0);
  f.select([], false);
  const refused = await f.home.run(command(), signal());
  assert.equal(refused.error?.code, 'forbidden');
  // Le modèle vocal peut répéter ce refus : jamais le nom interne « Luna ».
  assert.equal(refused.summary, 'Cet appareil n’est pas autorisé pour Cornelius.');
});

test('commande précise, luminosité et retour confirmé par un état réel', async (t) => {
  const f = await fixture(t);
  f.select();
  const result = await f.home.run(command('light.salon', 'turn_on', 40), signal());
  assert.equal(result.status, 'succeeded');
  assert.equal(result.result?.confirmed, true);
  assert.equal(validators.toolResult(result), true, JSON.stringify(validators.toolResult.errors));
  assert.deepEqual(f.fake.calls, [
    { path: '/api/services/light/turn_on', body: { entity_id: 'light.salon', brightness_pct: 40 } },
  ]);
  const read = await f.home.run(command('light.salon', 'read'), signal());
  assert.equal(read.result?.confirmed, true);
  assert.equal(f.fake.calls.length, 1);
});

test('couleur et blanc d’une lumière : envoyés, relus et confirmés', async (t) => {
  const f = await fixture(t);
  f.fake.states.set('light.ruban', {
    entity_id: 'light.ruban',
    state: 'off',
    last_updated: new Date().toISOString(),
    attributes: {
      friendly_name: 'Ruban LED',
      supported_color_modes: ['hs', 'color_temp'],
      brightness: 200,
      min_color_temp_kelvin: 2200,
      max_color_temp_kelvin: 6500,
    } as ReturnType<typeof haState>['attributes'],
  });
  await f.home.refresh();
  const ruban = f.home.view().entities.find((entity) => entity.id === 'light.ruban');
  assert.equal(ruban?.color, true);
  assert.equal(ruban?.colorTemp, true);
  // Une lampe sans couleur ne l’annonce pas.
  assert.equal(
    f.home.view().entities.find((entity) => entity.id === 'light.salon')?.color,
    undefined,
  );
  f.select(['light.ruban', 'light.salon']);
  const [control] = f.home.tools();
  assert.match(control!.description, /"id":"light\.ruban"[^}]*"color":true,"colorTemp":true/u);
  assert.deepEqual((control!.parameters as { required: string[] }).required, [
    'entityId',
    'action',
    'brightnessPct',
    'rgbColor',
    'colorTempKelvin',
    'additionalEntityIds',
  ]);

  const red = await f.home.run(
    { ...command('light.ruban'), rgbColor: [255, 0, 0], colorTempKelvin: null },
    signal(),
  );
  assert.equal(red.status, 'succeeded');
  assert.equal(red.result?.confirmed, true, red.summary);
  assert.deepEqual(f.fake.calls.at(-1), {
    path: '/api/services/light/turn_on',
    body: { entity_id: 'light.ruban', rgb_color: [255, 0, 0] },
  });

  // Blanc demandé hors de la plage de l’ampoule : ramené à sa limite, puis confirmé.
  const warm = await f.home.run(
    { ...command('light.ruban'), rgbColor: null, colorTempKelvin: 1800 },
    signal(),
  );
  assert.equal(warm.result?.confirmed, true, warm.summary);
  assert.deepEqual(f.fake.calls.at(-1)?.body, {
    entity_id: 'light.ruban',
    color_temp_kelvin: 2200,
  });

  // Une couleur jamais atteinte n’est pas confirmée.
  f.fake.options.apply = false;
  const blue = await f.home.run(
    { ...command('light.ruban'), rgbColor: [0, 60, 255], colorTempKelvin: null },
    signal(),
  );
  assert.equal(blue.result?.accepted, true);
  assert.equal(blue.result?.confirmed, false);
});

test('couleur refusée sans effet : lampe sans couleur, extinction, couleur et blanc ensemble', async (t) => {
  const f = await fixture(t);
  f.select();
  for (const args of [
    { ...command('light.salon'), rgbColor: [255, 0, 0] },
    { ...command('light.salon'), colorTempKelvin: 2700 },
    { ...command('switch.bureau'), rgbColor: [255, 0, 0] },
    { ...command('light.salon', 'turn_off'), rgbColor: [255, 0, 0] },
    { ...command('light.salon'), rgbColor: [255, 0] },
    { ...command('light.salon'), rgbColor: [256, 0, 0] },
    { ...command('light.salon'), colorTempKelvin: 100 },
  ])
    assert.equal((await f.home.run(args, signal())).status, 'failed', JSON.stringify(args));
  f.fake.states.set('light.ruban', {
    entity_id: 'light.ruban',
    state: 'off',
    last_updated: new Date().toISOString(),
    attributes: {
      friendly_name: 'Ruban LED',
      supported_color_modes: ['hs', 'color_temp'],
    } as ReturnType<typeof haState>['attributes'],
  });
  await f.home.refresh();
  f.select(['light.ruban']);
  const both = await f.home.run(
    { ...command('light.ruban'), rgbColor: [255, 0, 0], colorTempKelvin: 2700 },
    signal(),
  );
  assert.equal(both.status, 'failed');
  assert.equal(f.fake.calls.length, 0);
});

test('modes, ventilateurs, scripts et scènes : commandés et confirmés à leur façon', async (t) => {
  const f = await fixture(t);
  f.fake.scriptServices.set('allumage_bureau', { fields: {} });
  const at = new Date(Date.now() - 60_000).toISOString();
  for (const [id, state] of [
    ['input_boolean.mode_nuit', 'off'],
    ['fan.bureau', 'off'],
    ['script.allumage_bureau', 'off'],
    ['scene.soiree', 'unknown'],
  ] as const) {
    f.fake.states.set(id, { ...haState(id, state), last_updated: at });
  }
  await f.home.refresh();
  const ids = ['input_boolean.mode_nuit', 'fan.bureau', 'script.allumage_bureau', 'scene.soiree'];
  f.select(ids);
  const [control] = f.home.tools();
  assert.equal(control!.name, 'home_assistant__control');
  for (const id of ids) assert.ok(control!.description.includes(id), id);
  assert.match(control!.description, /une scène s’active avec turn_on et n’a pas de turn_off/u);

  for (const id of ['input_boolean.mode_nuit', 'fan.bureau']) {
    const on = await f.home.run(command(id), signal());
    assert.equal(on.result?.confirmed, true, id + ' : ' + on.summary);
    assert.equal(f.fake.states.get(id)?.state, 'on');
  }
  // Un script court repasse aussitôt à « off » : la mise à jour de l’état confirme le lancement.
  const script = await f.home.run(command('script.allumage_bureau'), signal());
  assert.equal(script.result?.confirmed, true, script.summary);
  assert.equal(f.fake.states.get('script.allumage_bureau')?.state, 'off');
  // Une scène jamais activée (« unknown ») s’active ; son état devient l’heure d’activation.
  const scene = await f.home.run(command('scene.soiree'), signal());
  assert.equal(scene.result?.confirmed, true, scene.summary);
  assert.deepEqual(f.fake.calls.at(-1), {
    path: '/api/services/scene/turn_on',
    body: { entity_id: 'scene.soiree' },
  });
  const calls = f.fake.calls.length;
  const off = await f.home.run(command('scene.soiree', 'turn_off'), signal());
  assert.equal(off.status, 'failed');
  assert.equal(off.error?.code, 'invalid_params');
  assert.equal(f.fake.calls.length, calls);
  // Un mode n’est plus un capteur : pas d’outil de lecture pour lui.
  assert.equal(f.home.tools().length, 1);
});

test('thermostat : consigne ramenée au pas et à la plage, envoyée puis confirmée', async (t) => {
  const f = await fixture(t);
  const thermostat = (state: string) => ({
    entity_id: 'climate.bureau',
    state,
    last_updated: new Date().toISOString(),
    attributes: {
      friendly_name: 'Thermostat bureau',
      current_temperature: 18.4,
      temperature: 19,
      min_temp: 7,
      max_temp: 25,
      target_temp_step: 0.5,
    } as unknown as ReturnType<typeof haState>['attributes'],
  });
  f.fake.states.set('climate.bureau', thermostat('heat'));
  await f.home.refresh();
  f.select(['climate.bureau', 'light.salon']);
  // Désactivé par défaut : un thermostat coché est seulement lu.
  assert.equal(f.home.view().climateControl, false);
  assert.ok(!f.home.tools().some((tool) => tool.name === 'home_assistant__climate'));
  const refused = await f.home.run(
    { entityId: 'climate.bureau', temperature: 20 },
    signal(),
    'home_assistant__climate',
  );
  assert.equal(refused.error?.code, 'forbidden');
  f.home.setAccess({ climateControl: true, revision: f.home.view().revision });
  assert.equal(f.repository.get().climateControl, true);
  const names = f.home.tools().map((tool) => tool.name);
  assert.deepEqual(names, [
    'home_assistant__control',
    'home_assistant__read',
    'home_assistant__climate',
  ]);
  assert.ok(f.home.handles('home_assistant__climate'));
  const climate = f.home.tools().find((tool) => tool.name === 'home_assistant__climate')!;
  assert.match(climate.description, /"id":"climate\.bureau"[^}]*"min":7,"max":25/u);

  const set = await f.home.run(
    { entityId: 'climate.bureau', temperature: 20.3 },
    signal(),
    'home_assistant__climate',
  );
  assert.equal(set.status, 'succeeded', set.summary);
  assert.equal(set.result?.confirmed, true);
  assert.equal(set.result?.temperature, 20.5);
  assert.match(set.summary, /20,5 °C/u);
  assert.deepEqual(f.fake.calls.at(-1), {
    path: '/api/services/climate/set_temperature',
    body: { entity_id: 'climate.bureau', temperature: 20.5 },
  });
  // Au-delà de la plage du thermostat : ramenée à son maximum.
  const hot = await f.home.run(
    { entityId: 'climate.bureau', temperature: 30 },
    signal(),
    'home_assistant__climate',
  );
  assert.equal(hot.result?.temperature, 25);
  // Le thermostat reste lisible comme un capteur.
  const read = await f.home.run({ entityId: 'climate.bureau' }, signal(), 'home_assistant__read');
  assert.equal(read.status, 'succeeded');
});

test('thermostat : non coché, arrêté ou hors limites, aucune consigne envoyée', async (t) => {
  const f = await fixture(t);
  f.fake.states.set('climate.bureau', {
    entity_id: 'climate.bureau',
    state: 'off',
    last_updated: new Date().toISOString(),
    attributes: { friendly_name: 'Thermostat bureau', temperature: 19 } as unknown as ReturnType<
      typeof haState
    >['attributes'],
  });
  await f.home.refresh();
  const run = (args: unknown) => f.home.run(args, signal(), 'home_assistant__climate');
  f.select(['light.salon']);
  f.home.setAccess({ climateControl: true, revision: f.home.view().revision });
  assert.equal(
    (await run({ entityId: 'climate.bureau', temperature: 20 })).error?.code,
    'forbidden',
  );
  f.select(['climate.bureau']);
  // Un thermostat arrêté n’est pas rallumé en douce par une consigne.
  assert.equal(
    (await run({ entityId: 'climate.bureau', temperature: 20 })).error?.code,
    'invalid_params',
  );
  for (const args of [
    { entityId: 'climate.bureau', temperature: 60 },
    { entityId: 'climate.bureau', temperature: '20' },
    { entityId: 'light.salon', temperature: 20 },
    { entityId: 'climate.bureau', temperature: 20, hvacMode: 'heat' },
  ])
    assert.equal((await run(args)).status, 'failed', JSON.stringify(args));
  assert.equal(f.fake.calls.length, 0);
});

test('thermostat : pas absent, plage seule et relecture impossible après accusé', async (t) => {
  const f = await fixture(t);
  const thermostat = (attributes: Record<string, unknown>) => ({
    entity_id: 'climate.bureau',
    state: 'heat',
    last_updated: new Date().toISOString(),
    attributes: { friendly_name: 'Thermostat bureau', ...attributes } as unknown as ReturnType<
      typeof haState
    >['attributes'],
  });
  const run = (temperature: number) =>
    f.home.run({ entityId: 'climate.bureau', temperature }, signal(), 'home_assistant__climate');
  f.fake.states.set('climate.bureau', thermostat({ temperature: 19, target_temp_step: 0 }));
  await f.home.refresh();
  f.select(['climate.bureau']);
  f.home.setAccess({ climateControl: true, revision: f.home.view().revision });
  // Pas nul (ou absent) : arrondi au demi-degré, jamais NaN, et le thermostat qui arrondit
  // lui-même au degré est confirmé avec la valeur qu’il a retenue.
  f.fake.options.climateWholeDegrees = true;
  const rounded = await run(20.3);
  assert.deepEqual(f.fake.calls.at(-1)?.body, { entity_id: 'climate.bureau', temperature: 20.5 });
  assert.equal(rounded.result?.confirmed, true, rounded.summary);
  assert.equal(rounded.result?.temperature, 21);
  assert.match(rounded.summary, /21 °C/u);
  f.fake.options.climateWholeDegrees = false;

  // Réglé par une plage : refusé avec un message clair, rien n’est envoyé.
  f.fake.states.set(
    'climate.bureau',
    thermostat({ target_temp_low: 18, target_temp_high: 22, target_temp_step: 0.5 }),
  );
  const calls = f.fake.calls.length;
  const range = await run(20);
  assert.equal(range.error?.code, 'invalid_params');
  assert.match(range.summary, /plage/u);
  assert.equal(f.fake.calls.length, calls);

  // Accusé 2xx puis relecture impossible : la consigne est dite acceptée, pas incertaine.
  f.fake.states.set('climate.bureau', thermostat({ temperature: 19, target_temp_step: 0.5 }));
  f.fake.options.apply = false;
  let reads = 0;
  const http = createHttpClient();
  const failingRead = new HomeAssistant(
    f.repository,
    {
      ...http,
      fetch: (request) =>
        request.url.includes('/api/states/') && ++reads > 1
          ? Promise.reject(new Error('lecture coupée'))
          : http.fetch(request),
    },
    undefined,
    50,
  );
  t.after(() => failingRead.dispose());
  const accepted = await failingRead.run(
    { entityId: 'climate.bureau', temperature: 21 },
    signal(),
    'home_assistant__climate',
  );
  assert.equal(accepted.status, 'unknown');
  assert.equal(accepted.result?.accepted, true);
  assert.match(accepted.summary, /Consigne acceptée ; lecture de l’état impossible/u);
});

test('thermostat sans pas annoncé : relire l’ancienne consigne ne confirme rien', async (t) => {
  const f = await fixture(t);
  f.fake.states.set('climate.bureau', {
    entity_id: 'climate.bureau',
    state: 'heat',
    last_updated: new Date().toISOString(),
    attributes: { friendly_name: 'Thermostat bureau', temperature: 20 } as unknown as ReturnType<
      typeof haState
    >['attributes'],
  });
  await f.home.refresh();
  f.select(['climate.bureau']);
  f.home.setAccess({ climateControl: true, revision: f.home.view().revision });
  const quick = new HomeAssistant(f.repository, createHttpClient(), undefined, 50);
  t.after(() => quick.dispose());
  // Home Assistant accuse réception mais n’applique rien : 20 reste dans la marge de 20,5.
  f.fake.options.apply = false;
  const ignored = await quick.run(
    { entityId: 'climate.bureau', temperature: 20.5 },
    signal(),
    'home_assistant__climate',
  );
  assert.equal(ignored.result?.accepted, true);
  assert.equal(ignored.result?.confirmed, false, ignored.summary);
  // Appliquée, la nouvelle valeur confirme.
  f.fake.options.apply = true;
  const applied = await quick.run(
    { entityId: 'climate.bureau', temperature: 20.5 },
    signal(),
    'home_assistant__climate',
  );
  assert.equal(applied.result?.confirmed, true, applied.summary);
  assert.equal(applied.result?.temperature, 20.5);
});

test('thermostat réservé aux personnes reconnues : outil masqué et appel refusé', async (t) => {
  const f = await fixture(t);
  f.fake.states.set('climate.bureau', {
    entity_id: 'climate.bureau',
    state: 'heat',
    last_updated: new Date().toISOString(),
    attributes: { friendly_name: 'Thermostat bureau', temperature: 19 } as unknown as ReturnType<
      typeof haState
    >['attributes'],
  });
  await f.home.refresh();
  f.select(['climate.bureau']);
  f.home.setAccess({ climateControl: true, revision: f.home.view().revision });
  f.home.setAccess({ knownPeopleOnly: true, revision: f.home.view().revision });
  assert.ok(!f.home.tools(false).some((tool) => tool.name === 'home_assistant__climate'));
  assert.ok(f.home.tools(true).some((tool) => tool.name === 'home_assistant__climate'));
  const refused = await f.home.run(
    { entityId: 'climate.bureau', temperature: 20 },
    signal(),
    'home_assistant__climate',
    false,
  );
  assert.equal(refused.error?.code, 'forbidden');
  assert.equal(f.fake.calls.length, 0, 'aucune consigne ne part vers Home Assistant');
});

test('un appareil qui remonte son état en différé est quand même confirmé', async (t) => {
  const f = await fixture(t);
  f.select();
  f.fake.options.applyDelayMs = 600;
  const started = Date.now();
  const result = await f.home.run(command('light.salon', 'turn_on', 40), signal());
  assert.equal(result.result?.confirmed, true, result.summary);
  assert.match(result.summary, /confirmé par Home Assistant/);
  assert.ok(Date.now() - started >= 500);
});

test('la voix peut piloter trois cibles explicites en un appel, sans élargir la sélection', async (t) => {
  const f = await fixture(t);
  const ids = ['light.salon', 'switch.bureau', 'light.default'];
  f.select(ids);
  const control = f.home.tools()[0]!;
  assert.match(JSON.stringify(control.parameters), /additionalEntityIds/);
  for (const extra of [
    ['light.cachee'],
    ['light.salon'],
    ['light.default', 'light.default'],
    [],
    ['lock.porte'],
    'all',
  ]) {
    const result = await f.home.run({ ...command(), additionalEntityIds: extra }, signal());
    assert.equal(result.status, 'failed');
  }
  const group = { ...command(), additionalEntityIds: ids.slice(1) };
  assert.equal((await f.home.run({ ...group, brightnessPct: 20 }, signal())).status, 'failed');
  assert.equal((await f.home.runManual(group, signal())).status, 'failed');
  assert.equal(f.fake.calls.length, 0);
  const result = await f.home.run(group, signal());
  assert.equal(result.status, 'succeeded');
  assert.equal(result.result?.confirmed, true);
  assert.deepEqual(f.fake.calls.map((call) => call.body.entity_id).sort(), [...ids].sort());
  assert.ok(f.fake.calls.every((call) => call.path.endsWith('/turn_on')));
  const single = await f.home.run(
    { ...command('light.salon', 'turn_off'), additionalEntityIds: null },
    signal(),
  );
  assert.equal(single.result?.confirmed, true);
  assert.equal(f.fake.calls.length, 4);
});

test('le bilan de groupe distingue la transmission de la confirmation de chaque appareil', async (t) => {
  const f = await fixture(t, 10);
  f.select();
  f.fake.options.apply = false;
  f.fake.states.get('light.salon')!.state = 'on';
  const result = await f.home.run(
    { ...command(), additionalEntityIds: ['switch.bureau'] },
    signal(),
  );
  assert.equal(result.status, 'unknown');
  assert.equal(result.result?.accepted, true);
  assert.equal(result.result?.confirmed, false);
  assert.deepEqual(
    (result.result?.devices as { confirmed: boolean }[]).map((d) => d.confirmed),
    [true, false],
  );
  assert.equal(f.fake.calls.length, 2);
});

test('un accusé HTTP ne devient jamais une confirmation fictive', async (t) => {
  const f = await fixture(t);
  f.select();
  f.fake.options.apply = false;
  const result = await f.home.run(command(), signal());
  assert.equal(result.result?.accepted, true);
  assert.equal(result.result?.confirmed, false);
  assert.equal(result.status, 'unknown');
  assert.match(result.summary, /non confirmé/);
  f.fake.options.serviceStatus = 500;
  const failed = await f.home.run(command(), signal());
  assert.equal(failed.status, 'unknown');
  assert.equal(f.fake.calls.length, 2);
});

test('état indisponible, réponse malformée et session annulée ne déclenchent aucune commande', async (t) => {
  const f = await fixture(t);
  f.select();
  f.fake.states.get('light.salon')!.state = 'unavailable';
  assert.equal((await f.home.run(command(), signal())).status, 'failed');
  f.fake.options.malformed = true;
  assert.equal((await f.home.run(command(), signal())).error?.code, 'malformed');
  const abort = new AbortController();
  abort.abort();
  assert.equal((await f.home.run(command(), abort.signal)).status, 'cancelled');
  assert.equal(f.fake.calls.length, 0);
});

test('une révocation pendant la lecture empêche l’envoi et une révision périmée est refusée', async (t) => {
  const f = await fixture(t);
  f.select();
  f.fake.options.holdRead = true;
  const running = f.home.run(command(), signal());
  await delay(30);
  const oldRevision = f.home.view().revision;
  f.select([], false);
  f.fake.releaseRead();
  assert.equal((await running).status, 'cancelled');
  assert.equal(f.fake.calls.length, 0);
  assert.throws(() => f.home.select({ selected: [], revision: oldRevision }), /actualisez/);
  assert.throws(() => f.home.setAccess({ enabled: true, revision: oldRevision }), /actualisez/);
});

test('l’import Assist respecte les refus explicites et les défauts sans changer les autorisations', async (t) => {
  const f = await fixture(t);
  const result = await f.home.assistSelection();
  assert.deepEqual(result.selected.sort(), ['light.default', 'light.salon']);
  assert.deepEqual(f.home.view().selected, []);
  f.fake.options.assistDenied = true;
  await assert.rejects(f.home.assistSelection(), /Droits/);
  assert.ok(!JSON.stringify(f.home.view()).includes(f.fake.token));
});

test('événements WebSocket, suppression et reconnexion resynchronisent le catalogue', async (t) => {
  const f = await fixture(t);
  f.select();
  f.fake.states.set('light.salon', haState('light.salon', 'on', true));
  f.fake.emit(f.fake.states.get('light.salon')!);
  await until(() => f.home.view().entities.find((e) => e.id === 'light.salon')?.state === 'on');
  f.fake.states.delete('switch.bureau');
  f.fake.emit(null, 'switch.bureau');
  await until(() => !f.home.view().entities.some((e) => e.id === 'switch.bureau'));
  f.fake.drop();
  await until(() => !f.home.view().connected);
  f.fake.states.get('light.salon')!.state = 'off';
  await until(() => f.home.view().connected);
  assert.equal(f.home.view().entities.find((e) => e.id === 'light.salon')?.state, 'off');
});

test('une nouvelle adresse exige son propre jeton et efface les autorisations précédentes', async (t) => {
  const f = await fixture(t);
  f.select();
  const second = await fakeHomeAssistant();
  t.after(() => second.close());
  await assert.rejects(
    f.home.configure({ url: second.url, revision: f.home.view().revision }),
    /nouveau jeton/,
  );
  await assert.rejects(
    f.home.configure({ url: f.fake.url, token: 'bad-token', revision: f.home.view().revision }),
    /refusé/,
  );
  assert.equal(f.home.view().enabled, true);
  await f.home.configure({
    url: second.url,
    token: second.token,
    revision: f.home.view().revision,
  });
  assert.deepEqual(f.home.view().selected, []);
  assert.equal(f.home.view().enabled, false);
  f.home.disconnect(f.home.view().revision);
  assert.equal(f.repository.get().token, '');
  assert.equal(f.home.view().connected, false);
});

test('normalisation ne propose jamais une luminosité pour un interrupteur ou une lampe on/off', () => {
  assert.equal(normalizeEntity(haState('switch.bureau', 'on', true))?.brightness, false);
  assert.equal(normalizeEntity(haState('light.simple'))?.brightness, false);
  // Les automatisations restent hors de portée : seuls les scripts et scènes se déclenchent.
  assert.equal(normalizeEntity(haState('automation.reveil')), null);
});

test('un capteur texte est lu jusqu’à 255 caractères, et une coupe se voit (#74)', () => {
  const log = 'Arrivée Eric ; départ Aline ; '.repeat(8).trim();
  assert.ok(log.length > 80 && log.length <= 255);
  assert.equal(normalizeEntity(haState('sensor.passages', log))?.state, log);
  const long = 'x'.repeat(300);
  const state = normalizeEntity(haState('sensor.passages', long))?.state ?? '';
  assert.equal(state.length, 255);
  assert.ok(state.endsWith('…'));
  assert.equal(clipped('court', 80), 'court');
});

test('les commandes administrateur sont indépendantes de Luna sans étendre ses autorisations', async (t) => {
  const f = await fixture(t);
  assert.equal(f.home.view().enabled, false);
  const manual = await f.home.runManual(command('switch.bureau'), signal());
  assert.equal(manual.result?.confirmed, true);
  assert.deepEqual(f.home.view().selected, []);
  assert.deepEqual(f.home.tools(), []);
  assert.equal((await f.home.run(command('switch.bureau'), signal())).error?.code, 'forbidden');
  f.select(['light.salon']);
  assert.equal(
    (await f.home.runManual(command('switch.bureau', 'turn_off'), signal())).result?.confirmed,
    true,
  );
  assert.equal((await f.home.run(command('switch.bureau'), signal())).error?.code, 'forbidden');
  assert.equal(
    (await f.home.run({ ...command('switch.bureau'), actor: 'admin' }, signal())).error?.code,
    'invalid_params',
  );
  assert.equal(
    (await f.home.runManual(command('switch.inconnu'), signal())).error?.code,
    'forbidden',
  );
  assert.equal(
    (await f.home.runManual(command('lock.porte'), signal())).error?.code,
    'invalid_params',
  );
  assert.equal(f.fake.calls.length, 2);
});

test('capteurs : lecture seule, échéance et durée calculées par le serveur, jamais de commande', async (t) => {
  const f = await fixture(t);
  const sensor = (id: string, state: string, attributes: Record<string, unknown>) =>
    ({
      ...haState(id, state),
      attributes: { friendly_name: id, ...attributes },
    }) as unknown as ReturnType<typeof haState>;
  const now = Date.now();
  const states = [
    sensor('timer.four', 'active', {
      duration: '0:20:00',
      finishes_at: new Date(now + 12.5 * 60_000).toISOString(),
    }),
    sensor('sensor.lave_linge_fin', new Date(now + 45 * 60_000).toISOString(), {
      device_class: 'timestamp',
    }),
    sensor('sensor.lave_linge_restant', '23', { unit_of_measurement: 'min' }),
    sensor('sensor.salon_temperature', '21.5', {
      unit_of_measurement: '°C',
      device_class: 'temperature',
    }),
    sensor('sensor.cave', 'unavailable', {}),
  ];
  for (const state of states) {
    f.fake.states.set(state.entity_id, state);
    f.fake.emit(state);
  }
  await until(() => f.home.view().entities.length === 11);
  f.select([
    'light.salon',
    'timer.four',
    'sensor.lave_linge_fin',
    'sensor.lave_linge_restant',
    'sensor.salon_temperature',
    'sensor.cave',
  ]);
  const tools = f.home.tools();
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ['home_assistant__control', 'home_assistant__read'],
  );
  assert.ok(!JSON.stringify(tools[0]).includes('timer.four'));
  assert.ok(JSON.stringify(tools[1]).includes('sensor.lave_linge_fin'));
  assert.ok(!JSON.stringify(tools[1]).includes('light.salon'));
  const read = (entityId: string) => f.home.run({ entityId }, signal(), 'home_assistant__read');

  const timer = await read('timer.four');
  assert.equal(timer.status, 'succeeded');
  const timerResult = timer.result as { remainingMinutes: number; endsAtLocal: string };
  assert.ok([12, 13].includes(timerResult.remainingMinutes));
  assert.match(timerResult.endsAtLocal, /^\d{2}:\d{2}$/u);
  assert.match(timer.summary, /Fin prévue à \d{2}:\d{2}, dans 1[23] min\./u);

  const end = (await read('sensor.lave_linge_fin')).result as { remainingMinutes: number };
  assert.ok([44, 45].includes(end.remainingMinutes));
  const remaining = (await read('sensor.lave_linge_restant')).result as {
    durationMinutes: number;
    remainingMinutes: number | null;
  };
  assert.equal(remaining.durationMinutes, 23);
  assert.equal(remaining.remainingMinutes, null);
  const temperature = await read('sensor.salon_temperature');
  assert.equal(temperature.status, 'succeeded');
  assert.deepEqual(
    (temperature.result as { entity: { state: string; unit: string } }).entity.state,
    '21.5',
  );
  assert.equal((temperature.result as { entity: { unit: string } }).entity.unit, '°C');
  assert.equal((await read('sensor.cave')).error?.code, 'unavailable');

  // Lire une lumière, un capteur non autorisé ou commander un capteur : refusé.
  assert.equal((await read('light.salon')).error?.code, 'forbidden');
  assert.equal((await read('lock.porte')).error?.code, 'forbidden');
  const command = await f.home.run(
    { entityId: 'timer.four', action: 'turn_off', brightnessPct: null },
    signal(),
  );
  assert.equal(command.error?.code, 'invalid_params');
  assert.equal(f.fake.calls.length, 0);
});

test('import Assist : règles d’exposition par défaut de Home Assistant et plafond de 100 entités', async (t) => {
  const f = await fixture(t);
  const sensor = (id: string, deviceClass: string | null) =>
    ({
      ...haState(id, '1'),
      attributes: { friendly_name: id, ...(deviceClass ? { device_class: deviceClass } : {}) },
    }) as unknown as ReturnType<typeof haState>;
  const added = [
    sensor('sensor.salon_temperature', 'temperature'),
    sensor('sensor.compteur_puissance', 'power'),
    sensor('binary_sensor.porte_entree', 'door'),
    sensor('binary_sensor.batterie_faible', 'battery'),
  ];
  for (const state of added) {
    f.fake.states.set(state.entity_id, state);
    f.fake.emit(state);
    f.fake.registry.push({ entity_id: state.entity_id, options: {} });
  }
  // Ventilateurs et scènes : exposés par défaut, donc précochés ; scripts et modes : non.
  for (const id of ['fan.salon', 'scene.soiree', 'script.reveil', 'input_boolean.mode_nuit']) {
    const state = haState(id, id.startsWith('scene.') ? new Date().toISOString() : 'off');
    f.fake.states.set(id, state);
    f.fake.emit(state);
    f.fake.registry.push({ entity_id: id, options: {} });
  }
  f.fake.registry.push({ entity_id: 'lock.porte', options: {} });
  await until(() => f.home.view().entities.length === 14);
  let result = await f.home.assistSelection();
  // Expositions explicites, puis domaines et classes exposés par défaut par Home Assistant.
  assert.deepEqual(
    new Set(result.selected),
    new Set([
      'light.salon',
      'light.default',
      'sensor.salon_temperature',
      'binary_sensor.porte_entree',
      'fan.salon',
      'scene.soiree',
    ]),
  );

  // Un grand catalogue : au plus 100 entités, les expositions explicites d’abord.
  for (let index = 0; index < 120; index++) {
    const state = haState('switch.prise_' + index);
    f.fake.states.set(state.entity_id, state);
    f.fake.emit(state);
    f.fake.registry.push({ entity_id: state.entity_id, options: {} });
  }
  await until(() => f.home.view().entities.length === 134);
  result = await f.home.assistSelection();
  assert.equal(result.selected.length, 100);
  assert.equal(result.selected[0], 'light.salon');
  assert.match(result.warning ?? '', /seules les 100 premières/);
  f.select(result.selected);
  assert.equal(f.home.view().selected.length, 100);
});

test('réservé aux personnes reconnues : outils masqués, appels refusés et réglage conservé', async (t) => {
  const f = await fixture(t);
  f.select(['light.salon', 'lock.porte']);
  // Comportement historique : ouvert à toute conversation.
  assert.equal(f.home.view().knownPeopleOnly, false);
  assert.equal(f.home.tools(false).length, 2);
  f.home.setAccess({ knownPeopleOnly: true, revision: f.home.view().revision });
  assert.equal(f.home.view().knownPeopleOnly, true);
  assert.deepEqual(f.home.tools(false), []);
  assert.deepEqual(
    f.home.tools(true).map((tool) => tool.name),
    ['home_assistant__control', 'home_assistant__read'],
  );

  const calls = f.fake.calls.length;
  const command_ = await f.home.run(command(), signal(), 'home_assistant__control', false);
  assert.equal(command_.status, 'failed');
  assert.equal(command_.error?.code, 'forbidden');
  const lock = await f.home.run(
    { entityId: 'lock.porte' },
    signal(),
    'home_assistant__read',
    false,
  );
  assert.equal(lock.error?.code, 'forbidden');
  assert.equal(f.fake.calls.length, calls, 'aucune commande ne part vers Home Assistant');
  assert.equal(
    (await f.home.run(command(), signal(), 'home_assistant__control', true)).status,
    'succeeded',
  );

  const restored = new HomeAssistant(f.repository, createHttpClient());
  assert.equal(restored.view().knownPeopleOnly, true);
  restored.dispose();
  // Enregistrer la sélection ne touche pas à la règle d’accès.
  f.home.select({ selected: ['light.salon'], revision: f.home.view().revision });
  assert.equal(f.home.view().knownPeopleOnly, true);
  f.home.disconnect(f.home.view().revision);
  assert.equal(f.home.view().knownPeopleOnly, true);
});

test('la sélection et les autorisations s’enregistrent séparément', async (t) => {
  const f = await fixture(t);
  f.home.select({ selected: ['light.salon'], revision: f.home.view().revision });
  assert.deepEqual(f.home.view().selected, ['light.salon']);
  assert.equal(f.home.view().enabled, false, 'la sélection n’active rien');
  assert.deepEqual(f.home.tools(), []);
  f.home.setAccess({ enabled: true, revision: f.home.view().revision });
  assert.equal(f.home.view().enabled, true);
  assert.equal(f.home.view().knownPeopleOnly, false);
  assert.deepEqual(f.home.view().selected, ['light.salon'], 'l’autorisation garde la sélection');
  assert.deepEqual(
    f.home.tools().map((tool) => tool.name),
    ['home_assistant__control'],
  );
  f.home.setAccess({ knownPeopleOnly: true, revision: f.home.view().revision });
  assert.equal(f.home.view().enabled, true, 'chaque réglage ne change que lui-même');
  assert.equal(f.home.view().knownPeopleOnly, true);
  assert.equal(f.repository.get().knownPeopleOnly, true);
});

test('adresse injoignable et coupure en cours d’utilisation ont chacune leur message', async (t) => {
  const db = openDatabase(':memory:');
  const home = new HomeAssistant(new HomeAssistantRepository(db), createHttpClient());
  const fake = await fakeHomeAssistant();
  let closed = false;
  t.after(async () => {
    home.dispose();
    db.close();
    if (!closed) await fake.close();
  });
  // Un port libéré : rien n’y répond.
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port;
  probe.close();
  await once(probe, 'close');
  await assert.rejects(
    home.configure({ url: 'http://127.0.0.1:' + port, token: 'jeton', revision: 0 }),
    (error: Error) => error.message === HOME_ASSISTANT_UNREACHABLE,
  );
  assert.match(HOME_ASSISTANT_UNREACHABLE, /http:\/\/homeassistant\.local:8123/);
  await home.configure({ url: fake.url, token: fake.token, revision: 0 });
  assert.equal(home.view().connected, true);
  await fake.close();
  closed = true;
  await until(() => !home.view().connected);
  assert.equal(home.view().error, HOME_ASSISTANT_CUT);
  // Les nouveaux essais échouent aussi, sans mettre l’adresse en cause.
  await delay(1_300);
  assert.equal(home.view().error, HOME_ASSISTANT_CUT);
});

test('liaison coupée pendant la lecture des alias : jamais « connecté » sans liaison', async (t) => {
  const { fake, home, select } = await fixture(t);
  select();
  fake.options.cutOnAliases = true;
  await home.refresh();
  assert.equal(home.view().connected, false);
  assert.ok(home.view().error);
  // La reprise automatique la retrouve, sans que personne n’intervienne.
  fake.options.cutOnAliases = false;
  await until(() => home.view().connected);
  assert.equal(home.view().error, null);
});

test('gestes satellite : lampes sélectionnées sans identité, protection vocale et révocation conservées', async (t) => {
  const f = await fixture(t);
  f.select();
  f.home.setAccess({ knownPeopleOnly: true, revision: f.home.view().revision });
  const voice = await f.home.run(command(), signal(), 'home_assistant__control', false);
  assert.equal(voice.status, 'failed');
  assert.equal(f.fake.calls.length, 0);
  const gesture = await f.home.runSatelliteGesture(command(), signal());
  assert.equal(gesture.result?.confirmed, true);
  assert.equal(f.home.view().knownPeopleOnly, true);
  const count = f.fake.calls.length;
  for (const args of [
    command('light.cachee'),
    command('lock.door'),
    command('cover.office', 'open_cover'),
    command('light.salon', 'toggle'),
    command('light.salon', 'turn_on', 50),
  ]) {
    assert.equal((await f.home.runSatelliteGesture(args, signal())).status, 'failed');
  }
  assert.equal(f.fake.calls.length, count);
  f.home.setAccess({ enabled: false, revision: f.home.view().revision });
  assert.equal((await f.home.runSatelliteGesture(command(), signal())).status, 'failed');
  assert.equal(f.fake.calls.length, count);
});

test('l’heure de fin lue à un capteur suit le fuseau du foyer', () => {
  const entity: Parameters<typeof sensorReading>[0] = {
    id: 'sensor.lave_linge_fin',
    name: 'Fin du lave-linge',
    aliases: [],
    domain: 'sensor',
    state: '2026-01-15T12:00:00.000Z',
    brightness: false,
    brightnessPct: null,
    observedAt: null,
    deviceClass: 'timestamp',
  };
  const now = Date.parse('2026-01-15T11:30:00.000Z');
  // Sans réglage, le fuseau de Paris ; sinon celui du foyer (CORNELIUS_TIMEZONE).
  assert.equal(sensorReading(entity, now).endsAtLocal, '13:00');
  const montreal = sensorReading(entity, now, 'America/Montreal');
  assert.equal(montreal.endsAtLocal, '07:00');
  assert.equal(montreal.remainingMinutes, 30);
});

test('media_player : lecture de l’état, commandes, volume, source et garde-fous', async (t) => {
  const f = await fixture(t);
  const base = haState('media_player.spotify', 'paused');
  const player: ReturnType<typeof haState> & { attributes: Record<string, unknown> } = {
    ...base,
    attributes: {
      ...base.attributes,
      friendly_name: 'Spotify Salon',
      media_title: 'Harder, Better, Faster, Stronger',
      entity_picture: '/api/media_player_proxy/media_player.spotify?token=secret_picture',
      media_artist: 'Daft Punk',
      media_album_name: 'Discovery',
      volume_level: 0.35,
      is_volume_muted: false,
      shuffle: false,
      source: 'Salon',
      source_list: ['Salon', 'Cuisine', 'Chambre'],
    },
  };
  f.fake.states.set(player.entity_id, player);
  f.fake.emit(player);
  await until(() => f.home.view().entities.some((e) => e.id === 'media_player.spotify'));

  const catalogPlayer = f.home.view().entities.find((e) => e.id === 'media_player.spotify');
  assert.deepEqual(catalogPlayer?.sourceList, ['Salon', 'Cuisine', 'Chambre']);
  assert.ok(!f.home.tools().some((entry) => entry.name === 'home_assistant__media'));

  const denied = await f.home.run(
    { entityId: 'media_player.spotify', action: 'play', volumePct: null, source: null },
    signal(),
    'home_assistant__media',
  );
  assert.equal(denied.status, 'failed');
  assert.equal(denied.error?.code, 'forbidden');
  assert.equal(f.fake.calls.length, 0);

  f.select(['media_player.spotify']);
  const toolNames = f.home.tools().map((entry) => entry.name);
  assert.ok(toolNames.includes('home_assistant__read'));
  assert.ok(toolNames.includes('home_assistant__media'));
  assert.ok(!JSON.stringify(f.home.tools()).includes('Cuisine'));

  const read = await f.home.run(
    { entityId: 'media_player.spotify' },
    signal(),
    'home_assistant__read',
  );
  assert.equal(read.status, 'succeeded');
  const readEntity = read.result?.entity as {
    domain?: string;
    hasPicture?: boolean;
    attributes?: Record<string, unknown>;
    sourceList?: string[];
  };
  assert.equal(readEntity.domain, 'media_player');
  assert.equal(readEntity.hasPicture, true);
  assert.ok(!JSON.stringify([read, f.home.view(), f.home.tools()]).includes('secret_picture'));
  assert.equal(readEntity.attributes?.media_title, 'Harder, Better, Faster, Stronger');
  assert.equal(readEntity.attributes?.media_artist, 'Daft Punk');
  assert.deepEqual(readEntity.sourceList, ['Salon', 'Cuisine', 'Chambre']);

  const playRes = await f.home.run(
    { entityId: 'media_player.spotify', action: 'play', volumePct: null, source: null },
    signal(),
    'home_assistant__media',
  );
  assert.equal(playRes.status, 'succeeded');
  assert.equal(playRes.result?.confirmed, true);
  assert.equal(f.fake.calls.at(-1)?.path, '/api/services/media_player/media_play');

  const volRes = await f.home.run(
    { entityId: 'media_player.spotify', action: 'volume_set', volumePct: 60, source: null },
    signal(),
    'home_assistant__media',
  );
  assert.equal(volRes.status, 'succeeded');
  assert.equal(volRes.result?.confirmed, true);
  assert.equal(f.fake.calls.at(-1)?.path, '/api/services/media_player/volume_set');
  assert.equal(f.fake.calls.at(-1)?.body.volume_level, 0.6);

  const srcRes = await f.home.run(
    {
      entityId: 'media_player.spotify',
      action: 'select_source',
      volumePct: null,
      source: 'cuisine',
    },
    signal(),
    'home_assistant__media',
  );
  assert.equal(srcRes.status, 'succeeded');
  assert.equal(srcRes.result?.confirmed, true);
  assert.equal(f.fake.calls.at(-1)?.body.source, 'Cuisine');

  f.home.setAccess({ knownPeopleOnly: true, revision: f.home.view().revision });
  assert.deepEqual(f.home.tools(false), []);
  const unauth = await f.home.run(
    { entityId: 'media_player.spotify', action: 'pause', volumePct: null, source: null },
    signal(),
    'home_assistant__media',
    false,
  );
  assert.equal(unauth.status, 'failed');
  assert.equal(unauth.error?.code, 'forbidden');
  assert.equal(f.fake.calls.length, 3);

  f.home.setAccess({ knownPeopleOnly: false, revision: f.home.view().revision });
  f.fake.states.set('media_player.spotify', {
    ...player,
    attributes: {
      ...player.attributes,
      source_list: ['Salon principal', 'Enceinte salon TV', 'Cuisine'],
    } as unknown as typeof base.attributes,
  });
  await f.home.refresh();
  const callsBeforeAmbig = f.fake.calls.length;
  const ambigRes = await f.home.run(
    {
      entityId: 'media_player.spotify',
      action: 'select_source',
      volumePct: null,
      source: 'salon',
    },
    signal(),
    'home_assistant__media',
  );
  assert.equal(ambigRes.status, 'failed');
  assert.equal(ambigRes.error?.code, 'invalid_params');
  assert.deepEqual(ambigRes.result?.availableSources, ['Salon principal', 'Enceinte salon TV']);
  assert.equal(f.fake.calls.length, callsBeforeAmbig);

  f.fake.states.set('media_player.spotify', {
    ...player,
    attributes: {
      media_title: 'Test',
    } as unknown as typeof base.attributes,
  });
  await f.home.refresh();
  const callsBeforeEmpty = f.fake.calls.length;
  const emptySrcRes = await f.home.run(
    {
      entityId: 'media_player.spotify',
      action: 'select_source',
      volumePct: null,
      source: 'Salon',
    },
    signal(),
    'home_assistant__media',
  );
  assert.equal(emptySrcRes.status, 'failed');
  assert.equal(emptySrcRes.error?.code, 'invalid_params');
  assert.equal(f.fake.calls.length, callsBeforeEmpty);

  f.fake.states.set('media_player.spotify', {
    ...player,
    attributes: {
      ...player.attributes,
      source_list: ['Entrée', 'Entree', 'Salon'],
    } as unknown as typeof base.attributes,
  });
  await f.home.refresh();
  const callsBeforeAccent = f.fake.calls.length;
  const accentRes = await f.home.run(
    {
      entityId: 'media_player.spotify',
      action: 'select_source',
      volumePct: null,
      source: 'entrée',
    },
    signal(),
    'home_assistant__media',
  );
  assert.equal(accentRes.status, 'failed');
  assert.equal(accentRes.error?.code, 'invalid_params');
  assert.deepEqual(accentRes.result?.availableSources, ['Entrée', 'Entree']);
  assert.equal(f.fake.calls.length, callsBeforeAccent);
});

async function mediaFixture(t: TestContext) {
  const f = await fixture(t, 0);
  const player = haState('media_player.salon', 'playing');
  const attrs: Record<string, unknown> = player.attributes;
  Object.assign(attrs, { volume_level: 0.4, media_track: 1, media_title: 'Titre A' });
  f.fake.states.set(player.entity_id, player);
  f.fake.emit(player);
  await until(() => f.home.view().entities.some((e) => e.id === player.entity_id));
  f.select([player.entity_id]);
  const run = (action: string, extra: Record<string, unknown> = {}) =>
    f.home.run(
      { entityId: player.entity_id, action, volumePct: null, source: null, ...extra },
      signal(),
      'home_assistant__media',
    );
  return { ...f, player, attrs, run };
}

test('media_player : services, paramètres et confirmation sur le changement attendu', async (t) => {
  const { fake, run, player } = await mediaFixture(t);
  const cases: [string, string, Record<string, unknown>?][] = [
    ['pause', 'media_pause'],
    ['toggle', 'media_play_pause'],
    ['next', 'media_next_track'],
    ['previous', 'media_previous_track'],
    ['volume_up', 'volume_up'],
    ['volume_down', 'volume_down'],
    ['mute', 'volume_mute', { is_volume_muted: true }],
    ['unmute', 'volume_mute', { is_volume_muted: false }],
    ['shuffle_on', 'shuffle_set', { shuffle: true }],
    ['shuffle_off', 'shuffle_set', { shuffle: false }],
    ['stop', 'media_stop'],
  ];
  for (const [action, service, parameters] of cases) {
    const response = await run(action);
    assert.equal(response.result?.confirmed, true, action);
    assert.deepEqual(fake.calls.at(-1), {
      path: '/api/services/media_player/' + service,
      body: { entity_id: player.entity_id, ...parameters },
    });
  }
  assert.equal(fake.calls.length, cases.length);
});

test('media_player : une enceinte qui se met en pause une fois arrêtée est bien arrêtée', async (t) => {
  const { fake, run } = await mediaFixture(t);
  fake.options.stopsPaused = true;
  const response = await run('stop');
  assert.equal(response.result?.confirmed, true);
});

test('media_player : un horodatage différent ne confirme ni la piste ni le volume', async (t) => {
  const { fake, player, run } = await mediaFixture(t);
  fake.options.mediaTimestampOnly = true;
  for (const action of ['next', 'previous', 'volume_up', 'volume_down']) {
    player.last_updated = '2020-01-01T00:00:00.000Z';
    const response = await run(action);
    assert.equal(response.result?.accepted, true, action);
    assert.equal(response.result?.confirmed, false, action);
  }
  assert.equal(fake.calls.length, 4);
});

test('media_player : seules les sources réelles et non ambiguës de la liste à jour passent', async (t) => {
  const { fake, attrs, run } = await mediaFixture(t);
  const select = (source: string) => run('select_source', { source });
  attrs.source_list = ['🎧', 'Salon', 'Chambre', 'A'.repeat(81)];
  for (const name of ['Inconnue', 'Salon 2', 'Cham', 'A'.repeat(79) + '…']) {
    const failure = await select(name);
    assert.equal(failure.error?.code, 'invalid_params', name);
  }
  attrs.source_list = ['Entrée', ...Array(29).fill('Cuisine'), 'Entree'];
  const ambiguous = await select('entrée');
  assert.equal(ambiguous.error?.code, 'invalid_params');
  assert.deepEqual(ambiguous.result?.availableSources, ['Entrée', 'Entree']);
  assert.equal(fake.calls.length, 0);
  attrs.source_list = ['Salon', 'Enceinte salon', 'Enceinte Bureau'];
  assert.equal((await select('salon')).result?.confirmed, true);
  assert.equal(fake.calls.at(-1)?.body.source, 'Salon');
  assert.equal((await select('bureau')).result?.confirmed, true);
  assert.equal(fake.calls.at(-1)?.body.source, 'Enceinte Bureau');
});

test('media_player : pas de commande libre, de paramètre superflu ni d’envoi après révocation', async (t) => {
  const { fake, player, run, select } = await mediaFixture(t);
  for (const [command, args] of [
    ['play_media', { source: 'https://example.org/' }],
    ['play', { volumePct: 10 }],
    ['volume_set', { volumePct: 101 }],
    ['volume_set', { volumePct: 20, source: 'Salon' }],
    ['volume_set', {}],
    ['select_source', { source: '  ' }],
    ['stop', { entityId: 'switch.bureau' }],
  ] as const) {
    assert.equal((await run(command, args)).error?.code, 'invalid_params', command);
  }
  player.state = 'unavailable';
  assert.equal((await run('play')).error?.code, 'unavailable');
  player.state = 'paused';
  fake.options.holdRead = true;
  const running = run('play');
  await until(fake.reading);
  select([], false);
  fake.releaseRead();
  assert.equal((await running).status, 'cancelled');
  assert.equal(fake.calls.length, 0);
});

test('pochette du lecteur coché, sans requête pour un autre appareil ou un profil non autorisé', async (t) => {
  const { home, fake, select, player, attrs } = await mediaFixture(t);
  const id = player.entity_id;
  const path = '/api/media_player_proxy/' + id + '?token=secret_picture';
  attrs.entity_picture = path;
  select(['light.salon']);
  assert.equal(await home.mediaPicture(id, signal()), null);
  assert.equal(await home.mediaPicture('light.salon', signal()), null);
  select([id]);
  home.setAccess({ knownPeopleOnly: true, revision: home.view().revision });
  assert.equal(await home.mediaPicture(id, signal()), null);
  assert.deepEqual(fake.reads, []);
  assert.deepEqual(fake.picture.requests, []);
  const picture = await home.mediaPicture(id, signal(), true);
  assert.deepEqual(picture, { contentType: 'image/jpeg', buffer: fake.picture.body });
  assert.deepEqual(fake.picture.requests, [path]);
});

test('pochette : contrôle des adresses, redirections, formats et taille réelle', async (t) => {
  const { home, fake, player, attrs } = await mediaFixture(t);
  const read = () => home.mediaPicture(player.entity_id, signal());
  for (const address of [
    'https://127.0.0.1/',
    'https://localhost/admin.jpg',
    'http://example.com',
    '//localhost/cover',
    '',
  ]) {
    attrs.entity_picture = address;
    assert.equal(await read(), null);
  }
  assert.deepEqual(fake.picture.requests, []);
  attrs.entity_picture = '/api/media_player_proxy/' + player.entity_id;
  fake.picture.redirect = fake.url + '/api/media_player_proxy/other';
  assert.equal(await read(), null);
  assert.deepEqual(fake.picture.requests, [attrs.entity_picture]);
  fake.picture.redirect = '';
  for (const type of ['text/html', 'image/svg+xml', 'image/']) {
    fake.picture.type = type;
    assert.equal(await read(), null);
  }
  fake.picture.type = 'image/png';
  fake.picture.body = Buffer.alloc(2 * 1024 * 1024 + 1);
  assert.equal(await read(), null);
});

test('après un script, seule la nouvelle lecture est affichée et la révocation annule l’attente', async (t) => {
  const { home, player, select } = await mediaFixture(t);
  const stale = home.activeMediaPlayer(signal(), true, Date.parse(player.last_updated) + 1);
  const fresh = home.activeMediaPlayer(signal(), true, Date.parse(player.last_updated));
  assert.equal(await stale, null);
  assert.equal((await fresh)?.id, player.entity_id);
  const pending = home.activeMediaPlayer(signal(), true, Date.parse(player.last_updated));
  select([], false);
  assert.equal(await pending, null);
});
