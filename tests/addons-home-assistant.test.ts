import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import {
  AddonCollectError,
  declaresHomeAssistant,
  homeAssistantEntitiesOf,
  type AddonDefinition,
} from '../shared/addons.js';
import { createTestModule } from '../server/addons/testing.js';
import { validateAddonDefinition } from '../server/addons/registry.js';
import { HomeAssistant } from '../server/home-assistant.js';
import { HomeAssistantRepository } from '../server/home-assistant-store.js';
import { createHttpClient } from '../server/addons/http.js';
import { openDatabase } from '../server/storage.js';
import { fakeHomeAssistant, haState } from './helpers/home-assistant.js';

// Lecture de Home Assistant par un module, sans jeton (#90).

const configSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['principal', 'autres'],
  properties: {
    principal: { type: 'string', format: 'home-assistant-entity', title: 'Capteur' },
    autres: {
      type: 'array',
      maxItems: 5,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['entite'],
        properties: { entite: { type: 'string', format: 'home-assistant-entity' } },
      },
    },
    // Une entité tapée dans un champ ordinaire n'ouvre aucun droit.
    note: { type: 'string', maxLength: 100 },
  },
};

type Config = { principal: string; autres: { entite: string }[]; note?: string };
type Data = { valeurs: string[] };

function moduleQuiLit(lire: (config: Config) => string[]): AddonDefinition<Config, Data> {
  return {
    id: 'lecteur',
    apiVersion: 1,
    version: '1.0.0',
    sourceLabel: 'Lecteur',
    configVersion: 1,
    configSchema,
    configDefaults: { principal: 'sensor.salon', autres: [] },
    dataSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['valeurs'],
      properties: { valeurs: { type: 'array', items: { type: 'string' } } },
    },
    dataVersion: 1,
    freshMs: 30_000,
    tools: [
      {
        name: 'read',
        description: 'Lire les capteurs choisis. Utiliser pour « que disent les capteurs ? ».',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['instanceRef'],
          properties: { instanceRef: { type: ['string', 'null'] } },
        },
      },
    ],
    async collect(context) {
      if (!context.homeAssistant) throw new AddonCollectError('unavailable', 'Pas de lecteur.');
      const valeurs: string[] = [];
      for (const id of lire(context.config)) {
        const entity = await context.homeAssistant.state(id);
        valeurs.push(
          entity ? `${entity.name}=${entity.state}${entity.unit ?? ''}` : `${id}=absent`,
        );
      }
      return { data: { valeurs }, source: { provider: 'home-assistant', sourceId: 'cornelius' } };
    },
    present: (snapshot) => ({
      title: 'Lecteur',
      primaryValue: snapshot.data?.valeurs.join(', ') ?? '',
      subtitle: null,
      description: null,
      summary: snapshot.data?.valeurs.join(', ') ?? '',
      items: [],
      sources: ['lecteur'],
    }),
  };
}

const maison = {
  'sensor.salon': { name: 'Salon', state: '21.5', unit: '°C', deviceClass: 'temperature' },
  'sensor.cave': { name: 'Cave', state: '12', unit: '°C' },
  'sensor.batterie': { name: 'Batterie', state: '85', unit: '%' },
};

test('le module lit les entités choisies dans sa source, par la connexion de Cornelius', async (t) => {
  const f = createTestModule(
    t,
    moduleQuiLit((config) => [config.principal, ...config.autres.map((row) => row.entite)]),
    { config: { autres: [{ entite: 'sensor.cave' }] }, homeAssistant: maison },
  );
  const outcome = await f.read();
  assert.equal(outcome.ok, true);
  assert.deepEqual(f.contract(outcome), []);
  assert.deepEqual(outcome.ok && outcome.snapshot.data, { valeurs: ['Salon=21.5°C', 'Cave=12°C'] });
  assert.deepEqual(f.entityReads, ['sensor.salon', 'sensor.cave']);
  // Aucun appel réseau du module, et donc aucun jeton.
  assert.deepEqual(f.calls, []);
});

test('une entité non choisie dans la source est refusée, même cochée dans Cornelius', async (t) => {
  const f = createTestModule(
    t,
    moduleQuiLit((config) => [config.principal, 'sensor.batterie']),
    { config: { note: 'sensor.batterie' }, homeAssistant: maison },
  );
  const outcome = await f.read();
  assert.equal(outcome.ok, false);
  assert.equal(!outcome.ok && outcome.error.code, 'config_invalid');
  assert.match(!outcome.ok ? outcome.error.message : '', /non choisie/);
  // Le cœur n'a même pas été interrogé pour l'entité refusée.
  assert.deepEqual(f.entityReads, ['sensor.salon']);
});

test('sélection de Cornelius, entité disparue et intégration coupée', async (t) => {
  const f = createTestModule(
    t,
    moduleQuiLit((config) => [config.principal]),
    { homeAssistant: { 'sensor.cave': maison['sensor.cave'] } },
  );
  // Choisie dans la source mais pas cochée dans la sélection de Cornelius.
  let outcome = await f.read();
  assert.equal(!outcome.ok && outcome.error.code, 'config_invalid');
  assert.match(!outcome.ok ? outcome.error.message : '', /sélection Home Assistant/);
  // Cochée, puis supprimée de Home Assistant : null, au module de le dire.
  f.homeAssistant({ 'sensor.salon': null });
  f.configure({ principal: 'sensor.salon' });
  outcome = await f.read();
  assert.deepEqual(outcome.ok && outcome.snapshot.data, { valeurs: ['sensor.salon=absent'] });
  // Intégration coupée ou injoignable.
  f.homeAssistant(false);
  f.configure({ autres: [] });
  outcome = await f.read();
  assert.equal(!outcome.ok && outcome.error.code, 'unavailable');
});

test('un identifiant mal formé est refusé par le schéma ; un module sans champ d’entité n’a pas de lecteur', async (t) => {
  const f = createTestModule(
    t,
    moduleQuiLit((config) => [config.principal]),
    { config: { principal: 'pas une entité' }, homeAssistant: maison },
  );
  const outcome = await f.read();
  assert.equal(!outcome.ok && outcome.error.code, 'config_invalid');
  assert.deepEqual(f.entityReads, []);

  const sansChamp = moduleQuiLit(() => []);
  sansChamp.configSchema = {
    type: 'object',
    additionalProperties: false,
    properties: { note: { type: 'string' } },
  };
  sansChamp.configDefaults = {} as Config;
  assert.equal(validateAddonDefinition(sansChamp as AddonDefinition), null);
  const g = createTestModule(t, sansChamp, { homeAssistant: maison });
  const refus = await g.read();
  assert.equal(!refus.ok && refus.error.message, 'Pas de lecteur.');
});

test('repérage des champs d’entité dans les réglages', () => {
  assert.equal(declaresHomeAssistant(configSchema), true);
  assert.equal(
    declaresHomeAssistant({ type: 'object', properties: { a: { type: 'string' } } }),
    false,
  );
  assert.deepEqual(
    homeAssistantEntitiesOf(configSchema, {
      principal: 'sensor.salon',
      autres: [{ entite: 'sensor.cave' }, { entite: 'sensor.salon' }],
      note: 'sensor.batterie',
    }),
    ['sensor.salon', 'sensor.cave'],
  );
});

async function connecte(t: TestContext) {
  const fake = await fakeHomeAssistant();
  const db = openDatabase(':memory:');
  const home = new HomeAssistant(new HomeAssistantRepository(db), createHttpClient());
  t.after(async () => {
    home.dispose();
    db.close();
    await fake.close();
  });
  await home.configure({ url: fake.url, token: fake.token, revision: 0 });
  return { fake, home };
}

test('Home Assistant : lecture pour un module limitée à la sélection, état suivi en direct', async (t) => {
  const { fake, home } = await connecte(t);
  const signal = new AbortController().signal;
  // Intégration pas encore autorisée : refus.
  await assert.rejects(home.moduleState('light.salon', signal), { code: 'unavailable' });
  home.select({ selected: ['light.salon', 'lock.porte'], revision: home.view().revision });
  home.setAccess({ enabled: true, revision: home.view().revision });
  // Hors sélection : refus, même si Home Assistant la connaît.
  await assert.rejects(home.moduleState('switch.bureau', signal), { code: 'config_invalid' });
  const salon = await home.moduleState('light.salon', signal);
  assert.equal(salon?.name, 'Lampe du salon');
  assert.equal(salon?.state, 'off');
  // L'état suit Home Assistant sans nouvelle requête.
  const before = fake.calls.length;
  fake.emit(haState('light.salon', 'on', true));
  for (let i = 0; i < 50 && (await home.moduleState('light.salon', signal))?.state !== 'on'; i++)
    await delay(20);
  assert.equal((await home.moduleState('light.salon', signal))?.state, 'on');
  assert.equal(fake.calls.length, before);
  // Aucune trace du jeton dans ce que reçoit le module.
  assert.ok(!JSON.stringify(salon).includes(fake.token));
  // Coupée dans l'administration : refus.
  home.setAccess({ enabled: false, revision: home.view().revision });
  await assert.rejects(home.moduleState('light.salon', signal), { code: 'unavailable' });
});
