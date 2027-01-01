import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import Fastify from 'fastify';
import {
  ANNOUNCE_QUEUE_MAX,
  DEFAULT_ANNOUNCE_SETTINGS,
  type AnnounceSettings,
} from '../shared/announce.js';
import type { VoiceProvider } from '../shared/voice-provider.js';
import { Announcer, announceSource, type AnnouncerOptions } from '../server/announce.js';
import {
  ANNOUNCE_TOKEN_REQUIRED,
  announceTokenGuard,
  registerAnnounce,
} from '../server/announce-api.js';
import { AnnounceRepository } from '../server/announce-store.js';
import {
  AnnounceSpeechError,
  openaiSpeechVoice,
  synthesizeAnnouncement,
} from '../server/announce-speech.js';
import { DiagnosticLog } from '../server/logs.js';
import { openDatabase } from '../server/storage.js';

const audio = { body: Buffer.from('ID3son'), type: 'audio/mpeg' };

function setup(overrides: Partial<AnnouncerOptions> = {}) {
  const settings: AnnounceSettings = { enabled: true, maxLength: 200 };
  const state = { blocked: false, conversation: false, mirror: true };
  const spoken: string[] = [];
  const recorded: { provider: VoiceProvider; characters: number }[] = [];
  const logs = new DiagnosticLog();
  const announcer = new Announcer({
    settings: () => settings,
    blocked: () => state.blocked,
    conversationActive: () => state.conversation,
    mirrorConnected: () => state.mirror,
    provider: () => ({ id: 'mistral', unsupported: null }),
    synthesize: async (text) => {
      spoken.push(text);
      return audio;
    },
    record: (provider, characters) => recorded.push({ provider, characters }),
    logs,
    sleep: () => setImmediate(),
    waitMs: 2_000,
    ...overrides,
  });
  return { announcer, settings, state, spoken, recorded, logs };
}

/** Attend que l’annonce soit prête à lire sur le miroir. */
async function nextPlaying(announcer: Announcer): Promise<string> {
  for (let i = 0; i < 200; i++) {
    const view = announcer.mirrorView();
    if (view) return view.id;
    await setImmediate();
  }
  throw new Error('Aucune annonce prête.');
}

test('les annonces sont désactivées par défaut', () => {
  const db = openDatabase(':memory:');
  const repository = new AnnounceRepository(db);
  assert.deepEqual(repository.get(), DEFAULT_ANNOUNCE_SETTINGS);
  assert.deepEqual(repository.set({ enabled: true, maxLength: 120 }), {
    enabled: true,
    maxLength: 120,
  });
  assert.throws(() => repository.set({ enabled: true, maxLength: 5 }));
});

test('refus clairs : désactivées, services IA bloqués, trop longue, fournisseur sans synthèse', () => {
  const { announcer, settings, state } = setup();
  settings.enabled = false;
  assert.equal((announcer.submit({ text: 'Bonjour' }) as { status: number }).status, 403);
  settings.enabled = true;
  state.blocked = true;
  assert.equal((announcer.submit({ text: 'Bonjour' }) as { status: number }).status, 503);
  state.blocked = false;
  assert.equal((announcer.submit({ text: '   ' }) as { status: number }).status, 400);
  assert.equal((announcer.submit({ text: 'x'.repeat(201) }) as { status: number }).status, 413);
  state.mirror = false;
  assert.equal((announcer.submit({ text: 'Bonjour' }) as { status: number }).status, 409);
  const other = setup({ provider: () => ({ id: 'xai', unsupported: 'Clé xAI absente.' }) });
  assert.deepEqual(other.announcer.submit({ text: 'Bonjour' }), {
    status: 503,
    error: 'Clé xAI absente.',
  });
});

test('une annonce lue : son servi au miroir, compte du mois, journal sans le texte', async () => {
  const { announcer, spoken, recorded, logs } = setup();
  assert.deepEqual(announcer.submit({ text: 'On sonne à la porte', source: 'Sonnette' }), {
    position: 1,
  });
  const id = await nextPlaying(announcer);
  assert.deepEqual(announcer.audio(id), audio);
  assert.equal(announcer.audio('autre'), null);
  assert.ok(announcer.report(id, 'ended'));
  await setImmediate();
  assert.equal(announcer.mirrorView(), null);
  assert.deepEqual(spoken, ['On sonne à la porte']);
  assert.deepEqual(recorded, [{ provider: 'mistral', characters: 19 }]);
  const journal = JSON.stringify(logs.snapshot());
  assert.ok(journal.includes('Annonce lue'));
  assert.ok(!journal.includes('On sonne à la porte'));
});

test('jamais pendant une conversation : attente, puis abandon noté au journal', async () => {
  const { announcer, state, spoken } = setup({ waitMs: 60_000 });
  state.conversation = true;
  announcer.submit({ text: 'Lave-linge terminé', source: 'Buanderie' });
  for (let i = 0; i < 20; i++) await setImmediate();
  assert.equal(announcer.mirrorView(), null);
  state.conversation = false;
  const id = await nextPlaying(announcer);
  assert.deepEqual(spoken, ['Lave-linge terminé']);
  announcer.report(id, 'ended');

  const abandoned = setup({ waitMs: 1_000 });
  abandoned.state.conversation = true;
  abandoned.announcer.submit({ text: 'Colis livré' });
  for (let i = 0; i < 50; i++) await setImmediate();
  assert.deepEqual(abandoned.spoken, []);
  assert.equal(abandoned.announcer.size(), 0);
});

test('annonces : le miroir fermé pendant l’attente évite une synthèse inutile', async () => {
  const { announcer, state, spoken } = setup();
  state.conversation = true;
  announcer.submit({ text: 'On sonne' });
  state.mirror = false;
  state.conversation = false;
  await setImmediate();
  assert.deepEqual(spoken, []);
  assert.equal(announcer.mirrorView(), null);
});

test('annonces : relire les règles après la synthèse, compter une seule fois le texte déjà traité', async () => {
  for (const change of ['blocked', 'disabled', 'conversation', 'disconnected']) {
    const { announcer, state, settings, recorded, spoken, logs } = setup();
    announcer.submit({ text: 'On sonne' });
    assert.deepEqual(spoken, ['On sonne']);
    if (change === 'blocked') state.blocked = true;
    if (change === 'disabled') settings.enabled = false;
    if (change === 'conversation') state.conversation = true;
    if (change === 'disconnected') state.mirror = false;
    await setImmediate();
    assert.equal(announcer.mirrorView(), null, change);
    assert.deepEqual(recorded, [{ provider: 'mistral', characters: 8 }], change);
    assert.ok(!JSON.stringify(logs.snapshot()).includes('On sonne'));
  }
});

test('file de cinq au plus : la plus ancienne part', async () => {
  const { announcer, spoken } = setup();
  for (let i = 1; i <= ANNOUNCE_QUEUE_MAX + 2; i++) announcer.submit({ text: `Annonce ${i}` });
  // La première est déjà en préparation ; les suivantes attendent.
  for (let i = 0; i < ANNOUNCE_QUEUE_MAX + 2; i++) {
    const id = await nextPlaying(announcer);
    announcer.report(id, 'ended');
    await setImmediate();
    if (!announcer.size()) break;
  }
  assert.equal(spoken.length, ANNOUNCE_QUEUE_MAX + 1);
  assert.ok(!spoken.includes('Annonce 2'));
});

test('une annonce en échec n’arrête pas la file', async () => {
  let failures = 1;
  const f = setup({
    record: () => {
      if (failures-- > 0) throw new Error('base occupée');
    },
  });
  f.announcer.submit({ text: 'Première' });
  f.announcer.submit({ text: 'Seconde' });
  await nextPlaying(f.announcer);
  assert.deepEqual(f.spoken, ['Première', 'Seconde']);
});

test('source : courte et sur une ligne', () => {
  assert.equal(announceSource(undefined), 'home-assistant');
  assert.equal(announceSource('  porte\n d’entrée '), 'porte d’entrée');
  assert.equal(announceSource('x'.repeat(80)).length, 40);
});

test('synthèse : le fournisseur choisi, jamais OpenAI en cachette', async () => {
  const calls: string[] = [];
  const fetcher = (async (url: string | URL) => {
    calls.push(String(url));
    return new Response(Buffer.from('son'), { headers: { 'Content-Type': 'audio/mpeg' } });
  }) as typeof fetch;
  const base = { liveVoice: 'brise' as const, xaiVoice: 'eve' as const, fetch: fetcher };
  await synthesizeAnnouncement('Bonjour', {
    ...base,
    provider: 'xai',
    key: 'k',
    liveBaseUrl: 'https://api.openai.com/v1',
  });
  await synthesizeAnnouncement('Bonjour', {
    ...base,
    provider: 'openai',
    key: 'k',
    liveBaseUrl: 'http://192.168.1.30:8000/v1/',
  });
  const mistral = await synthesizeAnnouncement('Bonjour', {
    ...base,
    provider: 'mistral',
    key: 'k',
    liveBaseUrl: 'https://api.openai.com/v1',
    mistral: async () => Buffer.from('mistral'),
  });
  assert.deepEqual(calls, ['https://api.x.ai/v1/tts', 'http://192.168.1.30:8000/v1/audio/speech']);
  assert.equal(mistral.body.toString(), 'mistral');
  await assert.rejects(
    synthesizeAnnouncement('Bonjour', {
      ...base,
      provider: 'openai',
      key: 'k',
      liveBaseUrl: 'http://localive/v1',
      fetch: (async () => new Response('', { status: 404 })) as typeof fetch,
    }),
    (error) =>
      error instanceof AnnounceSpeechError && /ne sait pas lire un texte seul/u.test(error.message),
  );
  await assert.rejects(
    synthesizeAnnouncement('Bonjour', {
      ...base,
      provider: 'xai',
      key: undefined,
      liveBaseUrl: '',
    }),
    AnnounceSpeechError,
  );
  // Voix de GPT-Live absentes de la synthèse : une voix du même genre.
  assert.equal(openaiSpeechVoice('brise'), 'marin');
  assert.equal(openaiSpeechVoice('sillage'), 'cedar');
  assert.equal(openaiSpeechVoice('coral'), 'coral');
});

test('POST /api/announce : jeton du déclencheur, corps JSON ou texte, 202', async () => {
  const { announcer } = setup();
  const db = openDatabase(':memory:');
  const repository = new AnnounceRepository(db);
  const app = Fastify();
  await app.register((await import('@fastify/rate-limit')).default, { global: false });
  registerAnnounce(app, {
    announcer,
    repository,
    trigger: async (request, reply) => {
      if (request.headers.authorization !== 'Bearer jeton')
        return reply.code(401).send({ error: 'Jeton de déclenchement invalide.' });
    },
    kiosk: async () => {},
    requireAdmin: async () => {},
    view: () => ({
      ...repository.get(),
      supported: true,
      reason: null,
      tokenConfigured: true,
      usage: repository.usage('openai'),
    }),
  });
  const refused = await app.inject({
    method: 'POST',
    url: '/api/announce',
    payload: { text: 'Bonjour' },
  });
  assert.equal(refused.statusCode, 401);
  const accepted = await app.inject({
    method: 'POST',
    url: '/api/announce',
    headers: { authorization: 'Bearer jeton', 'content-type': 'application/json' },
    payload: JSON.stringify({ text: 'Le portail est ouvert', source: 'Portail' }),
  });
  assert.equal(accepted.statusCode, 202);
  assert.equal(accepted.json().queued, true);
  const id = await nextPlaying(announcer);
  const sound = await app.inject({ method: 'GET', url: `/api/announce/${id}/audio` });
  assert.equal(sound.statusCode, 200);
  assert.equal(sound.headers['content-type'], 'audio/mpeg');
  const done = await app.inject({
    method: 'POST',
    url: '/api/announce/status',
    payload: { id, status: 'ended' },
  });
  assert.deepEqual(done.json(), { ok: true });
  const settings = await app.inject({
    method: 'PUT',
    url: '/api/admin/announce',
    payload: { enabled: true, maxLength: 1000 },
  });
  assert.equal(settings.statusCode, 400);
  await app.close();
});

test('POST /api/announce : sans jeton configuré, refus clair, même depuis le réseau local', async () => {
  const { announcer } = setup();
  const db = openDatabase(':memory:');
  const repository = new AnnounceRepository(db);
  let token: string | undefined;
  const app = Fastify();
  await app.register((await import('@fastify/rate-limit')).default, { global: false });
  registerAnnounce(app, {
    announcer,
    repository,
    trigger: announceTokenGuard(() => token),
    kiosk: async () => {},
    requireAdmin: async () => {},
    view: () => ({
      ...repository.get(),
      supported: true,
      reason: null,
      tokenConfigured: Boolean(token),
      usage: repository.usage('openai'),
    }),
  });
  const post = (headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: '/api/announce',
      headers: { 'content-type': 'application/json', ...headers },
      payload: JSON.stringify({ text: 'Bonjour' }),
    });
  // Aucun jeton : refus, avec ou sans en-tête, et l’administration le sait.
  const none = await post();
  assert.equal(none.statusCode, 403);
  assert.equal(none.json().error, ANNOUNCE_TOKEN_REQUIRED);
  assert.equal((await post({ authorization: 'Bearer quelconque' })).statusCode, 403);
  assert.equal(
    (await app.inject({ method: 'GET', url: '/api/admin/announce' })).json().tokenConfigured,
    false,
  );
  // Jeton configuré : absent ou faux, 401 ; juste, l’annonce passe.
  token = 'un-jeton-long-et-aleatoire';
  assert.equal((await post()).statusCode, 401);
  assert.equal((await post({ authorization: 'Bearer faux' })).statusCode, 401);
  assert.equal((await post({ authorization: `Bearer ${token}` })).statusCode, 202);
  assert.equal(
    (await app.inject({ method: 'GET', url: '/api/admin/announce' })).json().tokenConfigured,
    true,
  );
  await app.close();
});
