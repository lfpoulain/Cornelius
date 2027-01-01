import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { playbackProblem } from '../server/addons/runtime.js';
import { withRoomArgument } from '../server/live/transport.js';
import { Player, type PlayRequest, type RemoteSpeakers } from '../server/player.js';
import { PlayerOutputsRepository } from '../server/player-outputs-store.js';
import { openDatabase } from '../server/storage.js';
import { playerOutputsProblem, roomKey } from '../shared/player-outputs.js';
import { playerOutput } from '../shared/player.js';

const station: PlayRequest = {
  url: 'https://radio.example/direct.mp3',
  title: 'Radio Démo',
  subtitle: 'En direct',
  imageUrl: null,
  kind: 'live',
  addonId: 'lecteur_demo',
  instanceRef: 'radios',
};
const kitchen = { entityId: 'media_player.cuisine', room: 'cuisine' };

function speakers(overrides: Partial<RemoteSpeakers> = {}) {
  const calls: { entityId: string; action: unknown; recognized?: boolean }[] = [];
  let volume = 0.5;
  const remote: RemoteSpeakers = {
    media: async (entityId, action, _signal, recognized) => {
      calls.push({ entityId, action, recognized });
      if (action.type === 'volume') volume = action.level;
      return { ok: true, volume };
    },
    mediaVolume: async () => volume,
    ...overrides,
  };
  return { remote, calls, volume: () => volume };
}

test('réglage des enceintes : pièces uniques, miroir réservé, pièce par défaut connue', () => {
  assert.equal(playerOutputsProblem({ outputs: [], defaultRoom: null }), null);
  assert.equal(playerOutputsProblem({ outputs: [kitchen], defaultRoom: 'Cuisine' }), null);
  assert.match(
    playerOutputsProblem({
      outputs: [kitchen, { entityId: 'media_player.salon', room: 'Cuisine' }],
      defaultRoom: null,
    })!,
    /déjà prise/u,
  );
  assert.match(
    playerOutputsProblem({
      outputs: [{ entityId: 'media_player.x', room: 'Miroir' }],
      defaultRoom: null,
    })!,
    /déjà prise/u,
  );
  assert.match(playerOutputsProblem({ outputs: [kitchen], defaultRoom: 'salon' })!, /par défaut/u);
  assert.match(
    playerOutputsProblem({
      outputs: [{ entityId: 'light.cuisine', room: 'cuisine' }],
      defaultRoom: null,
    })!,
    /Enceinte invalide/u,
  );
  assert.equal(roomKey(' Entrée '), 'entree');
  const repository = new PlayerOutputsRepository(openDatabase(':memory:'));
  assert.deepEqual(repository.get(), { outputs: [], defaultRoom: null });
  assert.deepEqual(
    repository.set({ outputs: [{ ...kitchen, room: ' cuisine ' }], defaultRoom: 'cuisine' }),
    {
      outputs: [kitchen],
      defaultRoom: 'cuisine',
    },
  );
});

test('lecture sur une enceinte : play_media, confirmée, le miroir ne relaie pas le flux', async () => {
  const { remote, calls } = speakers();
  const player = new Player({ mirrorConnected: () => false, remote });
  const result = await player.play(station, undefined, kitchen, true);
  assert.equal(result.status, 'succeeded');
  assert.match(result.summary, /cuisine/u);
  assert.deepEqual(calls[0], {
    entityId: kitchen.entityId,
    action: { type: 'play', url: station.url, kind: 'live' },
    recognized: true,
  });
  const view = player.mirrorView()!;
  assert.equal(view.room, 'cuisine');
  assert.equal(view.status, 'playing');
  assert.equal(view.volume, 5);
  // Le flux ne passe pas par le serveur : c'est l'enceinte qui le lit.
  assert.equal(player.playing(view.id), null);
});

test('« arrête la musique » : media_stop sur l’enceinte qui joue', async () => {
  const { remote, calls } = speakers();
  const player = new Player({ mirrorConnected: () => true, remote });
  await player.play(station, undefined, kitchen);
  const stopped = await player.control({ action: 'stop', level: null, change: null });
  assert.equal(stopped.status, 'succeeded');
  assert.deepEqual(calls.at(-1)?.action, { type: 'stop' });
  assert.equal(player.mirrorView(), null);
  // Reprendre rejoue au même endroit.
  await player.control({ action: 'resume', level: null, change: null });
  assert.equal(player.mirrorView()?.room, 'cuisine');
});

test('volume et conversation : volume_set, puis le volume d’avant', async () => {
  const { remote, calls, volume } = speakers();
  const player = new Player({ mirrorConnected: () => true, remote });
  await player.play(station, undefined, kitchen);
  const set = await player.control({ action: 'volume', level: 8, change: null });
  assert.equal(set.status, 'succeeded');
  assert.deepEqual(calls.at(-1)?.action, { type: 'volume', level: 0.8 });
  await player.conversation(true);
  assert.ok(volume() < 0.2);
  await player.conversation(true);
  await player.conversation(false);
  assert.equal(volume(), 0.8);
});

test('conversation : une lecture tardive du volume ne baisse pas le son après la fin', async () => {
  const { remote, calls } = speakers();
  const player = new Player({ mirrorConnected: () => true, remote });
  await player.play(station, undefined, kitchen);
  const opening = player.conversation(true);
  await player.conversation(false);
  await opening;
  assert.equal(calls.length, 1); // La demande de lecture seule.
});

test('enceinte arrêtée ou changée de station pendant une conversation : elle retrouve son volume', async () => {
  const { remote, calls, volume } = speakers();
  const player = new Player({ mirrorConnected: () => true, remote });
  await player.play(station, undefined, kitchen);
  await player.conversation(true);
  assert.ok(volume() < 0.2);
  // « Mets une autre station » : la baisse en cours est gardée, et le miroir annonce le vrai volume.
  const next = { ...station, title: 'Autre radio', url: 'https://radio.example/autre.mp3' };
  const changed = await player.play(next, undefined, kitchen);
  assert.equal((changed.result as { volume: number }).volume, 5);
  await player.conversation(false);
  assert.equal(volume(), 0.5);
  // « Arrête la musique » : l’arrêt d’abord, le volume ensuite, sans éclat.
  await player.conversation(true);
  await player.control({ action: 'stop', level: null, change: null });
  await player.conversation(false);
  assert.equal(volume(), 0.5);
  assert.deepEqual(
    calls.slice(-2).map((call) => (call.action as { type: string }).type),
    ['stop', 'volume'],
  );
});

test('le volume d’une enceinte ne change pas celui du miroir', async () => {
  const { remote } = speakers();
  const player = new Player({ mirrorConnected: () => true, remote, ackTimeoutMs: 1 });
  await player.control({ action: 'volume', level: 7, change: null });
  await player.play(station, undefined, kitchen);
  await player.control({ action: 'volume', level: 2, change: null });
  assert.equal(player.mirrorView()?.volume, 2);
  // « Plus fort » part du volume de l’enceinte, pas de celui du miroir.
  await player.control({ action: 'volume', level: null, change: 'louder' });
  assert.ok(player.mirrorView()!.volume < 7);
  await player.play(station);
  assert.equal(player.mirrorView()?.volume, 7);
});

test('« reprends » et « plus fort » respectent la réserve aux personnes reconnues', async () => {
  const { remote, calls } = speakers();
  const player = new Player({ mirrorConnected: () => true, remote });
  await player.play(station, undefined, kitchen, true);
  await player.control({ action: 'volume', level: 4, change: null }, undefined, false);
  assert.equal(calls.at(-1)?.recognized, false);
  await player.control({ action: 'stop', level: null, change: null }, undefined, false);
  await player.control({ action: 'resume', level: null, change: null }, undefined, false);
  assert.equal(calls.at(-1)?.recognized, false);
});

test('enceinte : adresse du réseau local, de la machine, http ou avec identifiants refusée avant l’envoi', async () => {
  const { remote, calls } = speakers();
  const player = new Player({ mirrorConnected: () => true, remote });
  for (const url of [
    'https://192.168.1.10/live.mp3',
    'https://10.0.0.5/live.mp3',
    'https://127.0.0.1/live.mp3',
    'https://localhost/live.mp3',
    'https://[::1]/live.mp3',
    'https://[::ffff:192.168.1.10]/live.mp3',
    'http://radio.example/live.mp3',
    'https://moi:secret@radio.example/live.mp3',
    'pas une adresse',
  ]) {
    const result = await player.play({ ...station, url }, undefined, kitchen);
    assert.equal(result.status, 'failed', url);
    assert.equal(result.error?.code, 'forbidden', url);
  }
  // L’adresse directe d’un flux HLS passe par les mêmes règles.
  const direct = await player.play(
    { ...station, directUrl: 'https://192.168.1.10/live.mp3' },
    undefined,
    kitchen,
  );
  assert.equal(direct.status, 'failed');
  assert.match(direct.summary, /réseau local/u);
  // Rien n’est parti à Home Assistant, et rien ne reste affiché.
  assert.equal(calls.length, 0);
  assert.equal(player.mirrorView(), null);
  // Une adresse publique en https passe toujours.
  assert.equal((await player.play(station, undefined, kitchen)).status, 'succeeded');
  assert.equal(calls.length, 1);
});

test('annonce : l’enceinte baisse pendant l’annonce, puis retrouve son volume', async () => {
  const { remote, volume } = speakers();
  const player = new Player({ mirrorConnected: () => true, remote });
  await player.play(station, undefined, kitchen);
  await player.control({ action: 'volume', level: 8, change: null });
  await player.announcement(true);
  assert.ok(volume() < 0.2);
  await player.announcement(false);
  assert.equal(volume(), 0.8);
  // Annonce pendant une conversation : le volume ne revient qu’une fois les deux finies.
  await player.conversation(true);
  await player.announcement(true);
  await player.conversation(false);
  assert.ok(volume() < 0.2);
  await player.announcement(false);
  assert.equal(volume(), 0.8);
});

test('enceinte qui refuse : échec clair, rien ne reste affiché', async () => {
  const { remote } = speakers({
    media: async () => ({
      ok: false,
      uncertain: false,
      message: 'Cette enceinte n’est pas autorisée pour Cornelius.',
    }),
  });
  const player = new Player({ mirrorConnected: () => true, remote });
  const result = await player.play(station, undefined, kitchen);
  assert.equal(result.status, 'failed');
  assert.match(result.summary, /pas autorisée/u);
  assert.equal(player.mirrorView(), null);
});

test('outil de lecture : la pièce en argument, miroir compris', () => {
  const parameters = withRoomArgument(
    {
      type: 'object',
      additionalProperties: false,
      required: ['instanceRef'],
      properties: { instanceRef: { type: 'string' } },
    },
    ['cuisine', 'salon'],
  ) as { required: string[]; properties: Record<string, { enum?: unknown[] }> };
  assert.deepEqual(parameters.required, ['instanceRef', 'room']);
  assert.deepEqual(parameters.properties.room!.enum, ['cuisine', 'salon', 'miroir', null]);
});

test('adresse directe d’un flux HLS : https seulement, hors réseau local', () => {
  const base = {
    url: 'https://radio.example/live.m3u8',
    title: 'Radio',
    subtitle: null,
    imageUrl: null,
    kind: 'live',
  };
  assert.equal(playbackProblem({ ...base, directUrl: 'https://radio.example/live.mp3' }), null);
  assert.equal(playbackProblem({ ...base, directUrl: null }), null);
  assert.ok(playbackProblem({ ...base, directUrl: 'http://radio.example/live.mp3' }));
  assert.ok(playbackProblem({ ...base, directUrl: 'https://192.168.1.10/live.mp3' }));
});

test('miroir : une annonce coupe le son du lecteur comme la voix', () => {
  const quiet = { conversation: false, speaking: false, alarm: false };
  assert.deepEqual(playerOutput('live', 10, { ...quiet, announcing: true }), {
    gain: 0,
    paused: false,
  });
  assert.deepEqual(playerOutput('file', 10, { ...quiet, announcing: true }), {
    gain: 1,
    paused: true,
  });
});

async function homeSpeakers(t: TestContext, ids: string[], state: string, volume: number) {
  const { fakeHomeAssistant, haState } = await import('./helpers/home-assistant.js');
  const { HomeAssistant } = await import('../server/home-assistant.js');
  const { HomeAssistantRepository } = await import('../server/home-assistant-store.js');
  const { createHttpClient } = await import('../server/addons/http.js');
  const fake = await fakeHomeAssistant();
  for (const id of ids) {
    const speaker = haState(id, state);
    Object.assign(speaker.attributes, {
      friendly_name: 'Sonos ' + id.split('.')[1],
      volume_level: volume,
    });
    fake.states.set(id, speaker);
  }
  const db = openDatabase(':memory:');
  const home = new HomeAssistant(new HomeAssistantRepository(db), createHttpClient());
  t.after(async () => {
    home.dispose();
    db.close();
    await fake.close();
  });
  await home.configure({ url: fake.url, token: fake.token, revision: 0 });
  return { home, fake, signal: new AbortController().signal };
}

test('Home Assistant : seules les enceintes cochées jouent, état relu, personnes reconnues', async (t) => {
  const { home, fake, signal } = await homeSpeakers(t, [kitchen.entityId], 'idle', 0.4);
  fake.options.apply = false;
  // Pas cochée : refusée sans appel.
  const refused = await home.media('media_player.cuisine', { type: 'stop' }, signal);
  assert.equal(refused.ok, false);
  assert.equal(fake.calls.length, 0);
  home.select({ selected: ['media_player.cuisine'], revision: home.view().revision });
  home.setAccess({ enabled: true, revision: home.view().revision });
  assert.deepEqual(home.mediaPlayers(), [{ id: 'media_player.cuisine', name: 'Sonos cuisine' }]);
  // L'enceinte passe en lecture un peu après la commande, comme un vrai Sonos.
  setTimeout(() => {
    fake.states.get('media_player.cuisine')!.state = 'playing';
  }, 100);
  const played = await home.media(
    'media_player.cuisine',
    { type: 'play', url: 'https://radio.example/direct.mp3', kind: 'live' },
    signal,
  );
  assert.deepEqual(played, { ok: true, volume: 0.4 });
  assert.deepEqual(fake.calls.at(-1), {
    path: '/api/services/media_player/play_media',
    body: {
      entity_id: 'media_player.cuisine',
      media_content_id: 'https://radio.example/direct.mp3',
      media_content_type: 'music',
    },
  });
  assert.equal(await home.mediaVolume('media_player.cuisine', signal), 0.4);
});

const livingRoom = 'media_player.salon';

async function conversation(t: TestContext) {
  const selected = [kitchen.entityId, livingRoom];
  const { home, signal, fake } = await homeSpeakers(t, selected, 'playing', 0.6);
  home.select({ selected, revision: home.view().revision });
  home.setAccess({ enabled: true, revision: home.view().revision });
  const player = new Player({ remote: home, mirrorConnected: () => true });
  home.player = player;
  assert.equal((await player.play(station, undefined, kitchen)).status, 'succeeded');
  await player.conversation(true);
  const volume = (id = kitchen.entityId) => home.mediaVolume(id, signal);
  const lowered = await volume();
  assert.ok(lowered !== null && lowered < 0.6);
  const command = async (
    entityId: string,
    action: 'volume_set' | 'volume_up',
    volumePct: number | null,
  ) => {
    const result = await home.run(
      { entityId, action, volumePct, source: null },
      signal,
      'home_assistant__media',
    );
    assert.equal(result.result?.confirmed, true, result.summary);
  };
  return { player, volume, command, fake };
}

test('conversation : Home Assistant conserve les 25 % demandés et le miroir affiche 3/10', async (t) => {
  const { player, volume, command } = await conversation(t);
  await command(kitchen.entityId, 'volume_set', 25);
  await player.conversation(false);
  assert.equal(await volume(), 0.25);
  assert.equal(player.mirrorView()?.volume, 3);
});

test('conversation : régler le salon laisse la cuisine retrouver ses 60 %', async (t) => {
  const { player, volume, command } = await conversation(t);
  await command(livingRoom, 'volume_set', 25);
  await player.conversation(false);
  assert.equal(await volume(livingRoom), 0.25);
  assert.equal(await volume(), 0.6);
  assert.equal(player.mirrorView()?.volume, 6);
});

test('conversation : « plus fort » via Home Assistant passe de 60 à 80 %', async (t) => {
  const { player, volume, command } = await conversation(t);
  await command(kitchen.entityId, 'volume_up', null);
  await player.conversation(false);
  assert.equal(await volume(), 0.8);
  assert.equal(player.mirrorView()?.volume, 8);
});

test('conversation : le lecteur conserve le volume demandé de 4/10', async (t) => {
  const { player, volume } = await conversation(t);
  const result = await player.control({ action: 'volume', level: 4, change: null });
  assert.equal(result.status, 'succeeded');
  await player.conversation(false);
  assert.equal(await volume(), 0.4);
  assert.equal(player.mirrorView()?.volume, 4);
});

test('conversation : une commande refusée ne remplace pas le volume à rétablir', async (t) => {
  const { player, volume, fake } = await conversation(t);
  fake.options.serviceStatus = 403;
  const result = await player.control({ action: 'volume', level: 4, change: null });
  // Refusée pour de bon : le dire, sans laisser croire que le volume a peut-être changé.
  assert.equal(result.status, 'failed');
  assert.equal(player.mirrorView()?.volume, 6);
  fake.options.serviceStatus = 200;
  await player.conversation(false);
  assert.equal(await volume(), 0.6);
});
