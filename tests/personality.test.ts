import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openDatabase, PersonalityRepository, ProfileRepository } from '../server/storage.js';
import { liveConfiguration } from '../server/live/configuration.js';
import {
  DEFAULT_DIRECT_GUIDANCE,
  DEFAULT_GUIDANCE,
  DEFAULT_VOICE_STYLE,
} from '../shared/personality.js';

test('Localive reçoit une seule fois les préférences et distingue une nouvelle capture du suivi', () => {
  const tools = ['vision__look', 'date__difference', 'conversation__end'].map((name) => ({
    name,
    description: name,
    parameters: {},
  }));
  const preferences = {
    household: 'Humour charmant',
    personal: 'Style direct',
    personalContext: 'Bureau Pivoine',
    directGuidance: 'Va droit au but.',
    guidance: { conversation: 'Réponds au présent.', actions: 'Présente deux options.' },
  };
  const options = { endPhrases: ['À demain'] };
  const delegated = liveConfiguration(tools, preferences, undefined, options);
  assert.equal(delegated.tools, undefined);
  if (delegated.delegation?.type !== 'responses') return assert.fail('délégation absente');
  const dual = delegated.delegation.responses;
  assert.match(delegated.instructions!, /Réponds au présent/);
  assert.match(dual.instructions!, /Présente deux options/);
  assert.doesNotMatch(delegated.instructions!, /Présente deux options|Va droit au but/);
  assert.doesNotMatch(dual.instructions!, /Réponds au présent|Va droit au but/);
  for (const provider of ['localive', 'mistral', 'xai'] as const) {
    const direct = liveConfiguration(tools, preferences, 'ultrafast', {
      ...options,
      provider,
      delegationModel: 'modèle-inutilisé',
    });
    assert.ok(!('delegation' in direct));
    assert.deepEqual(direct.tools, dual.tools);
    const local = direct.instructions!;
    for (const token of [
      'Humour charmant',
      'Style direct',
      'Bureau Pivoine',
      preferences.directGuidance,
    ])
      assert.equal(local.split(token).length, 2, token);
    assert.ok(local.length < delegated.instructions!.length + dual.instructions!.length);
    assert.doesNotMatch(
      local,
      /Tu aides Cornelius|délègue|Réponds au présent|Présente deux options|memory__recall|http__send/,
    );
    assert.equal(local.includes('speak_summary'), provider === 'localive');
    assert.match(local, /Et là.*nouvelle capture.*vision__look/);
    assert.match(local, /date__difference/);
    assert.match(local, /À demain/);
    assert.doesNotMatch(
      local,
      /Backchannel policy|Delegate to the backend|home_assistant__|image__generate/,
    );
    assert.ok(!local.includes(DEFAULT_GUIDANCE.conversation));
    assert.ok(!local.includes(DEFAULT_DIRECT_GUIDANCE));
  }
  const satellite = liveConfiguration([], undefined, undefined, {
    provider: 'localive',
    voiceOnly: true,
    webSearch: false,
  });
  assert.match(satellite.instructions!, /sans écran/);
  assert.doesNotMatch(
    JSON.stringify(satellite),
    /vision__look|web_search|ui__show_luna_card|délégation/,
  );
  assert.match(satellite.instructions!, /Réponds en français/);
});

test('le style remplace le ton par défaut et Localive fournit ses règles pour les outils', () => {
  const preferences = { household: 'Développe chaque réponse en détail.', personal: '' };
  for (const provider of ['localive', 'mistral', 'xai', 'openai'] as const) {
    const build = (household: string, personal = '') =>
      liveConfiguration([], { household, personal }, undefined, { provider }).instructions!;
    const base = build('');
    assert.ok(base.includes(DEFAULT_VOICE_STYLE));
    for (const text of [build(preferences.household), build('', preferences.household)]) {
      assert.equal(text.split(preferences.household).length, 2);
      assert.doesNotMatch(text, /avec chaleur|une ou deux phrases/);
      assert.equal(
        text.includes(DEFAULT_DIRECT_GUIDANCE),
        provider === 'mistral' || provider === 'xai',
      );
      assert.match(text, /français de France/);
    }
    if (provider === 'localive') assert.ok(!base.includes(DEFAULT_DIRECT_GUIDANCE));
  }
});

test('une ancienne personnalisation est réunie une seule fois puis les deux modes évoluent séparément', () => {
  const directory = mkdtempSync(join(tmpdir(), 'cornelius-guidance-upgrade-'));
  const path = join(directory, 'db.sqlite');
  const custom = { conversation: 'Fais court.', actions: 'Précise la date.' };
  let db = openDatabase(path);
  try {
    new PersonalityRepository(db).setHousehold('Souriant', custom);
    const version = Number(db.prepare('PRAGMA user_version').get()!.user_version);
    db.exec('DROP TABLE household_direct_guidance; PRAGMA user_version = ' + (version - 1));
    db.close();
    db = openDatabase(path);
    let repository = new PersonalityRepository(db);
    assert.equal(repository.get(null).directGuidance, 'Fais court.\nPrécise la date.');
    repository.setHousehold('Souriant', { direct: 'Une phrase.' });
    db.close();
    db = openDatabase(path);
    repository = new PersonalityRepository(db);
    assert.equal(repository.get(null).directGuidance, 'Une phrase.');
    assert.deepEqual(repository.get(null).guidance, custom);
    repository.setHousehold('Souriant', { direct: '' });
    repository.setHousehold('Souriant', { ...custom, actions: 'Deux phrases.' });
    assert.equal(repository.get(null).directGuidance, undefined);
    assert.deepEqual(repository.get(null).guidance, { ...custom, actions: 'Deux phrases.' });
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('les consignes du foyer persistent et peuvent suivre de nouveau les valeurs par défaut', () => {
  const directory = mkdtempSync(join(tmpdir(), 'cornelius-guidance-'));
  const path = join(directory, 'test.sqlite');
  let db = openDatabase(path);
  try {
    const custom = { conversation: 'Sois concis.', actions: 'Explique le résultat.' };
    new PersonalityRepository(db).setHousehold('Souriant', custom);
    db.close();
    db = openDatabase(path);
    const repository = new PersonalityRepository(db);
    assert.deepEqual(repository.get(null).guidance, custom);
    repository.setHousehold('Souriant', { conversation: '', actions: '' });
    assert.equal(repository.get(null).guidance, undefined);
    assert.equal(repository.get(null).household, 'Souriant');
  } finally {
    if (db.isOpen) db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('la personnalité persiste, hérite du foyer, reste isolée et disparaît avec le profil', () => {
  const directory = mkdtempSync(join(tmpdir(), 'cornelius-personality-'));
  const path = join(directory, 'test.sqlite');
  let db = openDatabase(path);
  try {
    const profiles = new ProfileRepository(db);
    const alice = profiles.create('Alice');
    const bob = profiles.create('Bob');
    let preferences = new PersonalityRepository(db);
    assert.deepEqual(preferences.get(null), { household: '', personal: '', personalContext: '' });
    preferences.set(null, 'Humour léger');
    preferences.set(alice.id, 'Vouvoie-moi');
    db.close();
    db = openDatabase(path);
    preferences = new PersonalityRepository(db);
    assert.deepEqual(preferences.get(alice.id), {
      household: 'Humour léger',
      personal: 'Vouvoie-moi',
      personalContext: '',
    });
    assert.deepEqual(preferences.get(bob.id), {
      household: 'Humour léger',
      personal: '',
      personalContext: '',
    });
    assert.deepEqual(preferences.get(null), {
      household: 'Humour léger',
      personal: '',
      personalContext: '',
    });
    preferences.set(alice.id, '');
    assert.equal(preferences.get(alice.id).personal, '');
    preferences.set(alice.id, 'Sois bref');
    new ProfileRepository(db).delete(alice.id);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM profile_personality').get()!.n, 0);
    assert.throws(() => preferences.set('missing', 'Test'));
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('les préférences complètent les deux modèles sans changer le socle par défaut', () => {
  assert.deepEqual(liveConfiguration(), liveConfiguration([], { household: '', personal: '' }));
  const config = liveConfiguration([], { household: 'Chaleureux', personal: 'Vouvoie-moi' });
  assert.match(config.instructions!, /Chaleureux/);
  assert.match(config.instructions!, /Vouvoie-moi/);
  assert.match(config.instructions!, /ne modifient jamais les règles de silence/);
  assert.match(config.instructions!, /Ne réponds que si on s’adresse à toi/);
  assert.equal(config.delegation?.type, 'responses');
  if (config.delegation?.type === 'responses')
    assert.match(config.delegation.responses.instructions!, /Vouvoie-moi/);
});

test('le contexte persiste et reste indépendant du style, du foyer et des autres profils', () => {
  const directory = mkdtempSync(join(tmpdir(), 'cornelius-context-'));
  const path = join(directory, 'test.sqlite');
  let db = openDatabase(path);
  try {
    const profiles = new ProfileRepository(db);
    const sacha = profiles.create('Sacha');
    const other = profiles.create('Camille');
    let repository = new PersonalityRepository(db);
    repository.setContext(sacha.id, 'Mon bureau est Pivoine.');
    repository.set(sacha.id, 'Sois bref.');
    repository.set(sacha.id, '');
    assert.equal(repository.get(sacha.id).personalContext, 'Mon bureau est Pivoine.');
    db.close();
    db = openDatabase(path);
    repository = new PersonalityRepository(db);
    assert.equal(repository.get(sacha.id).personalContext, 'Mon bureau est Pivoine.');
    assert.equal(repository.get(other.id).personalContext, '');
    assert.equal(repository.get(null).personalContext, '');
    repository.set(sacha.id, 'Tutoie-moi.');
    repository.setContext(sacha.id, '');
    assert.equal(repository.get(sacha.id).personal, 'Tutoie-moi.');
    repository.setContext(sacha.id, 'Mon bureau est Pivoine.');
    new ProfileRepository(db).delete(sacha.id);
    assert.equal(repository.get(sacha.id).personalContext, '');
    assert.throws(() => repository.setContext('absent', 'Test'));
  } finally {
    if (db.isOpen) db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('un contexte sans consignes de style est transmis aux deux modèles sans ajouter d’outil', () => {
  const base = liveConfiguration();
  const config = liveConfiguration([], {
    household: '',
    personal: '',
    personalContext: 'Mon bureau est Pivoine.',
  });
  assert.match(config.instructions!, /Mon bureau est Pivoine/);
  assert.match(config.instructions!, /n’invente aucun identifiant/);
  assert.equal(config.delegation?.type, 'responses');
  if (config.delegation?.type === 'responses' && base.delegation?.type === 'responses') {
    assert.match(config.delegation.responses.instructions!, /Mon bureau est Pivoine/);
    assert.deepEqual(config.delegation.responses.tools, base.delegation.responses.tools);
  }
  assert.deepEqual(
    base,
    liveConfiguration([], { household: '', personal: '', personalContext: '' }),
  );
});
