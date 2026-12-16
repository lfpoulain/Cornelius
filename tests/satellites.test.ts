import assert from 'node:assert/strict';
import { mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import test, { type TestContext } from 'node:test';
import type { WebSocket } from 'ws';
import type { PendingSatelliteView } from '../shared/satellites.js';
import { createApp } from '../server/app.js';
import { openDatabase, ProfileRepository } from '../server/storage.js';
import { SatelliteStore } from '../server/satellites-store.js';
import type { LiveHandlers } from '../server/live/gateway.js';
import type { ConnectClientEvent } from 'openai/resources/live/sideband';

const origin = 'http://localhost';
const password = 'mot-de-passe-test-1234';
const perceptionToken = 'p'.repeat(40);

async function fixture(t: TestContext, options: { now?: () => number } = {}) {
  const imageRoot = mkdtempSync(join(tmpdir(), 'cornelius-satellites-images-'));
  const services = await createApp(
    {
      databasePath: ':memory:',
      openaiKey: 'test-key',
      perceptionToken,
      imageGenerationToken: 'i'.repeat(40),
      adminPassword: password,
      origins: [origin],
      secureCookies: false,
    },
    { timers: false, imageGenerationRoot: imageRoot, now: options.now },
  );
  await services.app.ready();
  const sockets: WebSocket[] = [];
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    for (const socket of services.app.websocketServer.clients) socket.terminate();
    await setImmediate();
    await services.app.close();
    rmdirSync(imageRoot);
  });
  async function admin() {
    const response = await services.app.inject({
      method: 'POST',
      url: '/api/login',
      headers: { origin },
      payload: { password },
    });
    const entry = response.cookies.find((cookie) => cookie.name === 'cornelius_admin')!;
    return `${entry.name}=${entry.value}`;
  }
  /** Messages reçus par une connexion, texte décodé ou trame binaire. */
  function inbox(socket: WebSocket) {
    const received: unknown[] = [];
    const waiters: (() => void)[] = [];
    socket.on('message', (data, binary) => {
      received.push(binary ? Buffer.from(data as Buffer) : JSON.parse(String(data)));
      for (const wake of waiters.splice(0)) wake();
    });
    return {
      received,
      async next(predicate: (message: any) => boolean): Promise<any> {
        const deadline = Date.now() + 2000;
        for (;;) {
          const found = received.find(predicate);
          if (found !== undefined) return found;
          if (Date.now() > deadline) throw new Error('Message attendu non reçu.');
          await new Promise<void>((resolve) => {
            waiters.push(resolve);
            setTimeout(resolve, 50);
          });
        }
      },
    };
  }
  async function satellite(token: string) {
    const socket = await services.app.injectWS('/satellite', {
      headers: { host: 'localhost', authorization: 'Bearer ' + token },
    });
    sockets.push(socket);
    return { socket, ...inbox(socket) };
  }
  async function perception() {
    const socket = await services.app.injectWS('/perception', {
      headers: { host: 'localhost', origin, authorization: 'Bearer ' + perceptionToken },
    });
    sockets.push(socket);
    return { socket, ...inbox(socket) };
  }
  async function camera(token: string, sessionId: string) {
    const socket = await services.app.injectWS('/satellite-camera', {
      headers: {
        host: 'localhost',
        authorization: 'Bearer ' + token,
        'x-cornelius-session': sessionId,
      },
    });
    sockets.push(socket);
    return { socket, ...inbox(socket) };
  }
  // Chaque réveil ouvre une session Live, même sans caméra. Garder la connexion
  // locale pour que le refus d'une clé de test ne mette pas fin à la conversation.
  const sent: ConnectClientEvent[] = [];
  let live!: LiveHandlers;
  const emit = (event: unknown) => live.event(event as Parameters<LiveHandlers['event']>[0]);
  services.live.setGateway({
    async create() {
      throw new Error('WebRTC inattendu');
    },
    attach() {
      throw new Error('Canal latéral inattendu');
    },
    connect(_session, handlers) {
      live = handlers;
      return {
        send(event) {
          sent.push(event);
          if (event.type === 'session.close')
            queueMicrotask(() => emit({ type: 'session.closed', event_id: 'closed', usage: {} }));
        },
        sendAudio() {},
        dispose() {},
      };
    },
  });
  const ready = () =>
    emit({ type: 'session.started', event_id: 'started', session: { id: 'test' } });
  return { ...services, admin, satellite, perception, camera, sent, ready };
}

/** Deux vraies liaisons WebSocket injectées. La perception et le fournisseur sont simulés. */
async function cameraFixture(t: TestContext, cameraAvailable = true) {
  let now = Date.now();
  const f = await fixture(t, { now: () => now });
  const headers = { origin, cookie: await f.admin() };
  const create = async (name: string) =>
    (
      await f.app.inject({
        method: 'POST',
        url: '/api/admin/satellites',
        headers,
        payload: { name },
      })
    ).json();
  const { satellite, token } = await create('Bureau');
  const url = '/api/admin/satellites/' + satellite.id;
  const configure = async (payload: Record<string, unknown>) => {
    const reply = await f.app.inject({ method: 'PATCH', url, headers, payload });
    assert.equal(reply.statusCode, 200, reply.body);
    return reply.json().satellite;
  };
  const worker = await f.perception();
  worker.socket.send(JSON.stringify({ type: 'wake_status', ready: true, detail: null }));
  const audio = await f.satellite(token);
  audio.socket.send(
    JSON.stringify({
      type: 'hello',
      protocol: 1,
      firmware: 'test',
      features: cameraAvailable ? ['camera'] : [],
    }),
  );
  await audio.next((m) => m.type === 'welcome');
  f.controller.setWakeWordEnabled(true);
  const wake = (profileId: string | null = null) =>
    f.controller.satelliteWake({ ...satellite, profileId });
  const start = () => audio.next((m) => m.type === 'camera' && m.state === 'start');
  const stop = () => audio.next((m) => m.type === 'camera' && m.state === 'stop');
  const capture = async () => {
    await configure({ cameraRecognition: true });
    assert.equal(wake(), true);
    f.ready();
    const { sessionId } = await start();
    const camera = await f.camera(token, sessionId);
    camera.socket.send(cameraFrame(1));
    await worker.next((m) => m.type === 'satellite_frame');
    return { camera, sessionId };
  };
  const result = (sourceId: string, sequence: number, ...ids: (string | null)[]) =>
    worker.socket.send(
      JSON.stringify({
        type: 'satellite_result',
        accepted: true,
        sourceId,
        sequence,
        people: ids.map((profileId, i) => ({ trackId: String(i), profileId })),
      }),
    );
  return {
    ...f,
    headers,
    capture,
    create,
    configure,
    token,
    satellite,
    audio,
    worker,
    wake,
    start,
    stop,
    result,
    advance(ms: number) {
      now += ms;
      f.controller.tick();
    },
    revoke: () => f.app.inject({ method: 'POST', url: url + '/token', headers }),
    forget: (id: string) =>
      f.app.inject({ method: 'DELETE', url: '/api/admin/profiles/' + id + '/face', headers }),
  };
}

const cameraFrame = (sequence: number) =>
  Buffer.from([0x43, 0, 0, 0, sequence, 255, 216, 1, 2, 255, 217]);

test('caméra satellite : session et appareil liés, miroir isolé, droits vocaux actualisés puis retirés', async (t) => {
  const f = await cameraFixture(t);
  const other = await f.create('Salon');
  const lea = f.profiles.create('Léa');
  const max = f.profiles.create('Max');
  f.controller.setSessionMode(3);
  const configured = await f.configure({ cameraRecognition: true });
  assert.equal(configured.cameraAvailable, true);
  assert.equal(configured.lowResolutionCamera, false);
  assert.equal(f.wake(), true);
  const { sessionId } = await f.start();
  await assert.rejects(f.camera(other.token, sessionId), /403/u);
  await assert.rejects(f.camera(f.token, 'ancienne-session'), /403/u);
  const camera = await f.camera(f.token, sessionId);
  await assert.rejects(f.camera(f.token, sessionId), /403/u);
  await f.worker.next((m) => m.type === 'camera_enabled' && !m.enabled);
  camera.socket.send(cameraFrame(7));
  const frame = await f.worker.next((m) => m.type === 'satellite_frame');
  assert.deepEqual(frame, {
    type: 'satellite_frame',
    sourceId: sessionId,
    sequence: 7,
    minFacePixels: 72,
    jpeg: cameraFrame(7).subarray(5).toString('base64'),
  });
  f.worker.socket.send(
    JSON.stringify({
      type: 'observation',
      observation: {
        schemaVersion: 1,
        producerBootId: 'miroir',
        sequence: 1,
        observedAt: Date.now(),
        health: 'ok',
        presence: true,
        engaged: true,
        people: [{ trackId: '1', profileId: max.id }],
      },
    }),
  );
  f.result('ancien', 7, max.id);
  f.result(sessionId, 6, max.id);
  await setImmediate();
  assert.equal(f.controller.activeProfile(), null);
  assert.ok(!camera.received.some((m: any) => m.type === 'camera_ack'));
  f.result(sessionId, 7, lea.id);
  await camera.next((m) => m.type === 'camera_ack' && m.sequence === 7);
  assert.equal((await f.stop()).sessionId, sessionId);
  await f.worker.next((m) => m.type === 'satellite_stop' && m.sourceId === sessionId);
  assert.ok(
    f.worker.received
      .slice(f.worker.received.findIndex((m: any) => m.type === 'satellite_stop'))
      .some((m: any) => m.type === 'camera_enabled' && m.enabled),
  );
  assert.equal(f.controller.memoryProfileId(), lea.id);
  const mirror = (await f.app.inject({ method: 'GET', url: '/api/state' })).json().state;
  assert.equal(mirror.session.satellite.id, f.satellite.id);
  assert.equal(mirror.activeProfile, null);
  assert.equal(mirror.dataProfileId, null);
  assert.equal(mirror.selection, 'household');
  // La reconnaissance a précédé la fin de la connexion au fournisseur.
  f.ready();
  const update = f.sent.find((event) => event.type === 'session.update');
  const delegation = update?.session.delegation;
  assert.ok(delegation?.type === 'responses');
  const names = (delegation.responses?.tools ?? []).map((tool) =>
    'name' in tool ? tool.name : '',
  );
  assert.ok(names.some((name) => name.startsWith('memory__')));
  assert.ok(!names.some((name) => /^(vision|image)__/u.test(name)));
  assert.equal(await f.live.visionContext(f.controller.scope(), 'Image du miroir'), false);
  assert.ok(!JSON.stringify(f.sent).includes(frame.jpeg));
  f.audio.socket.send(JSON.stringify({ type: 'session', action: 'end' }));
  await f.audio.next((m) => m.type === 'session' && m.state === 'closed');
  await setImmediate();
  f.result(sessionId, 7, lea.id);
  await setImmediate();
  assert.equal(f.controller.memoryProfileId(), null);
  assert.equal(f.controller.activeProfile(), null);
  await assert.rejects(f.camera(f.token, sessionId), /403/u);
});

test('caméra satellite : 48 px sur demande, huit secondes à partir de la première image', async (t) => {
  const f = await cameraFixture(t);
  const lea = f.profiles.create('Léa');
  await f.configure({ cameraRecognition: true, lowResolutionCamera: true });
  f.wake();
  f.ready();
  const { sessionId } = await f.start();
  const camera = await f.camera(f.token, sessionId);
  f.advance(4000);
  camera.socket.send(cameraFrame(0));
  const frame = await f.worker.next((m) => m.type === 'satellite_frame');
  assert.equal(frame.minFacePixels, 48);
  f.advance(7999);
  assert.ok(!f.audio.received.some((m: any) => m.type === 'camera' && m.state === 'stop'));
  f.advance(1);
  f.result(sessionId, 0, lea.id);
  await f.stop();
  assert.equal(f.controller.activeProfile(), null);
  assert.equal(f.controller.sessionState().phase, 'ready');
});

test('caméra satellite : plusieurs personnes en mode vie privée, la conversation reste au foyer', async (t) => {
  const f = await cameraFixture(t);
  const lea = f.profiles.create('Léa');
  f.controller.setPrivacyMode(true);
  const { sessionId } = await f.capture();
  f.result(sessionId, 1, lea.id, null);
  await f.stop();
  f.result(sessionId, 1, lea.id);
  await setImmediate();
  assert.equal(f.controller.sessionState().phase, 'ready');
  assert.equal(f.controller.activeProfile(), null);
  assert.equal(f.controller.memoryProfileId(), null);
});

test('caméra satellite : une seule image en vol, le son continue en cas de violation', async (t) => {
  const f = await cameraFixture(t);
  const lea = f.profiles.create('Léa');
  const { camera, sessionId } = await f.capture();
  camera.socket.send(cameraFrame(2));
  await f.stop();
  assert.equal(f.worker.received.filter((m: any) => m.type === 'satellite_frame').length, 1);
  f.result(sessionId, 1, lea.id);
  await setImmediate();
  assert.equal(f.controller.sessionState().phase, 'ready');
  assert.equal(f.controller.activeProfile(), null);
  await assert.rejects(f.camera(f.token, sessionId), /403/u);
});

test('caméra satellite : révocation en cours d’analyse, le résultat ne peut plus identifier', async (t) => {
  const f = await cameraFixture(t);
  const lea = f.profiles.create('Léa');
  const { sessionId } = await f.capture();
  assert.equal((await f.revoke()).statusCode, 200);
  await f.stop();
  f.result(sessionId, 1, lea.id);
  await setImmediate();
  assert.equal(f.controller.activeProfile(), null);
  assert.equal(f.controller.sessionState().phase, 'idle');
  await assert.rejects(f.camera(f.token, sessionId), /403/u);
});

test('caméra satellite : un changement de seuil invalide immédiatement le résultat en transit', async (t) => {
  const f = await cameraFixture(t);
  const lea = f.profiles.create('Léa');
  const { sessionId } = await f.capture();
  const response = await f.app.inject({
    method: 'PATCH',
    url: '/api/admin/recognition',
    headers: f.headers,
    payload: { threshold: 0.6 },
  });
  assert.equal(response.statusCode, 200);
  await f.stop();
  f.result(sessionId, 1, lea.id);
  await setImmediate();
  assert.equal(f.controller.activeProfile(), null);
  assert.equal(f.controller.sessionState().phase, 'ready');
});

for (const mode of ['sans consentement', 'ancien firmware', 'profil fixe'] as const) {
  test('caméra satellite : aucune image demandée, ' + mode, async (t) => {
    const f = await cameraFixture(t, mode !== 'ancien firmware');
    const profileId = mode === 'profil fixe' ? f.profiles.create('Léa').id : null;
    if (mode !== 'sans consentement') await f.configure({ cameraRecognition: true, profileId });
    assert.equal(f.wake(profileId), true);
    f.ready();
    await f.audio.next((m) => m.type === 'session' && m.state === 'ready');
    assert.equal(
      f.audio.received.some((m: any) => m.type === 'camera'),
      false,
    );
    if (profileId) assert.equal((await f.forget(profileId)).statusCode, 200);
    assert.equal(f.controller.activeProfile()?.id ?? null, profileId);
    assert.equal(f.controller.sessionState().phase, 'ready');
  });
}

test('caméra satellite : sans image après dix secondes, fermer le canal sans interrompre la voix', async (t) => {
  const f = await cameraFixture(t);
  await f.configure({ cameraRecognition: true });
  f.wake();
  f.ready();
  const { sessionId } = await f.start();
  f.advance(10_000);
  await assert.rejects(f.camera(f.token, sessionId), /403/u);
  assert.equal(f.controller.sessionState().phase, 'ready');
});

for (const reason of ['désactivation', 'oubli du visage']) {
  test('caméra satellite : retrait du profil déjà reconnu après ' + reason, async (t) => {
    const f = await cameraFixture(t);
    const lea = f.profiles.create('Léa');
    const { sessionId } = await f.capture();
    f.result(sessionId, 1, lea.id);
    await f.stop();
    assert.equal(f.controller.dataProfile()?.id, lea.id);
    if (reason === 'désactivation') await f.configure({ cameraRecognition: false });
    else {
      assert.equal((await f.forget(f.profiles.create('Max').id)).statusCode, 200);
      assert.equal(f.controller.memoryProfileId(), lea.id);
      assert.equal((await f.forget(lea.id)).statusCode, 200);
    }
    await f.audio.next((m) => m.type === 'session' && m.state === 'closed');
    await setImmediate();
    assert.equal(f.controller.dataProfile(), null);
    assert.equal(f.controller.memoryProfileId(), null);
  });
}

test('flotte mixte : capacités isolées par satellite et réinitialisées à la reconnexion', async (t) => {
  const f = await fixture(t);
  const headers = { cookie: await f.admin(), origin };
  const devices: {
    token: string;
    satellite: { id: string };
    connection: Awaited<ReturnType<typeof f.satellite>>;
  }[] = [];
  for (const name of ['Ancien', 'Nouveau']) {
    const issued = (
      await f.app.inject({
        method: 'POST',
        url: '/api/admin/satellites',
        headers,
        payload: { name },
      })
    ).json();
    const bindings = Object.fromEntries(
      ['up', 'down', 'left', 'right', 'forward', 'backward', 'wave'].map((g) => [
        g,
        g === 'up' ? 'volume_up' : 'none',
      ]),
    );
    assert.equal(
      (
        await f.app.inject({
          method: 'PUT',
          url: `/api/admin/satellites/${issued.satellite.id}/gestures`,
          headers,
          payload: { enabled: true, bindings },
        })
      ).statusCode,
      200,
    );
    const connection = await f.satellite(issued.token);
    connection.socket.send(
      JSON.stringify({
        type: 'hello',
        protocol: 1,
        firmware: 'compatibility-test',
        ...(name === 'Nouveau' ? { features: ['gestures', 'mic_toggle'] } : {}),
      }),
    );
    await connection.next((m) => m.type === 'welcome');
    devices.push({ ...issued, connection });
  }
  for (const d of devices)
    d.connection.socket.send(JSON.stringify({ type: 'gesture', gesture: 'up' }));
  await devices[1]!.connection.next((m) => m.type === 'settings' && m.volume === 80);
  const list = (await f.app.inject({ url: '/api/admin/satellites', headers })).json().satellites;
  assert.equal(list.find((s: { id: string }) => s.id === devices[0]!.satellite.id).volume, 70);
  assert.equal(list.find((s: { id: string }) => s.id === devices[1]!.satellite.id).volume, 80);
  assert.equal(list.filter((s: { online: boolean }) => s.online).length, 2);
  const modern = devices[1]!;
  const reconnected = await f.satellite(modern.token);
  reconnected.socket.send(
    JSON.stringify({ type: 'hello', protocol: 1, firmware: 'legacy-after-rollback' }),
  );
  await reconnected.next((m) => m.type === 'welcome');
  await new Promise((resolve) => setTimeout(resolve, 720));
  reconnected.socket.send(JSON.stringify({ type: 'gesture', gesture: 'up' }));
  reconnected.socket.send(JSON.stringify({ type: 'mic', muted: true }));
  await setImmediate();
  await setImmediate();
  const status = (
    await f.app.inject({ url: `/api/admin/satellites/${modern.satellite.id}/gestures`, headers })
  ).json();
  assert.equal(status.supported, false);
  const after = (await f.app.inject({ url: '/api/admin/satellites', headers })).json().satellites;
  assert.equal(after.find((s: { id: string }) => s.id === modern.satellite.id).volume, 80);
});

test('registre : jeton montré une fois, empreinte seule gardée, révocation', () => {
  const db = openDatabase(':memory:');
  const profiles = new ProfileRepository(db);
  const store = new SatelliteStore(db, () => 1000);
  const { satellite, token } = store.create('Chambre');
  assert.deepEqual(satellite, {
    id: satellite.id,
    name: 'Chambre',
    profileId: null,
    volume: 70,
    ledColor: '#00ffb4',
    ledBrightness: 6,
    nightLight: false,
    attentive: false,
    cameraRecognition: false,
    lowResolutionCamera: false,
    silenceCloseMs: null,
    createdAt: 1000,
    lastSeenAt: null,
  });
  // Fin de parole propre : gardée à part, retirée par null, effacée avec le satellite.
  assert.equal(store.update(satellite.id, { silenceCloseMs: 5000 })?.silenceCloseMs, 5000);
  assert.equal(store.authenticate(token)?.silenceCloseMs, 5000);
  assert.equal(store.list()[0]?.silenceCloseMs, 5000);
  assert.equal(store.update(satellite.id, { nightLight: false })?.silenceCloseMs, 5000);
  assert.equal(store.update(satellite.id, { silenceCloseMs: null })?.silenceCloseMs, null);
  // Réglages de l’administration : enregistrés, et les autres champs restent intacts.
  const tuned = store.update(satellite.id, {
    ledColor: '#2f7bff',
    ledBrightness: 0,
    nightLight: true,
    attentive: true,
  })!;
  assert.deepEqual(
    [tuned.ledColor, tuned.ledBrightness, tuned.nightLight, tuned.attentive, tuned.volume],
    ['#2f7bff', 0, true, true, 70],
  );
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM satellites').all()).includes(token), false);
  assert.equal(store.authenticate(token)?.id, satellite.id);
  assert.equal(store.authenticate(token + 'x'), null);
  assert.equal(store.authenticate(''), null);
  const renewed = store.renewToken(satellite.id)!;
  assert.equal(store.authenticate(token), null);
  assert.equal(store.authenticate(renewed)?.id, satellite.id);
  // Un profil supprimé détache le satellite sans le supprimer.
  const profile = profiles.create('Léa');
  store.update(satellite.id, { cameraRecognition: true, lowResolutionCamera: true });
  assert.equal(store.authenticate(renewed)?.lowResolutionCamera, true);
  store.update(satellite.id, { profileId: profile.id, volume: 40 });
  assert.equal(store.get(satellite.id)?.profileId, profile.id);
  profiles.delete(profile.id);
  assert.equal(store.get(satellite.id)?.cameraRecognition, false);
  assert.deepEqual(
    [store.get(satellite.id)?.profileId, store.get(satellite.id)?.volume],
    [null, 40],
  );
  assert.equal(store.remove(satellite.id), true);
  assert.equal(store.authenticate(renewed), null);
  db.close();
});

test('administration des satellites : réservée, validée, jeton renouvelable', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.app.inject('/api/admin/satellites')).statusCode, 401);
  const cookie = await f.admin();
  const headers = { cookie, origin };
  const invalid = await f.app.inject({
    method: 'POST',
    url: '/api/admin/satellites',
    headers,
    payload: { name: '   ' },
  });
  assert.equal(invalid.statusCode, 400);
  const created = await f.app.inject({
    method: 'POST',
    url: '/api/admin/satellites',
    headers,
    payload: { name: ' Cuisine ' },
  });
  assert.equal(created.statusCode, 200, created.body);
  const { satellite, token } = created.json();
  assert.equal(satellite.name, 'Cuisine');
  assert.equal(satellite.online, false);
  assert.equal(typeof token, 'string');
  const listed = await f.app.inject({ url: '/api/admin/satellites', headers });
  assert.equal(listed.body.includes(token), false);
  const unknownProfile = await f.app.inject({
    method: 'PATCH',
    url: '/api/admin/satellites/' + satellite.id,
    headers,
    payload: { profileId: 'absent' },
  });
  assert.equal(unknownProfile.statusCode, 400);
  const changed = await f.app.inject({
    method: 'PATCH',
    url: '/api/admin/satellites/' + satellite.id,
    headers,
    payload: { volume: 35 },
  });
  assert.equal(changed.json().satellite.volume, 35);
  const renewed = await f.app.inject({
    method: 'POST',
    url: `/api/admin/satellites/${satellite.id}/token`,
    headers,
  });
  assert.notEqual(renewed.json().token, token);
  await assert.rejects(f.satellite(token), /403/u);
  const removed = await f.app.inject({
    method: 'DELETE',
    url: '/api/admin/satellites/' + satellite.id,
    headers,
  });
  assert.equal(removed.statusCode, 200);
  await assert.rejects(f.satellite(renewed.json().token), /403/u);
});

test('connexion : hello obligatoire et protocole vérifié', async (t) => {
  const f = await fixture(t);
  await assert.rejects(f.satellite('inconnu'), /403/u);
  const cookie = await f.admin();
  const { token } = (
    await f.app.inject({
      method: 'POST',
      url: '/api/admin/satellites',
      headers: { cookie, origin },
      payload: { name: 'Salon' },
    })
  ).json();
  const early = await f.satellite(token);
  early.socket.send(Buffer.alloc(2560));
  const [code] = await once(early.socket, 'close');
  assert.equal(code, 1008);
  const future = await f.satellite(token);
  future.socket.send(JSON.stringify({ type: 'hello', protocol: 99, firmware: '9.0.0' }));
  const [, reason] = await once(future.socket, 'close');
  assert.match(String(reason), /Protocole/u);
});

test('veille : le son suit « listen », la détection revient au satellite', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const { token, satellite } = (
    await f.app.inject({
      method: 'POST',
      url: '/api/admin/satellites',
      headers: { cookie, origin },
      payload: { name: 'Bureau' },
    })
  ).json();
  const worker = await f.perception();
  worker.socket.send(JSON.stringify({ type: 'wake_status', ready: true, detail: null }));
  await setImmediate();
  const device = await f.satellite(token);
  device.socket.send(JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.1.0' }));
  const welcome = await device.next((message) => message.type === 'welcome');
  assert.deepEqual(welcome, {
    type: 'welcome',
    protocol: 1,
    id: satellite.id,
    name: 'Bureau',
    volume: 70,
    features: ['session_end'],
  });
  assert.deepEqual(await device.next((message) => message.type === 'settings'), {
    type: 'settings',
    volume: 70,
    led: { color: '#00ffb4', brightness: 6, nightLight: false },
    attentive: false,
  });
  // Mot d’appel désactivé : le satellite n’envoie rien.
  assert.deepEqual(await device.next((message) => message.type === 'listen'), {
    type: 'listen',
    enabled: false,
  });
  f.controller.setWakeWordEnabled(true);
  await device.next((message) => message.type === 'listen' && message.enabled);
  const start = await worker.next((message) => message.type === 'wake_start');
  device.socket.send(Buffer.alloc(2560, 1));
  const frame: Buffer = await worker.next((message) => Buffer.isBuffer(message));
  assert.deepEqual([frame.length, frame[0], frame[1]], [2562, 0x57, start.slot]);
  worker.socket.send(
    JSON.stringify({ type: 'wake_detected', streamId: start.streamId, score: 0.873 }),
  );
  assert.deepEqual(await device.next((message) => message.type === 'wake'), {
    type: 'wake',
    score: 0.87,
  });
  const listed = await f.app.inject({
    url: '/api/admin/satellites',
    headers: { cookie, origin },
  });
  assert.deepEqual(
    [listed.json().satellites[0].online, listed.json().satellites[0].firmware],
    [true, '0.1.0'],
  );
  // Micro coupé : plus aucune trame n’atteint la perception.
  device.socket.send(JSON.stringify({ type: 'mic', muted: true }));
  await setImmediate();
  const before = worker.received.filter(Buffer.isBuffer).length;
  device.socket.send(Buffer.alloc(2560, 1));
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(worker.received.filter(Buffer.isBuffer).length, before);
  device.socket.terminate();
  await worker.next((message) => message.type === 'wake_end');
});

test('bouton pendant la conversation : seule la conversation de ce satellite se ferme', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const create = async (name: string) =>
    (
      await f.app.inject({
        method: 'POST',
        url: '/api/admin/satellites',
        headers: { cookie, origin },
        payload: { name },
      })
    ).json();
  const bureau = await create('Bureau');
  const salon = await create('Salon');
  const worker = await f.perception();
  worker.socket.send(JSON.stringify({ type: 'wake_status', ready: true, detail: null }));
  await setImmediate();
  const device = await f.satellite(bureau.token);
  device.socket.send(JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.4.0' }));
  const other = await f.satellite(salon.token);
  other.socket.send(JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.4.0' }));
  await device.next((message) => message.type === 'welcome');
  await other.next((message) => message.type === 'welcome');
  f.controller.setWakeWordEnabled(true);
  await device.next((message) => message.type === 'listen' && message.enabled);
  // Flux de veille démarrés dans l’ordre des connexions : le bureau d’abord.
  await worker.next(
    () => worker.received.filter((message: any) => message?.type === 'wake_start').length === 2,
  );
  const start = worker.received.find((message: any) => message?.type === 'wake_start') as {
    streamId: string;
  };
  worker.socket.send(
    JSON.stringify({ type: 'wake_detected', streamId: start.streamId, score: 0.9 }),
  );
  await device.next((message) => message.type === 'wake');
  f.ready();
  assert.equal(f.controller.sessionState().satellite?.id, bureau.satellite.id);
  assert.notEqual(f.controller.sessionState().phase, 'idle');
  // Le bouton d’un autre satellite ne ferme pas la conversation du bureau.
  other.socket.send(JSON.stringify({ type: 'session', action: 'end' }));
  await setImmediate();
  assert.notEqual(f.controller.sessionState().phase, 'idle');
  assert.notEqual(
    f.controller.sessionState().reason,
    'Fin de conversation au bouton du satellite.',
  );
  device.socket.send(JSON.stringify({ type: 'session', action: 'end' }));
  await setImmediate();
  assert.equal(f.controller.sessionState().reason, 'Fin de conversation au bouton du satellite.');
});

test('réglages depuis l’administration : validés, envoyés au satellite connecté', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const headers = { cookie, origin };
  const { token, satellite } = (
    await f.app.inject({
      method: 'POST',
      url: '/api/admin/satellites',
      headers,
      payload: { name: 'Chambre' },
    })
  ).json();
  const url = '/api/admin/satellites/' + satellite.id;
  for (const payload of [
    { ledColor: 'bleu' },
    { ledColor: '#FFFFFF' },
    { ledBrightness: 11 },
    { nightLight: 'oui' },
    { attentive: 1 },
    { cameraRecognition: 'oui' },
    { lowResolutionCamera: 1 },
    { silenceCloseMs: 1000 },
    { silenceCloseMs: 400_000 },
    { silenceCloseMs: '5000' },
  ])
    assert.equal(
      (await f.app.inject({ method: 'PATCH', url, headers, payload })).statusCode,
      400,
      JSON.stringify(payload),
    );
  const device = await f.satellite(token);
  device.socket.send(JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.2.0', aec: true }));
  await device.next((message) => message.type === 'settings');
  const listed = await f.app.inject({ url: '/api/admin/satellites', headers });
  assert.equal(listed.json().satellites[0].aec, true);
  const changed = await f.app.inject({
    method: 'PATCH',
    url,
    headers,
    payload: { volume: 30, ledColor: '#9b5cff', ledBrightness: 2, nightLight: true },
  });
  assert.equal(changed.statusCode, 200, changed.body);
  assert.deepEqual(
    await device.next((message) => message.type === 'settings' && message.led.color === '#9b5cff'),
    {
      type: 'settings',
      volume: 30,
      led: { color: '#9b5cff', brightness: 2, nightLight: true },
      attentive: false,
    },
  );
});

test('association : une reconnexion exige une nouvelle validation de la demande', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const headers = { cookie, origin };
  const pair = async () => {
    const socket = await f.app.injectWS('/satellite/pair', { headers: { host: 'localhost' } });
    t.after(() => socket.terminate());
    const received: any[] = [];
    socket.on('message', (data) => received.push(JSON.parse(String(data))));
    return { socket, received };
  };
  const deviceName = 'cornelius-satellite-b0c6b4';
  const pairRequest = JSON.stringify({
    type: 'pair',
    protocol: 1,
    device: deviceName,
    firmware: '0.2.0',
  });
  const pending = async () =>
    (await f.app.inject({ url: '/api/admin/satellites', headers })).json<{
      pending: PendingSatelliteView[];
      satellites: unknown[];
    }>();
  const invalid = await pair();
  invalid.socket.send(JSON.stringify({ type: 'pair', protocol: 1, device: 'Mauvais Nom!' }));
  assert.equal((await once(invalid.socket, 'close'))[0], 1008);
  const fresh = await pair();
  const waiting = once(fresh.socket, 'message');
  fresh.socket.send(pairRequest);
  await waiting;
  assert.deepEqual([...fresh.received], [{ type: 'waiting' }]);
  const original = (await pending()).pending;
  assert.deepEqual(
    original.map((entry) => entry.device),
    [deviceName],
  );
  const root = '/api/admin/satellites/pending/';
  const previous = root + original[0]!.requestId;
  const identified = once(fresh.socket, 'message');
  assert.equal(
    (await f.app.inject({ method: 'POST', url: previous + '/identify', headers })).statusCode,
    200,
  );
  await identified;
  assert.equal(fresh.received[1]?.type, 'identify');

  const replacement = await pair();
  const reconnected = once(replacement.socket, 'message');
  replacement.socket.send(pairRequest);
  await reconnected;
  const refreshed = (await pending()).pending;
  assert.deepEqual(
    refreshed.map((entry) => entry.device),
    [deviceName],
  );
  assert.notEqual(refreshed[0]!.requestId, original[0]!.requestId);
  const base = root + refreshed[0]!.requestId;

  for (const [method, url] of [
    ['POST', previous + '/identify'],
    ['POST', previous + '/accept'],
    ['DELETE', previous],
    ['POST', root + deviceName + '/accept'],
  ] as const) {
    const stale = await f.app.inject({
      method,
      url,
      headers,
      payload: url.endsWith('/accept') ? { name: 'Chambre' } : undefined,
    });
    assert.equal(stale.statusCode, 404, stale.body);
  }
  assert.deepEqual(await pending(), { satellites: [], pending: refreshed });
  assert.deepEqual([...replacement.received], [{ type: 'waiting' }]);

  const identifiedAgain = once(replacement.socket, 'message');
  assert.equal(
    (await f.app.inject({ method: 'POST', url: base + '/identify', headers })).statusCode,
    200,
  );
  await identifiedAgain;
  assert.equal(replacement.received[1]?.type, 'identify');
  assert.equal(
    (
      await f.app.inject({
        method: 'POST',
        url: base + '/accept',
        headers: { origin },
        payload: { name: 'Chambre' },
      })
    ).statusCode,
    401,
  );
  const credentials = once(replacement.socket, 'message');
  const accepted = await f.app.inject({
    method: 'POST',
    url: base + '/accept',
    headers,
    payload: { name: ' Chambre ' },
  });
  assert.equal(accepted.statusCode, 200, accepted.body);
  await credentials;
  const paired = replacement.received[2]!;
  assert.deepEqual([paired.type, paired.name], ['paired', 'Chambre']);
  // Le jeton reçu ouvre bien la connexion des satellites ; plus rien n’attend.
  const device = await f.satellite(paired.token);
  device.socket.send(JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.2.0' }));
  await device.next((message) => message.type === 'welcome');
  assert.deepEqual(
    (await f.app.inject({ url: '/api/admin/satellites', headers })).json().pending,
    [],
  );
  assert.equal(
    (
      await f.app.inject({
        method: 'POST',
        url: base + '/accept',
        headers,
        payload: { name: 'Bis' },
      })
    ).statusCode,
    404,
  );
});

test('alarmes : un satellite qui sait sonner sonne chez lui, son bouton l’arrête', async (t) => {
  let clock = Date.parse('2026-11-02T08:00:00Z');
  const f = await fixture(t, { now: () => clock });
  const cookie = await f.admin();
  const create = async (name: string) =>
    (
      await f.app.inject({
        method: 'POST',
        url: '/api/admin/satellites',
        headers: { cookie, origin },
        payload: { name },
      })
    ).json();
  const kitchen = await create('Cuisine');
  const old = await create('Garage');
  const timer = (target: string) =>
    f.alarms.create({
      kind: 'timer',
      profileId: null,
      label: 'minuteur',
      time: null,
      date: null,
      days: 0,
      durationMs: 5_000,
      inMinutes: null,
      target,
    });
  const ring = () => {
    clock += 5_000;
    f.alarms.tick();
  };
  const device = await f.satellite(kitchen.token);
  device.socket.send(
    JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.4.0', features: ['ring'] }),
  );
  await device.next((message) => message.type === 'welcome');
  // Ancien firmware, sans « ring » : son minuteur sonne sur le miroir.
  const garage = await f.satellite(old.token);
  garage.socket.send(JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.3.0' }));
  await garage.next((message) => message.type === 'welcome');
  const here = timer(kitchen.satellite.id);
  const there = timer(old.satellite.id);
  ring();
  const first = await device.next((message) => message.type === 'ring');
  assert.deepEqual(first, { type: 'ring', state: 'start', sound: 'bips', soft: false });
  assert.deepEqual(
    f.controller.snapshot().state.alarms!.ringing.map((alarm) => alarm.id),
    [there.id],
  );
  assert.equal(
    garage.received.some((message: any) => message?.type === 'ring'),
    false,
  );

  // Le bouton du satellite arrête ce qui sonne chez lui, pas ailleurs.
  device.socket.send(JSON.stringify({ type: 'ring', action: 'stop' }));
  await device.next((message) => message.type === 'ring' && message.state === 'stop');
  assert.equal(f.alarms.get(here.id)!.state, 'done');
  assert.equal(f.alarms.get(there.id)!.state, 'ringing');

  // Le satellite part pendant qu’un minuteur y sonne : le miroir prend le relais.
  const again = timer(kitchen.satellite.id);
  ring();
  await device.next(
    (message) => message.type === 'ring' && message.state === 'start' && message !== first,
  );
  assert.equal(
    f.controller.snapshot().state.alarms!.ringing.some((alarm) => alarm.id === again.id),
    false,
  );
  device.socket.terminate();
  for (let attempt = 0; attempt < 50; attempt++) {
    if (f.controller.snapshot().state.alarms!.ringing.some((alarm) => alarm.id === again.id)) break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.ok(f.controller.snapshot().state.alarms!.ringing.some((alarm) => alarm.id === again.id));
});

test('satellite sans PAJ : ancien hello accepté, audio disponible, gestes ignorés même configurés', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const headers = { cookie, origin };
  const { token, satellite } = (
    await f.app.inject({
      method: 'POST',
      url: '/api/admin/satellites',
      headers,
      payload: { name: 'Sans capteur' },
    })
  ).json();
  const gestures = {
    enabled: true,
    bindings: Object.fromEntries(
      [
        'up',
        'down',
        'left',
        'right',
        'forward',
        'backward',
        'clockwise',
        'counterclockwise',
        'wave',
      ].map((g) => [g, g === 'up' ? 'volume_up' : 'none']),
    ),
  };
  assert.equal(
    (
      await f.app.inject({
        method: 'PUT',
        url: `/api/admin/satellites/${satellite.id}/gestures`,
        headers,
        payload: gestures,
      })
    ).statusCode,
    200,
  );
  const connection = await f.satellite(token);
  // Legacy firmware does not send the optional capability at all.
  connection.socket.send(
    JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.3.0-fozzy-vm2' }),
  );
  await connection.next((m) => m.type === 'welcome');
  await connection.next((m) => m.type === 'settings');
  connection.socket.send(JSON.stringify({ type: 'gesture', gesture: 'up' }));
  connection.socket.send(JSON.stringify({ type: 'mic', muted: false }));
  await setImmediate();
  await setImmediate();
  const view = (await f.app.inject({ url: '/api/admin/satellites', headers }))
    .json()
    .satellites.find((s: { id: string }) => s.id === satellite.id);
  const config = (
    await f.app.inject({ url: `/api/admin/satellites/${satellite.id}/gestures`, headers })
  ).json();
  assert.equal(view.online, true);
  assert.equal(view.volume, 70);
  assert.equal(config.supported, false);
  assert.equal(config.last, null);
});

test('geste micro : le serveur demande uniquement la coupure', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const headers = { cookie, origin };
  const { token, satellite } = (
    await f.app.inject({
      method: 'POST',
      url: '/api/admin/satellites',
      headers,
      payload: { name: 'Micro gestuel' },
    })
  ).json();
  const bindings = Object.fromEntries(
    [
      'up',
      'down',
      'left',
      'right',
      'forward',
      'backward',
      'clockwise',
      'counterclockwise',
      'wave',
    ].map((g) => [g, g === 'wave' ? 'mic_toggle' : 'none']),
  );
  assert.equal(
    (
      await f.app.inject({
        method: 'PUT',
        url: `/api/admin/satellites/${satellite.id}/gestures`,
        headers,
        payload: { enabled: true, bindings },
      })
    ).statusCode,
    200,
  );
  const c = await f.satellite(token);
  c.socket.send(
    JSON.stringify({
      type: 'hello',
      protocol: 1,
      firmware: '0.3.0-fozzy-gestures2',
      features: ['gestures', 'mic_toggle'],
    }),
  );
  await c.next((m) => m.type === 'welcome');
  c.socket.send(JSON.stringify({ type: 'gesture', gesture: 'wave' }));
  await c.next((m) => m.type === 'mute' && m.muted === true);
  c.socket.send(JSON.stringify({ type: 'mic', muted: true }));
  await new Promise((resolve) => setTimeout(resolve, 750));
  c.socket.send(JSON.stringify({ type: 'gesture', gesture: 'wave' }));
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(
    c.received.some((m: any) => m.type === 'mute' && m.muted === false),
    false,
  );
});

test('geste micro : ancien firmware sans capacité de bascule conserve son état', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const headers = { cookie, origin };
  const { token, satellite } = (
    await f.app.inject({
      method: 'POST',
      url: '/api/admin/satellites',
      headers,
      payload: { name: 'Ancien micro' },
    })
  ).json();
  const bindings = Object.fromEntries(
    [
      'up',
      'down',
      'left',
      'right',
      'forward',
      'backward',
      'clockwise',
      'counterclockwise',
      'wave',
    ].map((g) => [g, g === 'wave' ? 'mic_toggle' : 'none']),
  );
  await f.app.inject({
    method: 'PUT',
    url: `/api/admin/satellites/${satellite.id}/gestures`,
    headers,
    payload: { enabled: true, bindings },
  });
  const c = await f.satellite(token);
  c.socket.send(
    JSON.stringify({
      type: 'hello',
      protocol: 1,
      firmware: '0.3.0-fozzy-gestures1',
      features: ['gestures'],
    }),
  );
  await c.next((m) => m.type === 'welcome');
  c.socket.send(JSON.stringify({ type: 'mic', muted: true }));
  c.socket.send(JSON.stringify({ type: 'gesture', gesture: 'wave' }));
  for (let i = 0; i < 10; i++) {
    await setImmediate();
    const value = (
      await f.app.inject({ url: `/api/admin/satellites/${satellite.id}/gestures`, headers })
    ).json();
    if (value.last) {
      assert.match(value.last.result, /mise à jour du firmware/u);
      assert.equal(
        c.received.some((m: any) => m.type === 'mute'),
        false,
      );
      return;
    }
  }
  assert.fail('Résultat de compatibilité absent');
});

test('volume gestuel à la limite : aucun réglage supplémentaire', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const headers = { cookie, origin };
  const { token, satellite } = (
    await f.app.inject({
      method: 'POST',
      url: '/api/admin/satellites',
      headers,
      payload: { name: 'Volume maximum' },
    })
  ).json();
  await f.app.inject({
    method: 'PATCH',
    url: `/api/admin/satellites/${satellite.id}`,
    headers,
    payload: { volume: 100 },
  });
  const bindings = Object.fromEntries(
    [
      'up',
      'down',
      'left',
      'right',
      'forward',
      'backward',
      'clockwise',
      'counterclockwise',
      'wave',
    ].map((g) => [g, g === 'up' ? 'volume_up' : 'none']),
  );
  await f.app.inject({
    method: 'PUT',
    url: `/api/admin/satellites/${satellite.id}/gestures`,
    headers,
    payload: { enabled: true, bindings },
  });
  const c = await f.satellite(token);
  c.socket.send(
    JSON.stringify({
      type: 'hello',
      protocol: 1,
      firmware: '0.3.0-fozzy-gestures5',
      features: ['gestures'],
    }),
  );
  await c.next((m) => m.type === 'welcome');
  c.socket.send(JSON.stringify({ type: 'gesture', gesture: 'up' }));
  await c.next((m) => m.type === 'settings' && m.volume === 100);
  await setImmediate();
  await setImmediate();
  assert.equal(c.received.filter((m: any) => m.type === 'settings').length, 1);
  assert.equal(
    c.received.some((m: any) => m.type === 'volume'),
    false,
  );
});

test('satellite avec PAJ : événement reçu et affiché en capture seule par défaut', async (t) => {
  const f = await fixture(t);
  const cookie = await f.admin();
  const headers = { cookie, origin };
  const { token, satellite } = (
    await f.app.inject({
      method: 'POST',
      url: '/api/admin/satellites',
      headers,
      payload: { name: 'Avec capteur' },
    })
  ).json();
  const c = await f.satellite(token);
  c.socket.send(
    JSON.stringify({
      type: 'hello',
      protocol: 1,
      firmware: '0.3.0-fozzy-gestures1',
      features: ['gestures'],
    }),
  );
  await c.next((m) => m.type === 'welcome');
  c.socket.send(JSON.stringify({ type: 'gesture', gesture: 'up' }));
  for (let attempt = 0; attempt < 10; attempt++) {
    await setImmediate();
    const view = (
      await f.app.inject({ url: `/api/admin/satellites/${satellite.id}/gestures`, headers })
    ).json();
    if (view.last) {
      assert.equal(view.supported, true);
      assert.equal(view.config.enabled, false);
      assert.equal(view.last.gesture, 'up');
      assert.equal(view.last.result, 'capture');
      return;
    }
  }
  assert.fail('Geste authentifié non reçu');
});
