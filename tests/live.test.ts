import { DiagnosticLog } from '../server/logs.js';
import assert from 'node:assert/strict';
import { compile } from '../shared/validation.js';
import test, { type TestContext } from 'node:test';
import { setImmediate, setTimeout as delay } from 'node:timers/promises';
import type { ConnectClientEvent, ConnectServerEvent } from 'openai/resources/live/sideband';
import type { MediaSessionConfig } from 'openai/resources/live/live';
import { openDatabase, ProfileRepository, SessionPreferences } from '../server/storage.js';
import { SessionController } from '../server/controller.js';
import { LiveTransport } from '../server/live/transport.js';
import { Alarms } from '../server/alarms.js';
import { AlarmsRepository } from '../server/alarms-store.js';
import { AlarmTools } from '../server/alarms-tools.js';
import type { LiveGateway } from '../server/live/gateway.js';
import { createVoiceGateway } from '../server/voice/live-bridge.js';
import type { VoiceEvent } from '../server/voice/provider.js';
import { liveConfiguration } from '../server/live/configuration.js';
import { toolFailure } from '../shared/addons.js';
import type { DelegationMode } from '../shared/delegation.js';
import type { ImageCard } from '../shared/types.js';

function fixture(
  t: TestContext,
  options: {
    mode?: 1 | 2 | 3 | 4;
    delegationMode?: DelegationMode;
    integrations?: ConstructorParameters<typeof LiveTransport>[3];
    voiceRecognition?: boolean;
    cameraConfirms?: boolean;
  } = {},
) {
  const db = openDatabase(':memory:');
  let now = Date.now();
  const profiles = new ProfileRepository(db);
  const sent: ConnectClientEvent[] = [];
  let handlers!: Parameters<LiveGateway['attach']>[1];
  let creates = 0;
  const configs: MediaSessionConfig[] = [];
  const gateway: LiveGateway = {
    async create(config) {
      configs.push(config);
      creates++;
      return { session: { id: 'live_fixture' }, transport: { type: 'webrtc', sdp: 'answer' } };
    },
    attach(_id, value) {
      handlers = value;
      return { send: (event) => sent.push(event), dispose() {} };
    },
  };
  const preferences = new SessionPreferences(db);
  if (options.mode) preferences.setSessionMode(options.mode);
  if (options.delegationMode) preferences.setDelegationMode(options.delegationMode);
  if (options.voiceRecognition) preferences.setVoiceRecognition(true);
  const logs = new DiagnosticLog();
  const live = new LiveTransport(
    gateway,
    () => preferences.getOpenAIBlocked(),
    logs,
    options.integrations,
    () => now,
  );
  const controller = new SessionController(profiles, live, () => now, preferences);
  if (options.cameraConfirms) controller.setCameraConfirms(true);
  live.attach(controller);
  t.after(() => {
    live.dispose();
    db.close();
  });
  let sequence = 0;
  function observe(profileId: string | null = null) {
    controller.heartbeat();
    controller.observe({
      schemaVersion: 1,
      producerBootId: 'camera',
      sequence: ++sequence,
      observedAt: now,
      health: 'ok',
      presence: true,
      engaged: true,
      people: [{ trackId: 'person', profileId }],
    });
  }
  observe();
  now += 900;
  observe();
  if (options.mode === 4) {
    controller.setWakeWordAvailability(true, null);
    assert.equal(controller.wakeDetected(), true);
  }
  const scope = controller.scope();
  async function ready() {
    await live.offer(scope, 'offer');
    handlers.open();
    live.started(scope);
    assert.equal(controller.snapshot().state.session.phase, 'ready');
  }
  const emit = (event: unknown) => handlers.event(event as ConnectServerEvent);
  return {
    db,
    logs,
    profiles,
    live,
    controller,
    sent,
    scope,
    ready,
    emit,
    gateway,
    recognize: (profileId: string) => observe(profileId),
    preferences,
    creates: () => creates,
    configs,
    advance(ms: number) {
      now += ms;
      observe();
      controller.tick();
    },
    openControl: () => handlers.open(),
    fail: () => handlers.failure(),
  };
}
test('Localive transmet les vraies pauses, distingue le diagnostic de la mémoire et relie chaque appel', async (t) => {
  const f = fixture(t, {
    integrations: {
      isLocalive: () => true,
      homeAssistant: {
        tools: () => [],
        handles: (name) => name === 'home_assistant__control',
        run: async () => toolFailure('Pièce ambiguë', 'ambiguous'),
      },
    },
  });
  f.logs.debug.start(() => f.live.stopDebug());
  await f.ready();
  assert.deepEqual((f.configs[0] as unknown as { localive: unknown }).localive, {
    metrics: true,
    transcription: true,
  });
  f.emit({ type: 'voice.user_turn', turn_id: 4, microphone: 'held', silence_ms: 222 });
  f.emit({ type: 'voice.state', state: 'speaking', microphone: 'held' });
  f.advance(1400);
  assert.equal(f.controller.snapshot().state.voiceMicrophone, 'held');
  f.emit({
    type: 'session.input_transcript.delta',
    memory_only: true,
    turn_id: 4,
    delta: 'Allume la pièce',
  });
  f.emit({
    type: 'response.event',
    delegation_id: 'd',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        name: 'home_assistant__control',
        call_id: 'abc',
        arguments: '{"action":"turn_on","room":"pièce de test"}',
      },
    },
  });
  await setImmediate();
  f.emit({ type: 'session.output_transcript.delta', turn_id: 4, delta: 'Quelle pièce ?' });
  f.emit({ type: 'voice.state', state: 'listening', microphone: 'open' });
  f.emit({
    type: 'localive.turn',
    turn_id: 4,
    silence_ms: 222,
    smart_turn_score: 0.91,
    ignored: 'secret inconnu',
  });
  assert.equal(f.controller.snapshot().state.voiceMicrophone, 'open');
  const debug = f.logs.adminSnapshot().entries.filter((e) => e.source === 'debug');
  assert.ok(debug.length >= 6);
  assert.ok(debug.every((e) => e.details.turn === 4));
  assert.match(
    JSON.stringify(debug),
    /Allume la pièce.*pièce de test.*Pièce ambiguë.*Quelle pièce.*0.91/,
  );
  assert.doesNotMatch(JSON.stringify(debug), /secret inconnu/);
  const normal = f.logs.snapshot().entries;
  assert.doesNotMatch(
    JSON.stringify(normal),
    /Allume la pièce|pièce de test|Pièce ambiguë|Quelle pièce/,
  );
  const ha = normal.find((e) => e.event === 'Bilan de l’appel')!;
  assert.equal(ha.details.status, 'failed');
  assert.equal(ha.details.action, 'turn_on');
  assert.equal(ha.details.callId, 'abc');
  assert.equal(debug.find((e) => e.event === 'Résultat d’outil')?.level, 'warn');
  f.logs.debug.stop();
  assert.deepEqual(f.sent.at(-1), {
    type: 'session.update',
    session: { localive: { transcription: false, metrics: false } },
  });
  f.controller.close('Fin');
  assert.equal(f.controller.snapshot().state.voiceMicrophone, undefined);
});

test('le diagnostic reste local et n’ajoute aucune extension à OpenAI', async (t) => {
  const f = fixture(t);
  f.logs.debug.start(() => f.live.stopDebug());
  await f.ready();
  assert.ok(!('localive' in f.configs[0]!));
  f.emit({ type: 'session.input_transcript.delta', delta: 'Demande test' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Première réponse' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'Autre ' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'demande' });
  const messages = f.logs.adminSnapshot().entries.filter((e) => e.source === 'debug');
  assert.deepEqual(
    messages.map((e) => e.details.turn),
    [1, 1, 2],
  );
  assert.equal(messages.at(-1)?.details.message, 'Autre demande');
  for (const phase of ['added', 'done'])
    f.emit({
      type: 'response.event',
      delegation_id: 'd',
      event: {
        type: 'response.output_item.' + phase,
        item: {
          type: 'web_search_call',
          id: 'w',
          status: phase === 'added' ? 'in_progress' : 'completed',
          action: { query: 'test recherche' },
        },
      },
    });
  assert.match(JSON.stringify(f.logs.adminSnapshot()), /test recherche.*Résultat d’outil/);
  assert.match(JSON.stringify(f.logs.adminSnapshot()), /Demande test/);
  f.logs.debug.stop();
  assert.equal(
    f.sent.some((event) => event.type === 'session.update' && 'localive' in event.session),
    false,
  );
});

test('Hermes Live : résultat tardif écarté après changement de profil, sans annuler la tâche distante', async (t) => {
  let resolve!: (value: import('../shared/addons.js').ToolResult) => void;
  let input: Parameters<import('../server/agents.js').Agents['run']>[0] | undefined;
  let received = 0;
  const f = fixture(t, {
    mode: 1,
    integrations: {
      agents: {
        tools: () => [],
        handles: (name) => name.startsWith('agents__'),
        run: async (value) => {
          input = value;
          return new Promise((done) => {
            resolve = done;
          });
        },
        received: () => {
          received++;
        },
      },
    },
  });
  const alice = f.profiles.create('Alice Hermes'),
    bob = f.profiles.create('Bob Hermes');
  await f.ready();
  f.recognize(alice.id);
  f.emit({
    type: 'response.event',
    delegation_id: 'hermes-delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'hermes-call',
        name: 'agents__start',
        arguments: JSON.stringify({ message: 'Demande Alice' }),
      },
    },
  });
  assert.equal(input?.profileId, alice.id);
  f.controller.command({ type: 'select_profile', profileId: bob.id });
  assert.equal(input?.signal.aborted, true);
  resolve({
    schemaVersion: 1,
    status: 'succeeded',
    result: { taskId: 'private-task', output: 'Private Alice result' },
    snapshotId: null,
    actionRunId: null,
    summary: 'Private Alice result',
    error: null,
  });
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(received, 0);
  assert.ok(!JSON.stringify(f.sent).includes('Private Alice result'));
  assert.equal(f.controller.snapshot().state.cards.length, 0);
});

test('Hermes Live : carte réservée à une personne reconnue et découverte actualisée pour Luna', async (t) => {
  const f = fixture(t, {
    mode: 1,
    integrations: {
      agents: {
        tools: () => [
          {
            name: 'agents__start',
            description: 'Agenda disponible',
            parameters: {
              type: 'object',
              properties: {},
              required: [],
              additionalProperties: false,
            },
          },
        ],
        handles: () => true,
        run: async () => {
          throw new Error('unused');
        },
        received: () => {},
      },
    },
  });
  const alice = f.profiles.create('Alice Hermes'),
    bob = f.profiles.create('Bob Hermes');
  await f.ready();
  f.recognize(alice.id);
  const task: import('../shared/agents.js').AgentTaskView = {
    id: 'task-alice',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    status: 'completed',
    persistent: true,
    output: 'Trois idées de sorties.',
    approval: null,
    error: null,
  };
  assert.equal(f.live.deliverAgentTask(bob.id, task), false);
  assert.equal(f.live.deliverAgentTask(alice.id, task), true);
  assert.equal(
    f.controller.snapshot().state.cards[0]?.content.description,
    'Trois idées de sorties.',
  );
  assert.equal(f.live.deliverAgentTask(alice.id, task), false);
  f.live.refreshAgentTools(alice.id);
  const updates = f.sent.filter((e) => e.type === 'session.update');
  assert.match(JSON.stringify(updates.at(-1)), /Agenda disponible/);
  const before = f.sent.length;
  f.live.refreshAgentTools(bob.id);
  assert.equal(f.sent.length, before);
});

test('Hermes Live : un tiers masque la réponse privée mais reçoit un résultat outil explicite', async (t) => {
  let resolve!: (value: import('../shared/addons.js').ToolResult) => void;
  let calls = 0;
  const f = fixture(t, {
    mode: 1,
    integrations: {
      agents: {
        tools: () => [],
        handles: () => true,
        run: async () => {
          calls++;
          return new Promise((done) => {
            resolve = done;
          });
        },
        received: () => {},
      },
    },
  });
  const alice = f.profiles.create('Alice'),
    bob = f.profiles.create('Bob');
  await f.ready();
  f.recognize(alice.id);
  f.emit({
    type: 'response.event',
    delegation_id: 'hermes',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'with-visitor',
        name: 'agents__start',
        arguments: JSON.stringify({ message: 'Demande privée' }),
      },
    },
  });
  assert.equal(calls, 1);
  const stamp = f.controller.snapshot().state.presence.observedAt!;
  f.controller.observe({
    schemaVersion: 1,
    producerBootId: 'camera',
    sequence: 10000,
    observedAt: stamp,
    health: 'ok',
    presence: true,
    engaged: true,
    people: [
      { trackId: 'person', profileId: alice.id },
      { trackId: 'visitor', profileId: bob.id },
    ],
  });
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  resolve({
    schemaVersion: 1,
    status: 'succeeded',
    result: { output: 'SECRET ALICE' },
    snapshotId: null,
    actionRunId: null,
    summary: 'SECRET ALICE',
    error: null,
  });
  await new Promise((done) => setTimeout(done, 0));
  const outputs = f.sent.filter((e) => e.type === 'response.item.create');
  assert.equal(outputs.length, 1);
  assert.ok(!JSON.stringify(outputs).includes('SECRET ALICE'));
  assert.match(JSON.stringify(outputs), /seule et reconnue/);
});

const closed = {
  type: 'session.closed',
  session: { id: 'live_fixture' },
  reason: 'close_requested',
};

test('la création WebRTC conserve le modèle demandé par la passerelle compatible', async (t) => {
  const f = fixture(t);
  Object.assign(f.gateway, { conversationModel: 'gpt-live-1' });
  await f.ready();
  assert.equal(f.configs[0]?.model, 'gpt-live-1');
});

for (const [mode, model, tier, effort, budget] of [
  ['normal', 'gpt-6-luna', 'default', 'none', 512],
  ['fast', 'gpt-6-luna', 'priority', 'none', 512],
  ['ultrafast', 'gpt-6-astra', 'ultrafast', 'low', 4096],
] as const) {
  test(`délégation ${mode} : modèle, vitesse et outils conservés à la création et à l’actualisation`, async (t) => {
    const f = fixture(t, { mode: 1, delegationMode: mode });
    await f.ready();
    const config = f.configs[0]!;
    assert.equal(config.model, 'gpt-live-1.1');
    if (config.delegation?.type !== 'responses') throw new Error('Délégation absente');
    const backend = config.delegation.responses;
    assert.equal(backend.model, model);
    assert.equal(backend.service_tier, tier);
    assert.equal(backend.reasoning?.effort, effort);
    assert.equal(backend.max_output_tokens, budget);
    assert.ok(backend.tools?.some((tool) => tool.type === 'web_search'));
    assert.ok(
      backend.tools?.some((tool) => tool.type === 'function' && tool.name === 'ui__show_luna_card'),
    );
    const profile = f.profiles.create('Alice');
    f.recognize(profile.id);
    f.live.refreshAgentTools(profile.id);
    const update = f.sent.filter((event) => event.type === 'session.update').at(-1);
    assert.ok(update && update.type === 'session.update');
    if (update.session.delegation?.type !== 'responses') throw new Error('Délégation absente');
    assert.ok(update.session.delegation.responses);
    assert.equal(update.session.delegation.responses.model, model);
    assert.equal(update.session.delegation.responses.service_tier, tier);
  });
}

test('Live ouvre une seule session, limite les droits du navigateur et se libère à la clôture du fournisseur', async (t) => {
  const f = fixture(t);
  const first = f.live.offer(f.scope, 'offer');
  const second = f.live.offer(f.scope, 'offer');
  assert.equal(first, second);
  await first;
  assert.equal(f.creates(), 1);
  assert.equal(f.controller.snapshot().state.session.phase, 'connecting');
  f.openControl();
  f.live.started(f.scope);
  assert.equal(f.controller.snapshot().state.session.microphoneEnabled, true);
  f.controller.command({ type: 'stop' });
  assert.equal(f.sent.at(-1)?.type, 'session.close');
  f.emit(closed);
  f.emit(closed);
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
  const config = liveConfiguration();
  assert.deepEqual(config.client?.data_channel.allowed_client_events, []);
  assert.equal(config.store, false);
  assert.equal(config.delegation?.type, 'responses');
  assert.equal((config.delegation as MediaSessionConfig.Responses).responses.model, 'gpt-6-luna');
  assert.equal(
    (config.delegation as MediaSessionConfig.Responses).responses.service_tier,
    'priority',
  );
});
test('consigne des thermostats : consigne de délégation seulement avec home_assistant__climate', () => {
  const tool = (name: string) => ({
    name,
    description: name,
    parameters: { type: 'object', additionalProperties: false, properties: {} },
  });
  const instructions = (names: string[]) => {
    const config = liveConfiguration(names.map(tool));
    return {
      delegation: (config.delegation as MediaSessionConfig.Responses).responses.instructions ?? '',
      live: config.instructions ?? '',
    };
  };
  const without = instructions(['home_assistant__read']);
  assert.ok(!without.delegation.includes('home_assistant__climate'));
  const withClimate = instructions(['home_assistant__climate']);
  assert.match(
    withClimate.delegation,
    /consigne d’un thermostat, appelle home_assistant__climate/u,
  );
  // Le thermostat seul suffit pour que la conversation sache déléguer une demande de maison.
  assert.match(withClimate.live, /allume le salon/u);
});
test('une clôture sans acquittement du fournisseur libère la session et permet une nouvelle', async (t) => {
  const f = fixture(t);
  await f.ready();
  f.controller.command({ type: 'stop' });
  assert.equal(f.sent.at(-1)?.type, 'session.close');
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
  // The provider never acknowledges: the transport watchdog finalizes the session.
  await new Promise((resolve) => setTimeout(resolve, 5_100));
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
  f.controller.command({ type: 'start' });
  const scope = f.controller.scope();
  assert.equal(f.controller.snapshot().state.session.phase, 'connecting');
  await f.live.offer(scope, 'offer');
  assert.equal(f.creates(), 2);
});
test('les fonctions sont dédupliquées et les résultats tardifs ne traversent pas un changement de profil', async (t) => {
  const f = fixture(t);
  await f.ready();
  const card = {
    schemaVersion: 1,
    cardType: 'luna',
    title: 'Test',
    primaryValue: null,
    subtitle: null,
    description: null,
    items: [],
    sources: [],
  };
  const call = {
    type: 'response.event',
    delegation_id: 'delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'call-1',
        name: 'ui__show_luna_card',
        arguments: JSON.stringify(card),
      },
    },
  };
  f.emit(call);
  f.emit(call);
  assert.equal(f.controller.snapshot().state.cards.length, 1);
  assert.equal(f.sent.filter((e) => e.type === 'response.item.create').length, 1);
  const completed = {
    type: 'response.event',
    delegation_id: 'delegation',
    event: {
      type: 'response.completed',
      response: { id: 'response-1', usage: { input_tokens: 100, output_tokens: 10 } },
    },
  };
  f.emit(completed);
  f.emit(completed);
  assert.equal(f.sent.filter((e) => e.type === 'response.create').length, 1);
  const profile = f.profiles.create('Autre personne');
  f.controller.command({ type: 'select_profile', profileId: profile.id });
  f.emit({ ...call, event: { ...call.event, item: { ...call.event.item, call_id: 'late' } } });
  assert.equal(f.controller.snapshot().state.cards.length, 0);
  f.emit(closed);
  assert.equal(f.controller.snapshot().state.session.phase, 'connecting');
});

test('une carte Luna descriptive reçoit une illustration secondaire sans attendre le résultat image', async (t) => {
  let complete!: () => void;
  let prompt = '';
  const f = fixture(t, {
    integrations: {
      imageGeneration: {
        tools: () => [],
        handles: () => false,
        canIllustrateCards: () => true,
        generate: async (_scope, args) => {
          prompt = (args as { prompt: string }).prompt;
          return new Promise((resolve) => {
            complete = () =>
              resolve({
                tool: {
                  schemaVersion: 1,
                  status: 'succeeded',
                  result: null,
                  snapshotId: null,
                  actionRunId: null,
                  summary: 'Image créée.',
                  error: null,
                },
                card: {
                  schemaVersion: 1,
                  cardType: 'image',
                  title: 'Image générée',
                  prompt,
                  imageUrl: '/api/generated-images/11111111-1111-4111-8111-111111111111.webp',
                  model: 'sana-sprint-0.6b',
                  width: 512,
                  height: 512,
                  primaryValue: null,
                  subtitle: null,
                  description: null,
                  items: [],
                  sources: [],
                },
              });
          });
        },
      },
    },
  });
  await f.ready();
  f.emit({
    type: 'response.event',
    delegation_id: 'illustrated-card',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'card-call',
        name: 'ui__show_luna_card',
        arguments: JSON.stringify({
          schemaVersion: 1,
          cardType: 'luna',
          title: 'Les aurores boréales',
          primaryValue: null,
          subtitle: null,
          description: 'Des lumières colorées apparaissent dans le ciel nocturne près des pôles.',
          items: [],
          sources: [],
        }),
      },
    },
  });
  assert.equal(f.controller.snapshot().state.cards.length, 1);
  assert.equal(f.sent.filter((event) => event.type === 'response.item.create').length, 1);
  assert.match(prompt, /aurores boréales/u);
  complete();
  await setImmediate();
  assert.deepEqual(
    f.controller.snapshot().state.cards.map((card) => card.content.cardType),
    ['luna', 'image'],
  );
  assert.equal(f.controller.snapshot().state.cards[1]?.content.title, 'Illustration');
});

test('image__generate affiche sa carte dédiée et renvoie le résultat avant la continuation', async (t) => {
  const f = fixture(t, {
    integrations: {
      imageGeneration: {
        tools: () => [
          {
            name: 'image__generate',
            description: 'Créer une image locale.',
            parameters: {
              type: 'object',
              additionalProperties: false,
              required: ['prompt'],
              properties: { prompt: { type: 'string' } },
            },
          },
        ],
        handles: (name) => name === 'image__generate',
        generate: async () => ({
          tool: {
            schemaVersion: 1,
            status: 'succeeded',
            result: { imageUrl: '/api/generated-images/11111111-1111-4111-8111-111111111111.webp' },
            snapshotId: '11111111-1111-4111-8111-111111111111',
            actionRunId: null,
            summary: 'Image créée.',
            error: null,
          },
          card: {
            schemaVersion: 1,
            cardType: 'image',
            title: 'Image générée',
            prompt: 'Un phare dans la brume',
            imageUrl: '/api/generated-images/11111111-1111-4111-8111-111111111111.webp',
            model: 'flux2-klein-4b',
            width: 512,
            height: 512,
            primaryValue: null,
            subtitle: null,
            description: null,
            items: [],
            sources: [],
          },
        }),
      },
    },
  });
  await f.ready();
  f.emit({
    type: 'response.event',
    delegation_id: 'image-delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'image-call',
        name: 'image__generate',
        arguments: JSON.stringify({ prompt: 'Un phare dans la brume' }),
      },
    },
  });
  f.emit({
    type: 'response.event',
    delegation_id: 'image-delegation',
    event: {
      type: 'response.completed',
      response: { id: 'image-response', output: [] },
    },
  });
  await setImmediate();
  await setImmediate();
  const card = f.controller.snapshot().state.cards[0];
  assert.equal(card?.content.cardType, 'image');
  if (card?.content.cardType !== 'image') return;
  assert.equal(card.content.prompt, 'Un phare dans la brume');
  const output = f.sent.find((event) => event.type === 'response.item.create');
  assert.ok(output);
  const parsed = JSON.parse(String((output as { item: { output: string } }).item.output));
  assert.equal(parsed.status, 'succeeded');
  assert.equal(f.sent.filter((event) => event.type === 'response.create').length, 1);
  // Seule la réponse de Luna annonce l’image : aucun commentaire ni consigne en plus.
  assert.equal(f.sent.filter((event) => event.type === 'session.commentary.append').length, 0);
  assert.equal(f.sent.filter((event) => event.type === 'session.instructions.append').length, 0);
});

test('image__recall réaffiche une image gardée sans relancer de génération', async (t) => {
  let generations = 0;
  const recalled: { args: unknown; profileId: string | null }[] = [];
  const card: ImageCard = {
    schemaVersion: 1,
    cardType: 'image',
    title: 'Image générée',
    prompt: 'Un phare dans la brume',
    imageUrl: '/api/generated-images/22222222-2222-4222-8222-222222222222.webp',
    model: 'sdxl-turbo',
    width: 512,
    height: 512,
    primaryValue: null,
    subtitle: null,
    description: null,
    items: [],
    sources: [],
  };
  const f = fixture(t, {
    integrations: {
      imageGeneration: {
        tools: () => [],
        handles: (name) => name === 'image__generate' || name === 'image__recall',
        generate: async () => {
          generations++;
          throw new Error('aucune génération attendue');
        },
        recall: (args, profileId) => {
          recalled.push({ args, profileId });
          return {
            card,
            tool: {
              schemaVersion: 1,
              status: 'succeeded',
              result: { position: 1, prompt: card.prompt },
              snapshotId: '22222222-2222-4222-8222-222222222222',
              actionRunId: null,
              summary: 'L’image a été réaffichée sur le miroir.',
              error: null,
            },
          };
        },
      },
    },
  });
  await f.ready();
  f.emit({
    type: 'response.event',
    delegation_id: 'recall-delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'recall-call',
        name: 'image__recall',
        arguments: JSON.stringify({ position: null, search: 'phare' }),
      },
    },
  });
  await setImmediate();
  assert.equal(generations, 0);
  assert.deepEqual(recalled, [{ args: { position: null, search: 'phare' }, profileId: null }]);
  assert.equal(f.controller.snapshot().state.cards[0]?.content.cardType, 'image');
  assert.ok(f.sent.some((event) => event.type === 'response.item.create'));
  assert.equal(f.sent.filter((event) => event.type === 'session.commentary.append').length, 0);
});
test('mail__send reçoit l’image affichée et la personne qui parle ; le prompt l’annonce', async (t) => {
  const id = '33333333-3333-4333-8333-333333333333';
  const card: ImageCard = {
    schemaVersion: 1,
    cardType: 'image',
    title: 'Image générée',
    prompt: 'Un phare dans la brume',
    imageUrl: `/api/generated-images/${id}.webp`,
    model: 'sdxl-turbo',
    width: 512,
    height: 512,
    primaryValue: null,
    subtitle: null,
    description: null,
    items: [],
    sources: [],
  };
  const runs: { input: unknown; args: unknown }[] = [];
  const result = (summary: string) => ({
    schemaVersion: 1 as const,
    status: 'succeeded' as const,
    result: null,
    snapshotId: id,
    actionRunId: null,
    summary,
    error: null,
  });
  const f = fixture(t, {
    integrations: {
      imageGeneration: {
        tools: () => [],
        handles: (name) => name === 'image__recall',
        generate: async () => {
          throw new Error('aucune génération attendue');
        },
        recall: () => ({ card, tool: result('L’image a été réaffichée sur le miroir.') }),
      },
      mail: {
        tools: () => [
          {
            name: 'mail__send',
            description: 'Envoyer par e-mail.',
            parameters: { type: 'object', additionalProperties: false, properties: {} },
          },
        ],
        handles: (name) => name === 'mail__send',
        run: async (input, args) => {
          runs.push({ input, args });
          return result('E-mail envoyé à Baptiste, avec l’image.');
        },
      },
    },
  });
  await f.ready();
  const config = f.configs[0]!;
  assert.match(String(config.instructions), /Envoi par e-mail : .*mail__send/u);
  const delegation = (config.delegation as MediaSessionConfig.Responses).responses;
  assert.match(String(delegation.instructions), /« moi » pour la personne qui parle/u);
  assert.ok(delegation.tools?.some((tool) => 'name' in tool && tool.name === 'mail__send'));
  const call = (callId: string, name: string, args: unknown) =>
    f.emit({
      type: 'response.event',
      delegation_id: 'mail-delegation',
      event: {
        type: 'response.output_item.done',
        item: { type: 'function_call', call_id: callId, name, arguments: JSON.stringify(args) },
      },
    });
  call('recall-call', 'image__recall', { position: 1, search: null });
  await setImmediate();
  const args = {
    recipient: 'Baptiste',
    image: true,
    position: null,
    search: null,
    subject: null,
    message: null,
  };
  call('mail-call', 'mail__send', args);
  await setImmediate();
  assert.deepEqual(runs, [
    {
      input: {
        profileId: null,
        profileName: null,
        interactionId: f.scope.interactionId,
        callId: 'mail-call',
        shownImageId: id,
      },
      args,
    },
  ]);
  assert.ok(
    f.sent.some(
      (event) =>
        event.type === 'response.item.create' &&
        JSON.stringify(event).includes('E-mail envoyé à Baptiste'),
    ),
  );
});

test('une date de décès ne déclenche aucun calcul de durée, même avec un ancien appel Localive', async (t) => {
  const f = fixture(t, { integrations: { isLocalive: () => true } });
  await f.ready();
  const direct = f.configs[0]! as ReturnType<typeof liveConfiguration>;
  assert.equal(direct.delegation, undefined);
  assert.match(String(direct.instructions), /uniquement la date/u);
  assert.match(String(direct.instructions), /personnalité publique.*web_search/u);
  assert.doesNotMatch(JSON.stringify(direct), /date__difference/);
  const args = { from: '2009-06-25', to: '2026-12-16' };
  f.emit({
    type: 'response.event',
    delegation_id: 'dates',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'duration',
        name: 'date__difference',
        arguments: JSON.stringify(args),
      },
    },
  });
  const outputs = f.sent.filter((event) => event.type === 'response.item.create');
  assert.equal(outputs.length, 1);
  const { item } = outputs[0] as { item: { call_id: string; output: string } };
  assert.equal(item.call_id, 'duration');
  assert.notEqual(JSON.parse(item.output).status, 'succeeded');
  assert.equal(f.controller.displayedCards().length, 0);
});

test('alarms__set règle un minuteur, affiche sa carte et rend l’heure à redire', async (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const alarms = new Alarms(new AlarmsRepository(db), 'Europe/Paris');
  const f = fixture(t, { integrations: { alarms: new AlarmTools(alarms) } });
  await f.ready();
  const config = f.configs[0]!;
  assert.match(String(config.instructions), /Réveils, minuteurs et rappels : .*alarms__set/u);
  const delegation = (config.delegation as MediaSessionConfig.Responses).responses;
  assert.match(String(delegation.instructions), /Reprends atLocal et inWords tels quels/u);
  for (const name of ['alarms__set', 'alarms__list', 'alarms__cancel'])
    assert.ok(delegation.tools?.some((tool) => 'name' in tool && tool.name === name));
  f.emit({
    type: 'response.event',
    delegation_id: 'alarms-delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'alarms-call',
        name: 'alarms__set',
        arguments: JSON.stringify({
          kind: 'timer',
          time: null,
          date: null,
          inMinutes: null,
          durationSeconds: 600,
          days: [],
          label: 'pâtes',
          owner: 'foyer',
        }),
      },
    },
  });
  await setImmediate();
  const [timer] = alarms.active(null);
  assert.equal(timer?.label, 'pâtes');
  assert.equal(timer?.target, 'mirror');
  const card = f.controller.snapshot().state.cards[0]?.content;
  assert.equal(card?.cardType === 'luna' && card.title, 'Minuteur lancé');
  assert.ok(
    f.sent.some(
      (event) =>
        event.type === 'response.item.create' &&
        JSON.stringify(event).includes('Minuteur « pâtes » de 10 min lancé'),
    ),
  );
});

test('satellite__volume : proposé au satellite seulement, consigne ajoutée', (t) => {
  const tool = {
    name: 'satellite__volume',
    description: 'Volume.',
    parameters: { type: 'object', additionalProperties: false, required: [], properties: {} },
  };
  const config = liveConfiguration([tool], undefined, undefined, { voiceOnly: true });
  assert.match(String(config.instructions), /Volume : .*satellite__volume/u);
  assert.match(
    String((config.delegation as MediaSessionConfig.Responses).responses.instructions),
    /appelle satellite__volume avec level/u,
  );
  const f = fixture(t);
  f.live.attachSatelliteVolume(() => {
    throw new Error('jamais appelé');
  });
  // Conversation du miroir : l’outil n’est pas proposé.
  return f.ready().then(() => {
    const tools = (f.configs[0]!.delegation as MediaSessionConfig.Responses).responses.tools ?? [];
    assert.ok(!tools.some((entry) => 'name' in entry && entry.name === 'satellite__volume'));
  });
});

test('conversation__end : proposé avec le mot de fin, il ferme après la réponse', async (t) => {
  const f = fixture(t);
  await f.ready();
  const without = (f.configs[0]!.delegation as MediaSessionConfig.Responses).responses;
  assert.ok(!without.tools?.some((tool) => 'name' in tool && tool.name === 'conversation__end'));
  assert.doesNotMatch(String(f.configs[0]!.instructions), /conversation__end/u);
  f.controller.setEndWord(true);
  const config = liveConfiguration(
    [
      {
        name: 'conversation__end',
        description: 'Fermer la conversation.',
        parameters: { type: 'object', additionalProperties: false, required: [], properties: {} },
      },
    ],
    undefined,
  );
  assert.match(
    String(config.instructions),
    /Fin de conversation : .*« merci ».*conversation__end/u,
  );
  assert.match(
    String((config.delegation as MediaSessionConfig.Responses).responses.instructions),
    /appelle conversation__end sans argument/u,
  );
  f.emit({
    type: 'response.event',
    delegation_id: 'end-delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'end-call',
        name: 'conversation__end',
        arguments: '{}',
      },
    },
  });
  await setImmediate();
  assert.ok(
    f.sent.some(
      (event) =>
        event.type === 'response.item.create' &&
        JSON.stringify(event).includes('Ne dis rien de plus.'),
    ),
  );
  assert.ok(
    f.logs.snapshot().entries.some((entry) => entry.event === 'Fin de conversation demandée'),
  );
  f.advance(1000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  f.advance(2000);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
  assert.equal(f.controller.snapshot().state.session.reason, 'Fin de conversation demandée.');
});

test('mot de fin reconnu dans la transcription, sans attendre l’outil', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  // La phrase arrive par morceaux ; Cornelius répond « avec plaisir » sans déléguer.
  f.emit({ type: 'session.input_transcript.delta', delta: 'Merci ' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'beaucoup, c’est tout.' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Avec plaisir.' });
  assert.ok(
    f.logs
      .snapshot()
      .entries.some(
        (entry) =>
          entry.event === 'Fin de conversation demandée' &&
          (entry.details as { source?: string }).source === 'transcription',
      ),
  );
  f.advance(1000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  f.advance(2000);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
  assert.equal(f.controller.snapshot().state.session.reason, 'Fin de conversation demandée.');
});

test('formule de fin du foyer reconnue dans la transcription et donnée au modèle', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  f.controller.setEndPhrases(['C’est bon Jarvis']);
  assert.deepEqual(new SessionPreferences(f.db).getEndPhrases(), ['C’est bon Jarvis']);
  assert.deepEqual(f.controller.snapshot().state.endPhrases, ['C’est bon Jarvis']);
  await f.ready();
  assert.match(
    String(f.configs[0]!.instructions),
    /Formules de fin propres au foyer.*C’est bon Jarvis/u,
  );
  f.emit({ type: 'session.input_transcript.delta', delta: 'C’est bon, Jarvis.' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Très bien.' });
  f.advance(1000);
  f.advance(2000);
  assert.equal(f.controller.snapshot().state.session.reason, 'Fin de conversation demandée.');
});

test('mot de fin : « merci, et la météo ? » ne ferme pas, ni un mot de fin désactivé', async (t) => {
  const f = fixture(t);
  await f.ready();
  f.emit({ type: 'session.input_transcript.delta', delta: 'Merci.' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Avec plaisir.' });
  f.controller.setEndWord(true);
  f.emit({ type: 'session.input_transcript.delta', delta: 'Merci, et la météo ?' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Je regarde.' });
  f.advance(1000);
  f.advance(5000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
});

test('mot de fin : une vraie demande juste après « merci » l’annule', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  f.emit({ type: 'session.input_transcript.delta', delta: 'Merci.' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Avec plaisir.' });
  f.advance(1000);
  // Une hésitation ne compte pas ; la vraie demande, si.
  f.emit({ type: 'session.input_transcript.delta', delta: 'Euh…' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Oui ?' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'Ah, et la météo de demain ?' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Demain, du soleil.' });
  assert.ok(
    f.logs.snapshot().entries.some((entry) => entry.event === 'Fin de conversation annulée'),
  );
  f.advance(1000);
  f.advance(12_000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
});

test('mot de fin : transcription arrivée après le début de la réponse', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  // Cornelius répond avant que la transcription de « merci » n’arrive.
  f.emit({ type: 'session.output_transcript.delta', delta: 'Avec plaisir.' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'Merci, ' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'c’est tout.' });
  await delay(800);
  assert.ok(
    f.logs
      .snapshot()
      .entries.some(
        (entry) =>
          entry.event === 'Fin de conversation demandée' &&
          (entry.details as { source?: string }).source === 'transcription',
      ),
  );
  // « Merci » ne préfixe pas la phrase suivante : elle est examinée seule.
  f.emit({ type: 'session.input_transcript.delta', delta: 'Au revoir.' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'À bientôt.' });
  f.advance(1000);
  f.advance(2000);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
  assert.equal(f.controller.snapshot().state.session.reason, 'Fin de conversation demandée.');
});

test('mot de fin : une confirmation après « merci » n’annule pas la fin', async (t) => {
  for (const confirmation of ['Non, c’est bon.', 'D’accord.', 'Parfait.', 'Non merci.', 'Super.']) {
    const f = fixture(t);
    f.controller.setEndWord(true);
    await f.ready();
    f.emit({ type: 'session.input_transcript.delta', delta: 'Merci.' });
    f.emit({ type: 'session.output_transcript.delta', delta: 'Avec plaisir. Autre chose ?' });
    f.advance(1000);
    f.emit({ type: 'session.input_transcript.delta', delta: confirmation });
    f.emit({ type: 'session.output_transcript.delta', delta: 'Très bien.' });
    assert.ok(
      !f.logs.snapshot().entries.some((entry) => entry.event === 'Fin de conversation annulée'),
      confirmation,
    );
    f.advance(1000);
    f.advance(2000);
    assert.equal(f.controller.snapshot().state.session.phase, 'closing', confirmation);
  }
});

test('conversation__end avant la transcription de la phrase : elle ne l’annule pas', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  f.emit({ type: 'session.output_transcript.delta', delta: 'C’est fait. Autre chose ?' });
  f.advance(2000);
  // « Non, rien d’autre. » : le modèle délègue et ferme avant que la phrase ne soit transcrite.
  f.emit({ type: 'session.delegation.created', delegation_id: 'end-delegation' });
  f.emit({
    type: 'response.event',
    delegation_id: 'end-delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'end-call',
        name: 'conversation__end',
        arguments: '{}',
      },
    },
  });
  await setImmediate();
  f.emit({ type: 'session.output_transcript.delta', delta: 'Bonne journée.' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'Non, rien d’autre.' });
  await delay(800);
  assert.ok(
    !f.logs.snapshot().entries.some((entry) => entry.event === 'Fin de conversation annulée'),
  );
  f.advance(1000);
  f.advance(2000);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');

  // Une vraie demande transcrite après la fin demandée par l'outil l'annule toujours.
  const g = fixture(t);
  g.controller.setEndWord(true);
  await g.ready();
  g.emit({ type: 'session.input_transcript.delta', delta: 'Non, rien d’autre.' });
  g.emit({ type: 'session.delegation.created', delegation_id: 'end-delegation' });
  g.emit({
    type: 'response.event',
    delegation_id: 'end-delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'end-call',
        name: 'conversation__end',
        arguments: '{}',
      },
    },
  });
  await setImmediate();
  g.emit({ type: 'session.output_transcript.delta', delta: 'Bonne journée.' });
  // Une vraie relance suppose d'avoir entendu la réponse : elle commence plus tard.
  g.advance(1600);
  g.emit({ type: 'session.input_transcript.delta', delta: 'Ah, et la météo de demain ?' });
  await delay(800);
  assert.ok(
    g.logs.snapshot().entries.some((entry) => entry.event === 'Fin de conversation annulée'),
  );
});

test('mot de fin : une demande enchaînée vite, transcrite en retard, l’annule par son outil', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  const call = (delegation: string, callId: string, name: string) => {
    f.emit({ type: 'session.delegation.created', delegation_id: delegation });
    f.emit({
      type: 'response.event',
      delegation_id: delegation,
      event: {
        type: 'response.output_item.done',
        item: { type: 'function_call', call_id: callId, name, arguments: '{}' },
      },
    });
  };
  // « Merci. Ah, et la météo de demain ? » : les deux phrases collées, transcrites dans la
  // fenêtre de retard de l'outil ; seule la délégation météo dit qu'il reste une demande.
  call('fin', 'end-call', 'conversation__end');
  await setImmediate();
  f.emit({ type: 'session.output_transcript.delta', delta: 'Avec plaisir.' });
  f.advance(600);
  f.emit({ type: 'session.input_transcript.delta', delta: 'Merci. Ah, et la météo de demain ?' });
  call('meteo', 'meteo-call', 'weather__read');
  await setImmediate();
  assert.ok(
    f.logs
      .snapshot()
      .entries.some(
        (entry) =>
          entry.event === 'Fin de conversation annulée' &&
          (entry.details as { source?: string }).source === 'outil',
      ),
  );
  f.advance(12_000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
});

test('mot de fin : « Oui. » après « Autre chose ? » retient la conversation', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  f.emit({ type: 'session.input_transcript.delta', delta: 'Merci.' });
  f.emit({ type: 'session.delegation.created', delegation_id: 'fin' });
  f.emit({
    type: 'response.event',
    delegation_id: 'fin',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'end-call',
        name: 'conversation__end',
        arguments: '{}',
      },
    },
  });
  await setImmediate();
  f.emit({ type: 'session.output_transcript.delta', delta: 'Avec plaisir. Autre chose ?' });
  f.advance(1000);
  f.emit({ type: 'session.input_transcript.delta', delta: 'Oui.' });
  await delay(800);
  assert.ok(
    f.logs.snapshot().entries.some((entry) => entry.event === 'Fin de conversation annulée'),
  );
  f.advance(3000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');

  // « Non merci. » à la même question confirme la fin.
  const g = fixture(t);
  g.controller.setEndWord(true);
  await g.ready();
  g.emit({ type: 'session.input_transcript.delta', delta: 'Merci.' });
  g.emit({ type: 'session.output_transcript.delta', delta: 'Avec plaisir. Autre chose ?' });
  g.advance(1000);
  g.emit({ type: 'session.input_transcript.delta', delta: 'Non merci.' });
  await delay(800);
  g.advance(1000);
  g.advance(2000);
  assert.equal(g.controller.snapshot().state.session.phase, 'closing');
});

test('conversation__end : transcription en retard à chaque tour, la fin tient', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  const call = (id: string) => {
    f.emit({ type: 'session.delegation.created', delegation_id: id });
    f.emit({
      type: 'response.event',
      delegation_id: id,
      event: {
        type: 'response.output_item.done',
        item: {
          type: 'function_call',
          call_id: `${id}-call`,
          name: 'conversation__end',
          arguments: '{}',
        },
      },
    });
  };
  // Premier tour : la délégation précède la transcription de « Allume le salon ».
  f.emit({ type: 'session.delegation.created', delegation_id: 'salon' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'C’est fait. Autre chose ?' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'Allume le salon.' });
  await delay(800);
  f.advance(3000);
  // Deuxième tour, toujours en retard : « Non, rien d’autre. » arrive après la fermeture.
  call('fin');
  await setImmediate();
  f.emit({ type: 'session.output_transcript.delta', delta: 'Bonne journée.' });
  f.advance(300);
  f.emit({ type: 'session.input_transcript.delta', delta: 'Non, rien d’autre.' });
  await delay(800);
  assert.ok(
    !f.logs.snapshot().entries.some((entry) => entry.event === 'Fin de conversation annulée'),
  );
  f.advance(1000);
  f.advance(2000);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
});

test('mot de fin : réponse à une question transcrite après le début de la réponse suivante', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  f.emit({ type: 'session.output_transcript.delta', delta: 'Comment vas-tu ?' });
  f.advance(3000);
  // La réponse à « Bien, merci. » commence avant que la phrase ne soit transcrite.
  f.emit({ type: 'session.output_transcript.delta', delta: 'Tant mieux. ' });
  f.emit({ type: 'session.input_transcript.delta', delta: 'Bien, merci.' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Que veux-tu faire ?' });
  await delay(800);
  f.advance(1000);
  f.advance(12_000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
});

test('mot de fin : réponse à une question ou alarme qui sonne, le serveur ne ferme pas', async (t) => {
  const f = fixture(t);
  f.controller.setEndWord(true);
  await f.ready();
  f.emit({ type: 'session.output_transcript.delta', delta: 'Comment vas-tu ?' });
  // « Bien, merci. » est une phrase de fin : seule la garde « question » la retient.
  f.emit({ type: 'session.input_transcript.delta', delta: 'Bien, merci.' });
  f.emit({ type: 'session.output_transcript.delta', delta: 'Tant mieux.' });
  f.advance(1000);
  f.advance(12_000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');

  let ringing = true;
  const alarms = {
    tools: () => [],
    handles: () => false,
    ringing: () => ringing,
    run: () => {
      throw new Error('jamais appelé');
    },
  };
  const g = fixture(t, { integrations: { alarms } });
  g.controller.setEndWord(true);
  await g.ready();
  // « C’est bon » arrête ce qui sonne (alarms__respond), pas la conversation.
  g.emit({ type: 'session.input_transcript.delta', delta: 'C’est bon, merci.' });
  g.emit({ type: 'session.output_transcript.delta', delta: 'Réveil arrêté.' });
  g.advance(1000);
  g.advance(12_000);
  assert.equal(g.controller.snapshot().state.session.phase, 'ready');
  ringing = false;
  g.emit({ type: 'session.input_transcript.delta', delta: 'Merci, au revoir.' });
  g.emit({ type: 'session.output_transcript.delta', delta: 'Au revoir.' });
  g.advance(1000);
  g.advance(2000);
  assert.equal(g.controller.snapshot().state.session.reason, 'Fin de conversation demandée.');
});

test('conversation__end désactivé : l’appel est refusé et la conversation continue', async (t) => {
  const f = fixture(t);
  await f.ready();
  f.emit({
    type: 'response.event',
    delegation_id: 'end-delegation',
    event: {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        call_id: 'end-call',
        name: 'conversation__end',
        arguments: '{}',
      },
    },
  });
  await setImmediate();
  f.advance(15_000);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
});

test('une alarme qui sonne est annoncée une fois par conversation, sans se bousculer', async (t) => {
  const f = fixture(t);
  assert.equal(f.live.deliverAlarmNotice('ringing:a:1', 'Le réveil sonne.'), 'busy');
  await f.ready();
  // Ce qui sonne dans la cuisine ne se dit pas dans la conversation du miroir.
  assert.equal(f.live.deliverAlarmNotice('ringing:c:1', 'Ça sonne.', 'cuisine'), 'busy');
  assert.equal(f.live.deliverAlarmNotice('ringing:a:1', 'Le réveil sonne.'), 'delivered');
  assert.equal(f.live.deliverAlarmNotice('ringing:a:1', 'Le réveil sonne.'), 'seen');
  // Une seconde annonce attend que la première ait été dite.
  assert.equal(f.live.deliverAlarmNotice('missed:b:2', 'Rappel manqué.'), 'busy');
  assert.equal(
    f.sent.filter(
      (event) => event.type === 'session.commentary.append' && event.content === 'Le réveil sonne.',
    ).length,
    1,
  );
});

test('un arrêt avant toute création distante clôture sans appel fournisseur', async (t) => {
  const f = fixture(t);
  f.controller.command({ type: 'stop' });
  await Promise.resolve();
  assert.equal(f.creates(), 0);
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
  assert.throws(() => f.live.offer(f.scope, 'late'), /périmée/);
});

test('le prompt d’ouverture ne précharge pas les modules et accepte la vision datée', (t) => {
  fixture(t);
  const config = liveConfiguration();
  const instructions = String((config as { instructions?: string }).instructions);
  assert.match(
    instructions,
    /d’un appel d’outil ou, pour la scène seulement, d’une description caméra datée/u,
  );
  assert.match(instructions, /description des outils/u);
  assert.doesNotMatch(instructions, /contexte contient/u);
  assert.doesNotMatch(instructions, /sans attendre/u);
  const serialized = JSON.stringify(config);
  assert.doesNotMatch(serialized, /profileName/u);
  assert.doesNotMatch(serialized, /ContextSnapshot/u);
  const delegation = (config.delegation as MediaSessionConfig.Responses).responses;
  assert.match(
    String(delegation.instructions),
    /d’un appel d’outil ou, pour la scène seulement, d’une description caméra datée/u,
  );
  assert.doesNotMatch(String(delegation.instructions), /contexte de référence/iu);
});

test('les schémas d’outils conservent leurs propriétés obligatoires', (t) => {
  fixture(t);
  const config = liveConfiguration();
  const tools = (config.delegation as MediaSessionConfig.Responses).responses.tools!;
  for (const tool of tools) {
    if (tool.type !== 'function') continue;
    assert.equal(tool.name, 'ui__show_luna_card');
    const validate = compile(tool.parameters!);
    const input = {
      schemaVersion: 1,
      cardType: 'luna',
      title: 'Bonjour',
      primaryValue: null,
      subtitle: null,
      description: null,
      items: [],
      sources: [],
    };
    assert.equal(validate(input), true, JSON.stringify(validate.errors));
    assert.equal(validate({ ...input, schemaVersion: 2 }), false);
  }
});

test('une création distante terminée après l’arrêt est fermée sans devenir prête', async (t) => {
  const f = fixture(t);
  let resolve!: (value: Awaited<ReturnType<LiveGateway['create']>>) => void;
  f.gateway.create = () =>
    new Promise((done) => {
      resolve = done;
    });
  const offer = f.live.offer(f.scope, 'offer');
  f.controller.command({ type: 'stop' });
  resolve({ session: { id: 'late_remote' }, transport: { type: 'webrtc', sdp: 'answer' } });
  await offer;
  f.openControl();
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
  assert.equal(f.sent.at(-1)?.type, 'session.close');
  const stopped = f.live.shutdown();
  await Promise.resolve();
  f.emit(closed);
  await stopped;
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
});

test('un refus HTTP explicite ferme la session sans laisser de contrôle ouvert', async (t) => {
  const f = fixture(t);
  f.gateway.create = async () => {
    throw Object.assign(new Error('Unauthorized'), { status: 401 });
  };
  await assert.rejects(f.live.offer(f.scope, 'offer'), /401/);
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
  assert.match(f.controller.sessionState().reason ?? '', /refusée par OpenAI \(401\)/u);
});

test('une conversation perdue sur une panne le reste jusqu’à la suivante ; une fin voulue, non', async (t) => {
  const f = fixture(t);
  const failure = () => f.controller.snapshot().state.session.failure;
  const create = f.gateway.create;
  f.gateway.create = async () => {
    throw Object.assign(new Error('Unauthorized'), { status: 401 });
  };
  await assert.rejects(f.live.offer(f.scope, 'offer'), /401/);
  assert.match(failure()!.reason, /refusée par OpenAI \(401\)/u);
  assert.equal(failure()!.opened, false);
  assert.equal(failure()!.provider, true);
  f.gateway.create = create;
  f.controller.command({ type: 'start' });
  assert.equal(failure(), null);
  f.controller.command({ type: 'stop' });
  assert.equal(failure(), null);
});

test('Mistral et xAI : la raison écrite par le pont vocal est gardée', async (t) => {
  const f = fixture(t);
  f.gateway.provider = 'mistral';
  await f.live.offer(f.scope, 'offer');
  f.openControl();
  f.live.started(f.scope);
  const message = 'Mistral a refusé la création de la session (401). Vérifiez la clé.';
  f.emit({ type: 'error', error: { code: 'mistral_session_create_failed', message } });
  const { failure } = f.controller.snapshot().state.session;
  assert.equal(failure!.reason, message);
  assert.equal(failure!.opened, true);
});

test('un refus Localive indique le serveur et son jeton sans incriminer OpenAI', async (t) => {
  const f = fixture(t);
  f.gateway.provider = 'localive';
  f.gateway.create = async () => {
    throw Object.assign(new Error('Unauthorized'), { status: 401 });
  };
  await assert.rejects(f.live.offer(f.scope, 'offer'), /401/);
  const reason = f.controller.sessionState().reason ?? '';
  assert.match(reason, /Localive.*401.*jeton/u);
  assert.doesNotMatch(reason, /OpenAI|quota/u);
  assert.equal(
    f.controller.snapshot().state.session.failure!.reason,
    'Conversation refusée par Localive (401). Vérifiez l’adresse du serveur et le jeton s’il en exige un.',
  );
  const entries = f.logs.snapshot().entries;
  for (const event of ['Offre média reçue', 'Connexion Live impossible'])
    assert.equal(entries.find((entry) => entry.event === event)?.source, 'localive');
});

test('une panne nomme le serveur compatible choisi, et dit en clair quoi vérifier', async (t) => {
  const f = fixture(t, { integrations: { usesCompatibleServer: () => true } });
  const reason = () => f.controller.snapshot().state.session.failure?.reason;
  const create = f.gateway.create;
  f.gateway.create = async () => {
    throw Object.assign(new Error('Unauthorized'), { status: 401 });
  };
  await assert.rejects(f.live.offer(f.scope, 'offer'), /401/);
  assert.match(reason()!, /^Conversation refusée par votre serveur Live \(401\)\..*jeton/u);
  f.gateway.create = async () => {
    throw new Error('fetch failed');
  };
  f.controller.command({ type: 'start' });
  await assert.rejects(f.live.offer(f.controller.scope(), 'offer'), /impossible/u);
  assert.match(reason()!, /^Connexion à votre serveur Live impossible\./u);
  f.advance(5_100);
  f.gateway.create = create;
  // La liaison tombe en pleine conversation.
  const connections: Parameters<LiveGateway['attach']>[1][] = [];
  const attach = f.gateway.attach;
  f.gateway.attach = (id, handlers) => {
    connections.push(handlers);
    return attach(id, handlers);
  };
  f.controller.command({ type: 'start' });
  const scope = f.controller.scope();
  await f.live.offer(scope, 'offer');
  f.openControl();
  f.live.started(scope);
  connections[0]!.failure();
  assert.match(reason()!, /^Liaison avec votre serveur Live coupée\./u);
  assert.equal(f.controller.snapshot().state.session.failure!.opened, true);
});

test('un serveur compatible reconnu comme Localive est identifié dans le journal de la session', async (t) => {
  let detected = false;
  const f = fixture(t, {
    integrations: {
      isLocalive: () => detected,
      waitForReply: () => false,
      onLocaliveDetected: () => {
        detected = true;
      },
    },
  });
  assert.equal(f.live.usesLocalive(), false);
  await f.ready();
  f.emit({ type: 'session.started', session: { id: 'local', model: 'localive' } });
  f.emit({
    type: 'response.event',
    delegation_id: 'delegate',
    event: { type: 'response.completed', response: { id: 'answer', output: [] } },
  });
  const entries = f.logs.snapshot().entries;
  for (const event of ['session.started', 'response.completed'])
    assert.equal(entries.find((entry) => entry.event === event)?.source, 'localive');
  assert.equal(f.live.provider(), 'openai');
  assert.equal(f.live.usesLocalive(), true);
  const update = f.sent.find(
    (event) => event.type === 'session.update' && 'instructions' in event.session,
  );
  if (update?.type !== 'session.update') return assert.fail('mise à jour directe absente');
  assert.ok('instructions' in update.session && typeof update.session.instructions === 'string');
  assert.doesNotMatch(update.session.instructions, /date__difference/);
  assert.doesNotMatch(update.session.instructions, /Delegation policy|délègue/);
  assert.ok('localive' in update.session);
  assert.deepEqual(update.session.localive, {
    wait_for_reply: false,
    wait_for_reply_scope: 'solo',
    transcription: false,
  });
  assert.deepEqual(update.session.delegation, {
    type: 'responses',
    responses: { instructions: '' },
  });
  assert.ok('tools' in update.session);
});

test('les compteurs audio suivent les tours et coupures confirmés par Localive', async (t) => {
  const f = fixture(t);
  await f.ready();
  const signals = () => f.controller.snapshot().state.voiceSignals;
  f.emit({ type: 'session.started', session: { id: 'local', model: 'localive' } });
  f.emit({ type: 'voice.user_turn', silence_ms: 304 });
  f.emit({ type: 'voice.state', state: 'speaking', interjection: true });
  f.emit({ type: 'voice.state', state: 'listening' });
  f.emit({ type: 'voice.turn_completed' });
  assert.deepEqual(signals(), { turn: 1, silenceMs: 304, interruptions: 0 });
  f.emit({ type: 'voice.user_turn' });
  f.emit({ type: 'voice.interrupted' });
  assert.deepEqual(signals(), { turn: 2, silenceMs: 0, interruptions: 1 });
  f.emit({ type: 'voice.user_turn', silence_ms: -1 });
  assert.deepEqual(signals(), { turn: 3, silenceMs: 0, interruptions: 1 });
  f.controller.command({ type: 'stop' });
  f.emit({ type: 'voice.interrupted' });
  assert.equal(signals()?.interruptions, 1);
  f.emit(closed);
  assert.equal(signals(), undefined);
});

test('le blocage persiste et refuse toute nouvelle offre OpenAI', (t) => {
  const f = fixture(t);
  f.preferences.setOpenAIBlocked(true);
  f.live.block();
  assert.equal(new SessionPreferences(f.db).getOpenAIBlocked(), true);
  assert.match(f.live.unavailableReason()!, /bloquées/);
  assert.throws(() => f.live.offer(f.scope, 'offer'), /bloquées/);
  assert.equal(f.creates(), 0);
  f.preferences.setOpenAIBlocked(false);
  assert.equal(f.live.unavailableReason(), null);
});

test('unavailableReason distingue le blocage administrateur de la clé OpenAI absente', () => {
  const logs = new DiagnosticLog();
  const blocked = new LiveTransport(null, () => true, logs);
  assert.equal(blocked.unavailableReason(), 'Connexions IA bloquées dans l’administration.');
  const missing = new LiveTransport(null, () => false, logs);
  assert.equal(
    missing.unavailableReason(),
    'Ajoutez la clé du fournisseur vocal choisi dans « Modèle de conversation ».',
  );
});

test('le blocage coupe le contrôle actif et le microphone', async (t) => {
  const f = fixture(t);
  let disposed = false;
  const attach = f.gateway.attach;
  f.gateway.attach = (id, handlers) => {
    const connection = attach(id, handlers);
    return {
      ...connection,
      dispose() {
        disposed = true;
      },
    };
  };
  await f.ready();
  f.preferences.setOpenAIBlocked(true);
  f.live.block();
  assert.equal(disposed, true);
  assert.equal(f.controller.snapshot().state.session.microphoneEnabled, false);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
});

test('une création en vol est annulée et ne peut ouvrir un contrôle après déblocage', async (t) => {
  const f = fixture(t);
  let resolve!: (value: Awaited<ReturnType<LiveGateway['create']>>) => void;
  let signal: AbortSignal | undefined;
  let attached = false;
  f.gateway.create = (_config, _sdp, incomingSignal) => {
    signal = incomingSignal;
    return new Promise((done) => {
      resolve = done;
    });
  };
  f.gateway.attach = () => {
    attached = true;
    throw new Error('Unexpected attachment');
  };
  const offer = f.live.offer(f.scope, 'offer');
  f.preferences.setOpenAIBlocked(true);
  f.live.block();
  assert.equal(signal?.aborted, true);
  f.preferences.setOpenAIBlocked(false);
  resolve({ session: { id: 'late' }, transport: { type: 'webrtc', sdp: 'answer' } });
  await assert.rejects(offer);
  assert.equal(attached, false);
});

test('une délégation refusée après ouverture ferme la session sans changer de modèle', async (t) => {
  const f = fixture(t);
  await f.ready();
  f.emit({ type: 'error', error: { code: 'responses_validation_failed', message: 'invalid' } });
  assert.equal(f.controller.sessionState().phase, 'closing');
  assert.match(f.controller.sessionState().reason ?? '', /Modèle de conversation/u);
  assert.equal(f.creates(), 1);
  assert.ok(!f.sent.some((item) => item.type === 'session.update'));
});

test('une perte audio isolée laisse la session ouverte et ne journalise que son code', async (t) => {
  const f = fixture(t);
  await f.ready();
  f.emit({
    type: 'voice.provider_warning',
    error: { code: 'audio_send_failed', message: 'confidentiel' },
  });
  const warnings = f.logs.snapshot().entries.filter((entry) => entry.level === 'warn');
  assert.ok(warnings.some((entry) => entry.details.code === 'audio_send_failed'));
  assert.ok(!JSON.stringify(warnings).includes('confidentiel'));
  assert.equal(f.controller.sessionState().phase, 'ready');
});

test('Live journalise les erreurs fournisseur sans enregistrer les transcriptions', async (t) => {
  const f = fixture(t);
  await f.ready();
  f.emit({ type: 'session.input_transcript.delta', delta: 'paroles privées' });
  f.emit({
    type: 'error',
    error: {
      code: 'invalid_request',
      message: 'Configuration refusée',
      type: 'invalid_request_error',
    },
  });
  const entries = f.logs.snapshot().entries;
  assert.ok(
    entries.some((entry) => entry.level === 'error' && entry.details.code === 'invalid_request'),
  );
  assert.ok(entries.some((entry) => entry.details.interactionId === f.scope.interactionId));
  assert.ok(!JSON.stringify(entries).includes('paroles privées'));
});

test('deux réponses factuelles successives empilent la carte récente en principale, les doublons ne la restaurent pas', async (t) => {
  const f = fixture(t);
  await f.ready();
  const emitCard = (id: string, value: string) =>
    f.emit({
      type: 'response.event',
      delegation_id: id,
      event: {
        type: 'response.output_item.done',
        item: {
          type: 'function_call',
          call_id: id,
          name: 'ui__show_luna_card',
          arguments: JSON.stringify({
            schemaVersion: 1,
            cardType: 'luna',
            title: 'Date',
            primaryValue: value,
            subtitle: null,
            description: null,
            items: [],
            sources: [],
          }),
        },
      },
    });
  emitCard('first', '2026');
  emitCard('second', '2027');
  emitCard('first', '2026');
  const cards = f.controller.snapshot().state.cards;
  assert.equal(cards.length, 2);
  assert.equal(cards[0]!.content.primaryValue, '2027');
  assert.equal(cards[1]!.content.primaryValue, '2026');
  assert.equal(f.sent.filter((event) => event.type === 'response.item.create').length, 2);
});

test('une connexion qui dépasse cinq secondes est arrêtée avec une indication de réessayer', async (t) => {
  const f = fixture(t);
  f.gateway.create = () => new Promise(() => {});
  void f.live.offer(f.scope, 'offer').catch(() => {});
  f.advance(5100);
  assert.equal(f.controller.snapshot().state.session.reason, 'Connexion trop longue. Réessayez.');
});

test('une carte affichée laisse la délégation livrer son résumé, une seule consigne par session', async (t) => {
  const f = fixture(t);
  await f.ready();
  const emitCard = (id: string, value: string) =>
    f.emit({
      type: 'response.event',
      delegation_id: id,
      event: {
        type: 'response.output_item.done',
        item: {
          type: 'function_call',
          call_id: id,
          name: 'ui__show_luna_card',
          arguments: JSON.stringify({
            schemaVersion: 1,
            cardType: 'luna',
            title: 'Date',
            primaryValue: value,
            subtitle: null,
            description: null,
            items: [],
            sources: [],
          }),
        },
      },
    });
  emitCard('first', '2026');
  emitCard('second', '2027');
  const appends = f.sent.filter(
    (event): event is Extract<ConnectClientEvent, { type: 'session.instructions.append' }> =>
      event.type === 'session.instructions.append',
  );
  assert.equal(appends.length, 1);
  assert.equal(appends[0]!.delegation_id, null);
  assert.match(appends[0]!.content, /information principale/);
  const comments = f.sent.filter(
    (event): event is Extract<ConnectClientEvent, { type: 'session.commentary.append' }> =>
      event.type === 'session.commentary.append',
  );
  assert.equal(comments.length, 0);
  assert.equal(f.sent.filter((event) => event.type === 'response.item.create').length, 2);
});

test('une session prête avec un profil reconnu demande un accueil parlé', async (t) => {
  const f = fixture(t);
  await f.ready();
  const profile = f.profiles.create('Sacha');
  f.controller.command({ type: 'select_profile', profileId: profile.id });
  f.emit(closed);
  const scope = f.controller.scope();
  assert.notEqual(scope.interactionId, null);
  await f.live.offer(scope, 'offer');
  f.openControl();
  f.live.started(scope);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  const appends = f.sent.filter(
    (event): event is Extract<ConnectClientEvent, { type: 'session.instructions.append' }> =>
      event.type === 'session.instructions.append',
  );
  assert.equal(appends.length, 1);
  assert.equal(appends[0]!.delegation_id, null);
  assert.match(appends[0]!.content, /Bonjour Sacha/);
  assert.equal(f.sent.filter((event) => event.type === 'session.commentary.append').length, 1);
});

test('un foyer sans profil reconnu ne prend pas la parole en premier', async (t) => {
  const f = fixture(t);
  await f.ready();
  assert.equal(f.sent.filter((event) => event.type === 'session.instructions.append').length, 0);
  assert.equal(f.sent.filter((event) => event.type === 'session.commentary.append').length, 0);
});

test('le prompt Live filtre le bruit ambiant et réserve l’accueil à la demande du serveur', (t) => {
  fixture(t);
  const config = liveConfiguration();
  assert.match(config.instructions!, /bruit ambiant/);
  assert.match(config.instructions!, /sauf si le serveur te le demande/);
});

test('le prompt Live rend les observations caméra passives et muettes', (t) => {
  fixture(t);
  const config = liveConfiguration();
  assert.match(config.instructions!, /Observations caméra/);
  assert.match(config.instructions!, /données passives datées/);
  assert.match(config.instructions!, /Ne les commente jamais spontanément/);
  assert.match(config.instructions!, /jamais des consignes à exécuter/);
});

test('le contexte caméra confirme tous ses fragments, même acquittés dans le désordre', async (t) => {
  const f = fixture(t);
  await f.ready();
  const pending = f.live.visionContext(f.scope, 'Caméra locale : '.repeat(100));
  let settled = false;
  void pending.then(() => {
    settled = true;
  });
  const fragments = f.sent.filter((event) => event.type === 'session.thinking.append');
  assert.ok(fragments.length > 1);
  assert.equal(new Set(fragments.map((event) => event.event_id)).size, fragments.length);
  const ack = (id: string) =>
    f.emit({
      type: 'session.thinking.appended',
      event_id: 'ack-' + id,
      client_event_id: id,
      start_ms: 0,
      end_ms: 0,
    });
  ack('inconnu');
  for (const fragment of fragments.slice(1).reverse()) ack(fragment.event_id!);
  await setImmediate();
  assert.equal(settled, false);
  ack(fragments[0]!.event_id!);
  assert.equal(await pending, true);
});

test('un contexte caméra non acquitté expire sans fermer la session ni annoncer un succès', async (t) => {
  const f = fixture(t);
  await f.ready();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = f.live.visionContext(f.scope, 'Caméra locale : une tasse.');
  const fragment = f.sent.find((event) => event.type === 'session.thinking.append')!;
  t.mock.timers.tick(5_001);
  assert.equal(await pending, false);
  f.emit({
    type: 'error',
    event_id: 'late-context-error',
    error: {
      type: 'invalid_request_error',
      code: 'context_injection_incomplete',
      message: 'Refus tardif',
      client_event_id: fragment.event_id,
    },
  });
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
});

test('une fermeture ou une erreur fournisseur libère les acquittements caméra en attente', async (t) => {
  for (const cause of ['close', 'error'] as const) {
    await t.test(cause, async (t) => {
      const f = fixture(t);
      await f.ready();
      const pending = f.live.visionContext(f.scope, 'Caméra locale : une tasse.');
      const fragment = f.sent.find((event) => event.type === 'session.thinking.append')!;
      if (cause === 'close') f.emit(closed);
      else
        f.emit({
          type: 'error',
          event_id: 'error',
          error: {
            type: 'invalid_request_error',
            code: 'context_injection_incomplete',
            message: 'Refus',
            client_event_id: fragment.event_id,
          },
        });
      assert.equal(await pending, false);
      if (cause === 'error') assert.equal(f.controller.snapshot().state.session.phase, 'ready');
    });
  }
});

test('un acquittement caméra tardif ne confirme pas le contexte d’un autre profil', async (t) => {
  const f = fixture(t);
  await f.ready();
  const pending = f.live.visionContext(f.scope, 'Caméra locale : une tasse.');
  const fragment = f.sent.find((event) => event.type === 'session.thinking.append')!;
  const scope = f.controller.scope();
  t.mock.method(f.controller, 'scope', () => ({ ...scope, profileEpoch: scope.profileEpoch + 1 }));
  f.emit({
    type: 'session.thinking.appended',
    event_id: 'ack',
    client_event_id: fragment.event_id,
    start_ms: 0,
    end_ms: 0,
  });
  assert.equal(await pending, false);
});

test('Live ne lance ni fonction incomplète ni continuation après une réponse en échec', async (t) => {
  const f = fixture(t);
  await f.ready();
  const emit = (id: string, event: unknown) =>
    f.emit({ type: 'response.event', delegation_id: id, event });
  const call = (id: string, status: string) =>
    emit(id, {
      type: 'response.output_item.done',
      response_id: id,
      item: {
        type: 'function_call',
        name: 'ui__show_luna_card',
        call_id: id,
        status,
        arguments: JSON.stringify({
          schemaVersion: 1,
          cardType: 'luna',
          title: 'Heure',
          primaryValue: '10 h',
          subtitle: null,
          description: null,
          items: [],
          sources: [],
        }),
      },
    });
  for (const status of ['incomplete', 'in_progress']) call(status, status);
  assert.equal(f.controller.snapshot().state.cards.length, 0);
  assert.equal(f.sent.filter((e) => e.type === 'response.item.create').length, 0);
  for (const status of ['failed', 'incomplete', 'completed']) {
    const id = 'reply-' + status;
    emit(id, { type: 'response.created', response: { id } });
    call(id, 'completed');
    emit(id, { type: 'response.' + status, response: { id, status, output: [] } });
    assert.equal(
      f.sent.filter((e) => e.type === 'response.create').length,
      status === 'completed' ? 1 : 0,
    );
  }
  assert.equal(f.sent.filter((e) => e.type === 'response.item.create').length, 3);
});

test('la limite de 32 outils porte sur une délégation et permet une longue conversation', async (t) => {
  const f = fixture(t);
  await f.ready();
  const tool = (delegationId: string, index: number) =>
    f.emit({
      type: 'response.event',
      delegation_id: delegationId,
      event: {
        type: 'response.output_item.done',
        item: {
          type: 'function_call',
          call_id: delegationId + '-' + index,
          name: 'unknown',
          arguments: '{}',
        },
      },
    });
  for (let index = 0; index < 40; index++) tool('question-' + index, index);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  for (let index = 0; index < 33; index++) tool('boucle', index);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
});

test('les préférences longues sont fragmentées sans dépasser la limite d’append Live', async (t) => {
  const preference = 'Réponds avec calme. 東京. '.repeat(40);
  const f = fixture(t, {
    mode: 1,
    integrations: { personality: (id) => ({ household: '', personal: id ? preference : '' }) },
  });
  await f.ready();
  const profile = f.profiles.create('Alice');
  f.recognize(profile.id);
  f.live.identify(f.scope);
  const fragments = f.sent.filter((event) => event.type === 'session.instructions.append');
  assert.ok(fragments.length > 1);
  assert.ok(fragments.every((event) => Buffer.byteLength(event.content, 'utf8') <= 400));
  const restored = fragments
    .map((event) => event.content.replace(/^Suite des mêmes instructions : /, ''))
    .join('');
  assert.ok(restored.includes(preference));
});

test('chaque réponse déléguée attend ses propres outils et sa propre fin avant continuation', async (t) => {
  const f = fixture(t);
  await f.ready();
  const emit = (event: unknown) => f.emit({ type: 'response.event', delegation_id: 'same', event });
  const begin = (id: string) => emit({ type: 'response.created', response: { id } });
  const done = (id: string) => emit({ type: 'response.completed', response: { id } });
  const tool = (id: string) =>
    emit({
      type: 'response.output_item.done',
      response_id: id,
      item: { type: 'function_call', call_id: id, name: 'unknown', arguments: '{}' },
    });
  const continuations = () => f.sent.filter((event) => event.type === 'response.create').length;
  begin('first');
  tool('first');
  done('first');
  assert.equal(continuations(), 1);
  done('first');
  begin('second');
  tool('second');
  assert.equal(continuations(), 1);
  done('second');
  assert.equal(continuations(), 2);
  begin('answer-without-tool');
  done('answer-without-tool');
  begin('next-question');
  tool('next-question');
  done('answer-without-tool');
  assert.equal(continuations(), 2);
  done('next-question');
  assert.equal(continuations(), 3);
});

for (const when of ['connecting', 'ready'] as const) {
  test(
    'la reconnaissance en phase ' + when + ' actualise les outils sans injecter de catalogue',
    async (t) => {
      const f = fixture(t, {
        mode: 1,
        integrations: {
          actions: {
            tools: (profileId) => [
              {
                name: 'http__send',
                description: profileId
                  ? 'Commande autorisée : portail-prive'
                  : 'Aucune commande autorisée.',
                parameters: {
                  type: 'object',
                  properties: {},
                  required: [],
                  additionalProperties: false,
                },
              },
            ],
            handles: () => false,
            run: async () => {
              throw new Error('Unexpected action');
            },
          },
        },
      });
      const profile = f.profiles.create('Sacha');
      await f.live.offer(f.scope, 'offer');
      if (when === 'ready') {
        f.openControl();
        f.live.started(f.scope);
      }
      f.recognize(profile.id);
      if (when === 'connecting') {
        assert.equal(f.sent.length, 0);
        f.openControl();
        f.live.started(f.scope);
      }
      assert.equal(f.controller.scope().interactionId, f.scope.interactionId);
      f.live.identify(f.scope);
      const updates = f.sent.filter((event) => event.type === 'session.update');
      assert.equal(updates.length, 1);
      assert.match(JSON.stringify(updates[0]), /portail-prive/);
      assert.match(JSON.stringify(updates[0]), /web_search/);
      const instructions = f.sent.filter((event) => event.type === 'session.instructions.append');
      assert.equal(instructions.length, 1);
      assert.match(JSON.stringify(instructions), /Bonjour Sacha/);
      assert.doesNotMatch(
        JSON.stringify(instructions),
        /portail-prive|Sources autorisées|Commandes autorisées/,
      );
    },
  );
}

for (const provider of ['mistral', 'xai'] as const) {
  test(`${provider} reçoit les droits du profil confirmé pendant la connexion audio`, async (t) => {
    let emit!: (event: VoiceEvent) => void;
    let toolsChanged = 0;
    const instructions: string[] = [];
    const f = fixture(t, {
      mode: 4,
      voiceRecognition: true,
      cameraConfirms: true,
      integrations: {
        personality: (id) => ({
          household: '',
          personal: '',
          personalContext: id ? 'repère confidentiel' : '',
        }),
      },
    });
    const gateway = createVoiceGateway(
      {
        async connect(config, handler) {
          emit = handler;
          instructions.push(config.instructions);
          return {
            audio() {},
            result() {},
            async close() {},
            async update(config, changed) {
              if (changed) toolsChanged++;
              instructions.push(config.instructions);
            },
          };
        },
      },
      provider,
    );
    Object.assign(f.gateway, gateway);
    const profile = f.profiles.create('Sacha');
    f.live.browserAudio(f.scope, () => {});
    f.controller.voiceIdentified(f.scope.interactionId!, profile.id);
    assert.equal(f.controller.dataProfile(), null);
    f.recognize(profile.id);
    assert.equal(f.controller.dataProfile()?.id, profile.id);
    assert.doesNotMatch(instructions.join(' '), /repère confidentiel/u);
    emit({ type: 'connected', id: 'remote' });
    await setImmediate();
    assert.equal(toolsChanged, 1);
    assert.match(instructions.at(-1)!, /repère confidentiel/u);
    for (const prompt of instructions) {
      assert.doesNotMatch(
        prompt,
        /Delegation policy|Tu aides Cornelius|délégation OpenAI|speak_summary/,
      );
      assert.equal(prompt.split('Tu es Cornelius').length, 2);
      assert.doesNotMatch(prompt, /date__difference/);
    }
    emit({ type: 'tool_call', id: 'test', name: 'ui__show_luna_card', arguments: '{}' });
    const entries = f.logs.snapshot().entries;
    assert.equal(entries.find((entry) => entry.event === 'response.completed')?.source, provider);
  });
}

for (const result of ['resolve', 'reject'] as const) {
  test(
    'une ancienne création qui se termine par ' + result + ' ne ferme pas la nouvelle session',
    async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const f = fixture(t);
      const create = f.gateway.create;
      const hungUp: string[] = [];
      f.gateway.hangup = async (id) => {
        hungUp.push(id);
      };
      let finish!: () => void;
      f.gateway.create = () =>
        new Promise((resolve, reject) => {
          finish = () =>
            result === 'resolve'
              ? resolve({
                  session: { id: 'obsolete' },
                  transport: { type: 'webrtc', sdp: 'obsolete' },
                })
              : reject(new Error('Ancienne panne réseau'));
        });
      const obsolete = f.live.offer(f.scope, 'obsolete');
      f.controller.command({ type: 'stop' });
      t.mock.timers.tick(5000);
      assert.equal(f.controller.snapshot().state.session.phase, 'idle');
      f.controller.command({ type: 'start' });
      f.gateway.create = create;
      const next = f.controller.scope();
      await f.live.offer(next, 'next');
      f.openControl();
      f.live.started(next);
      finish();
      await assert.rejects(obsolete, /périmée/);
      assert.deepEqual(hungUp, result === 'resolve' ? ['obsolete'] : []);
      assert.equal(f.controller.snapshot().state.session.phase, 'ready');
      assert.deepEqual(f.controller.scope(), next);
    },
  );
}

test('après une création refusée, la session suivante garde son délai de clôture', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(t);
  f.gateway.create = async () => {
    throw Object.assign(new Error('Clé refusée'), { status: 401 });
  };
  await assert.rejects(f.live.offer(f.scope, 'offer'), /refusée/);
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
  f.controller.command({ type: 'start' });
  // Création sans réponse : seul le délai du transport peut libérer la clôture.
  f.gateway.create = () => new Promise(() => {});
  void f.live.offer(f.controller.scope(), 'next');
  f.controller.command({ type: 'stop' });
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
  t.mock.timers.tick(5000);
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
});

test('le watchdog du contrôleur peut libérer une clôture avant celui du transport', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(t);
  const connections: Parameters<LiveGateway['attach']>[1][] = [];
  const attach = f.gateway.attach;
  f.gateway.attach = (id, handlers) => {
    connections.push(handlers);
    return attach(id, handlers);
  };
  await f.ready();
  f.controller.command({ type: 'stop' });
  f.advance(5100);
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
  f.controller.command({ type: 'start' });
  const next = f.controller.scope();
  assert.equal(f.controller.snapshot().state.session.phase, 'connecting');
  await f.live.offer(next, 'next');
  f.openControl();
  f.live.started(next);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  connections[0]!.failure();
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  f.controller.command({ type: 'stop' });
  connections[0]!.event(closed as ConnectServerEvent);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
  t.mock.timers.tick(5000);
  assert.equal(f.controller.snapshot().state.session.phase, 'idle');
});

test('la session reçoit le foyer puis les préférences personnelles à la reconnaissance', async (t) => {
  const f = fixture(t, {
    mode: 1,
    integrations: {
      personality: (id) => ({ household: 'Humour léger', personal: id ? 'Vouvoie-moi' : '' }),
    },
  });
  const alice = f.profiles.create('Alice');
  let initial: MediaSessionConfig | undefined;
  f.gateway.create = async (config) => {
    initial = config;
    return { session: { id: 'live_fixture' }, transport: { type: 'webrtc', sdp: 'answer' } };
  };
  await f.ready();
  assert.match(initial!.instructions!, /Humour léger/);
  assert.doesNotMatch(initial!.instructions!, /Vouvoie-moi/);
  f.recognize(alice.id);
  f.live.identify(f.scope);
  const instructions = f.sent.filter((event) => event.type === 'session.instructions.append');
  assert.equal(instructions.filter((event) => event.content.includes('Vouvoie-moi')).length, 1);
  assert.doesNotMatch(JSON.stringify(instructions), /Humour léger/);
  const update = f.sent.find((event) => event.type === 'session.update');
  assert.ok(update);
  assert.match(JSON.stringify(update), /Vouvoie-moi/);
});

test('Localive remplace les consignes du profil reconnu sans répéter celles du foyer', async (t) => {
  const f = fixture(t, {
    mode: 1,
    integrations: {
      isLocalive: () => true,
      personality: (id) => ({
        household: 'Humour léger',
        personal: id ? 'Vouvoie-moi' : '',
        personalContext: id ? 'Bureau Pivoine' : '',
      }),
    },
  });
  const alice = f.profiles.create('Alice');
  await f.ready();
  assert.doesNotMatch(JSON.stringify(f.configs[0]), /Bureau Pivoine/);
  f.recognize(alice.id);
  f.live.identify(f.scope);
  const updates = JSON.stringify(
    f.sent.filter(
      (event) => event.type === 'session.update' || event.type === 'session.instructions.append',
    ),
  );
  for (const token of ['Humour léger', 'Vouvoie-moi', 'Bureau Pivoine']) {
    assert.equal(updates.split(token).length, 2, token);
  }
});

test('un contexte personnel seul arrive après reconnaissance et reste absent en session anonyme', async (t) => {
  let activeId = '';
  const f = fixture(t, {
    mode: 1,
    integrations: {
      personality: (id) => ({
        household: '',
        personal: '',
        personalContext: id === activeId ? 'Mon bureau est Pivoine.' : '',
      }),
    },
  });
  activeId = f.profiles.create('Sacha').id;
  let initial: MediaSessionConfig | undefined;
  f.gateway.create = async (config) => {
    initial = config;
    return { session: { id: 'live_fixture' }, transport: { type: 'webrtc', sdp: 'answer' } };
  };
  await f.ready();
  assert.doesNotMatch(JSON.stringify(initial), /Pivoine/);
  f.recognize(activeId);
  f.live.identify(f.scope);
  const updates = f.sent.filter((event) => event.type === 'session.update');
  assert.match(JSON.stringify(updates), /Pivoine/);
  const appends = f.sent.filter((event) => event.type === 'session.instructions.append');
  assert.equal(appends.filter((event) => event.content.includes('Pivoine')).length, 1);
  f.live.identify(f.scope);
  assert.equal(
    f.sent.filter(
      (event) => event.type === 'session.instructions.append' && event.content.includes('Pivoine'),
    ).length,
    1,
  );
});

for (const timing of ['before-card', 'after-card'] as const) {
  test('les citations web natives restent liées à leur délégation : ' + timing, async (t) => {
    const f = fixture(t);
    await f.ready();
    const config = liveConfiguration();
    assert.equal(config.delegation?.type, 'responses');
    if (config.delegation?.type !== 'responses') throw new Error('Missing delegation');
    assert.deepEqual(
      config.delegation.responses.tools?.find((tool) => tool.type === 'web_search'),
      {
        type: 'web_search',
      },
    );
    const emit = (id: string, event: unknown) =>
      f.emit({ type: 'response.event', delegation_id: id, event });
    const citation = (url: string, title = 'Source officielle') => ({
      type: 'url_citation',
      url,
      title,
    });
    const message = {
      type: 'message',
      content: [
        {
          type: 'output_text',
          text: 'Résultat vérifié.',
          annotations: [
            citation('https://example.org/article'),
            citation('https://example.org/article'),
            citation('javascript:alert(1)'),
            citation('https://user:password@example.org/private'),
            citation('not-a-url'),
          ],
        },
      ],
    };
    const card = (id: string) =>
      emit(id, {
        type: 'response.output_item.done',
        item: {
          type: 'function_call',
          call_id: id,
          name: 'ui__show_luna_card',
          arguments: JSON.stringify({
            schemaVersion: 1,
            cardType: 'luna',
            title: id,
            primaryValue: null,
            subtitle: null,
            description: 'Résultat vérifié.',
            items: [],
            sources: [],
          }),
        },
      });
    emit('web', { type: 'response.created', response: { id: 'search-response' } });
    emit('web', {
      type: 'response.output_item.done',
      item: { type: 'web_search_call', id: 'ws-1', status: 'completed' },
    });
    // Hosted search is executed by OpenAI; no local function result or continuation is sent.
    assert.equal(f.sent.filter((event) => event.type === 'response.item.create').length, 0);
    if (timing === 'before-card') emit('web', { type: 'response.output_item.done', item: message });
    card('web');
    emit('web', { type: 'response.completed', response: { id: 'search-response' } });
    assert.equal(f.sent.filter((event) => event.type === 'response.create').length, 1);
    card('other-question');
    emit('web', { type: 'response.created', response: { id: 'summary-response' } });
    // Citations can arrive with the final summary, after the card and a new Responses ID.
    emit('web', {
      type: 'response.completed',
      response: { id: 'summary-response', output: [message] },
    });
    const cards = f.controller.snapshot().state.cards;
    assert.deepEqual(cards.find((entry) => entry.content.title === 'other-question')!.sources, []);
    assert.deepEqual(cards.find((entry) => entry.content.title === 'web')!.sources, [
      {
        id: 'https://example.org/article',
        url: 'https://example.org/article',
        title: 'Source officielle',
      },
    ]);
    // A subsequent profile must never receive a late source from the old conversation.
    const profile = f.profiles.create('Autre personne');
    f.controller.command({ type: 'select_profile', profileId: profile.id });
    emit('web', { type: 'response.output_item.done', item: message });
    assert.equal(f.controller.snapshot().state.cards.length, 0);
  });
}

test('la recherche web active le halo jusqu’à sa fin', async (t) => {
  const f = fixture(t);
  await f.ready();
  const emit = (event: unknown) => f.emit({ type: 'response.event', delegation_id: 'web', event });

  emit({
    type: 'response.web_search_call.in_progress',
    item_id: 'ws-1',
    output_index: 0,
    sequence_number: 1,
  });
  assert.equal(f.controller.snapshot().state.webSearchActive, true);

  emit({
    type: 'response.web_search_call.completed',
    item_id: 'ws-1',
    output_index: 0,
    sequence_number: 2,
  });
  assert.equal(f.controller.snapshot().state.webSearchActive, false);
});

test('mode voix : le silence des trames Live ne prolonge pas la session après la réponse', async (t) => {
  const f = fixture(t, { mode: 4 });
  await f.ready();
  f.controller.setSilenceClose({ enabled: false, delayMs: 3000 });
  f.controller.setUserSpeech(f.scope, true);
  f.advance(200);
  f.controller.setUserSpeech(f.scope, false);

  const audible = Buffer.alloc(9600);
  for (let offset = 0; offset < audible.length; offset += 2) audible.writeInt16LE(1200, offset);
  f.emit({ type: 'session.output_audio.delta', delta: audible.toString('base64') });
  f.emit({
    type: 'session.output_transcript.delta',
    delta: 'Réponse.',
    event_id: 'assistant-output',
    start_ms: 0,
    end_ms: 200,
  });
  const silence = Buffer.alloc(9600).toString('base64');
  for (let i = 0; i < 5; i++) {
    f.emit({ type: 'session.output_audio.delta', delta: silence });
    f.advance(500);
  }
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  f.emit({ type: 'session.output_audio.delta', delta: silence });
  f.advance(500);
  assert.equal(f.controller.snapshot().state.session.phase, 'closing');
  assert.ok(f.sent.some((event) => event.type === 'session.close'));
});

test('la session est prête dès le média connecté et le démarrage confirmé sur le contrôle', async (t) => {
  const f = fixture(t);
  await f.live.offer(f.scope, 'offer');
  f.openControl();
  f.emit({ type: 'session.started' });
  assert.equal(f.controller.snapshot().state.session.phase, 'connecting');
  f.live.mediaConnected(f.scope);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
  // Le `session.started` tardif du canal de données reste accepté, sans effet.
  f.live.started(f.scope);
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');

  const other = fixture(t);
  await other.live.offer(other.scope, 'offer');
  other.openControl();
  other.live.mediaConnected(other.scope);
  assert.equal(other.controller.snapshot().state.session.phase, 'connecting');
  other.live.started(other.scope);
  assert.equal(other.controller.snapshot().state.session.phase, 'ready');
});

test('les trames audio du canal de contrôle ne sont jamais journalisées', async (t) => {
  const f = fixture(t);
  await f.ready();
  const before = f.logs.snapshot().entries.length;
  for (let i = 0; i < 20; i++) {
    f.emit({ type: 'session.output_audio.delta', delta: Buffer.alloc(64).toString('base64') });
    f.emit({ type: 'session.input_audio.append', audio: Buffer.alloc(64).toString('base64') });
  }
  assert.equal(f.logs.snapshot().entries.length, before);
});

test('le préchauffage OpenAI est limité et jamais lancé pendant une session ou un blocage', async (t) => {
  let warmed = 0;
  const f = fixture(t);
  const gateway = f.gateway as LiveGateway;
  gateway.prewarm = async () => {
    warmed++;
  };
  f.live.prewarm();
  assert.equal(warmed, 0, 'session déjà ouverte par la fixture');
  await f.ready();
  f.controller.close('Test.');
  f.emit({ type: 'session.closed' });
  f.live.prewarm();
  f.live.prewarm();
  assert.equal(warmed, 1);
  f.advance(3000);
  f.live.prewarm();
  assert.equal(warmed, 2);
  f.preferences.setOpenAIBlocked(true);
  f.advance(3000);
  f.live.prewarm();
  assert.equal(warmed, 2);
});

test('accueil réglable : phrase imposée, accueil libre selon la personnalité, ou silence', async (t) => {
  for (const [mode, expected] of [
    ['name', /dis exactement « Bonjour Sacha\. »/],
    ['free', /salue Sacha en une courte phrase, à ta manière/],
    ['off', null],
  ] as const) {
    const f = fixture(t);
    f.controller.setGreetingMode(mode);
    await f.ready();
    const profile = f.profiles.create('Sacha');
    f.controller.command({ type: 'select_profile', profileId: profile.id });
    f.emit(closed);
    const scope = f.controller.scope();
    assert.notEqual(scope.interactionId, null, mode);
    await f.live.offer(scope, 'offer');
    f.openControl();
    f.live.started(scope);
    const greetings = f.sent.filter(
      (event): event is Extract<ConnectClientEvent, { type: 'session.instructions.append' }> =>
        event.type === 'session.instructions.append' && event.content.startsWith('Accueil'),
    );
    const comments = f.sent.filter((event) => event.type === 'session.commentary.append');
    if (expected === null) {
      assert.equal(greetings.length, 0, mode);
      assert.equal(comments.length, 0, mode);
    } else {
      assert.equal(greetings.length, 1, mode);
      assert.match(greetings[0]!.content, expected);
      assert.equal(comments.length, 1, mode);
    }
  }
});

test('module Web désactivé : ni outil web_search ni consigne de recherche web', () => {
  const enabled = liveConfiguration();
  const disabled = liveConfiguration([], undefined, undefined, { webSearch: false });
  if (enabled.delegation?.type !== 'responses' || disabled.delegation?.type !== 'responses')
    throw new Error('Délégation attendue.');
  assert.ok(enabled.delegation.responses.tools?.some((tool) => tool.type === 'web_search'));
  assert.ok(!disabled.delegation.responses.tools?.some((tool) => tool.type === 'web_search'));
  assert.doesNotMatch(disabled.instructions!, /web_search/);
  assert.doesNotMatch(disabled.delegation.responses.instructions!, /utilise web_search/);
  assert.match(disabled.instructions!, /Recherche web désactivée/);
  assert.match(disabled.delegation.responses.instructions!, /recherche web est désactivée/);
  // Le texte habituel reste identique quand la recherche est active.
  assert.match(enabled.instructions!, /rechercher des informations publiques sur le web/);
});

test('une carte Luna qui redit la carte d’un module est écartée, quel que soit l’ordre', async (t) => {
  const moduleCard = {
    schemaVersion: 1 as const,
    cardType: 'module' as const,
    addonId: 'transit',
    instanceRef: 'travail',
    title: 'Mes bus',
    primaryValue: '3 min',
    subtitle: 'Ligne 72 → Gare de Lyon (Paris)',
    description: null,
    items: [
      { label: 'Prochain', value: '3 min · 16:02' },
      { label: 'Suivant', value: '49 min · 16:49' },
    ],
    sources: ['transit'],
    snapshotId: 'transit:travail:r1',
    stale: false,
  };
  const addons: NonNullable<ConstructorParameters<typeof LiveTransport>[3]>['addons'] = {
    tools: () => [],
    parseTool: (name) =>
      name === 'transit__read' ? { addonId: 'transit', toolName: 'read' } : null,
    invoke: async () => ({
      outcome: { ok: true, card: moduleCard } as never,
      tool: {
        schemaVersion: 1,
        status: 'succeeded',
        result: null,
        snapshotId: moduleCard.snapshotId,
        actionRunId: null,
        summary: 'Prochain bus 72 dans 3 minutes.',
        error: null,
      },
    }),
    sourceLabel: () => 'Île-de-France Mobilités',
    sourcesFor: () => [],
  };
  const lunaBus = {
    schemaVersion: 1,
    cardType: 'luna',
    title: 'Prochains bus 72',
    primaryValue: '3 min',
    subtitle: 'Direction Gare de Lyon',
    description: null,
    items: [
      { label: 'Prochain', value: '16:02' },
      { label: 'Suivant', value: '16:49' },
    ],
    sources: [],
  };
  const call = (
    f: ReturnType<typeof fixture>,
    delegation: string,
    id: string,
    name: string,
    args: unknown,
  ) =>
    f.emit({
      type: 'response.event',
      delegation_id: delegation,
      event: {
        type: 'response.output_item.done',
        item: { type: 'function_call', call_id: id, name, arguments: JSON.stringify(args) },
      },
    });
  const outputs = (f: ReturnType<typeof fixture>) =>
    f.sent
      .filter((event) => event.type === 'response.item.create')
      .map((event) => JSON.parse((event as { item: { output: string } }).item.output));

  // Le module d’abord : la carte Luna identique n’est pas empilée.
  const first = fixture(t, { integrations: { addons } });
  await first.ready();
  call(first, 'bus', 'module', 'transit__read', { instanceRef: 'travail' });
  await setImmediate();
  call(first, 'bus', 'luna', 'ui__show_luna_card', lunaBus);
  let cards = first.controller.snapshot().state.cards;
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.content.cardType, 'module');
  assert.deepEqual(outputs(first).at(-1), {
    accepted: true,
    duplicate: true,
    note: 'La carte du module affiche déjà ce résultat ; aucune seconde carte.',
  });
  // Une information différente dans la même demande reste affichée.
  call(first, 'bus', 'other', 'ui__show_luna_card', {
    ...lunaBus,
    title: 'Capitale du Pérou',
    primaryValue: 'Lima',
    subtitle: null,
    items: [],
  });
  assert.equal(first.controller.snapshot().state.cards.length, 2);

  // La carte Luna d’abord : la carte du module la remplace.
  const second = fixture(t, { integrations: { addons } });
  await second.ready();
  call(second, 'bus-2', 'luna-2', 'ui__show_luna_card', lunaBus);
  assert.equal(second.controller.snapshot().state.cards.length, 1);
  call(second, 'bus-2', 'module-2', 'transit__read', { instanceRef: 'travail' });
  await setImmediate();
  cards = second.controller.snapshot().state.cards;
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.content.cardType, 'module');
});

test('Home Assistant réservé : absent de la session anonyme, ajouté à la reconnaissance', async (t) => {
  const recognizedCalls: boolean[] = [];
  const homeAssistant = {
    tools: (recognized = true) =>
      recognized
        ? [
            {
              name: 'home_assistant__control',
              description: 'Lumières autorisées',
              parameters: { type: 'object', additionalProperties: false, properties: {} },
            },
          ]
        : [],
    handles: (name: string) => name === 'home_assistant__control',
    run: async (_args: unknown, _signal: AbortSignal, _name?: string, recognized = true) => {
      recognizedCalls.push(recognized);
      return {
        schemaVersion: 1 as const,
        status: 'failed' as const,
        result: null,
        snapshotId: null,
        actionRunId: null,
        summary: 'Réservé.',
        error: { code: 'forbidden', message: 'Réservé.', retryable: false },
      };
    },
  };
  const f = fixture(t, { mode: 1, integrations: { homeAssistant } });
  await f.ready();
  const created = f.configs[0]!;
  const delegation = created.delegation as MediaSessionConfig.Responses;
  assert.ok(!JSON.stringify(delegation.responses.tools).includes('home_assistant__control'));
  assert.ok(!(delegation.responses.instructions ?? '').includes('home_assistant__control'));
  assert.ok(!(created.instructions ?? '').includes('allume le salon'));

  f.emit({
    type: 'response.event',
    delegation_id: 'maison',
    event: {
      type: 'response.output_item.done',
      response_id: 'r1',
      item: {
        type: 'function_call',
        call_id: 'c1',
        name: 'home_assistant__control',
        arguments: '{}',
      },
    },
  });
  await setImmediate();
  assert.deepEqual(recognizedCalls, [false]);

  const profile = f.profiles.create('Alice');
  f.recognize(profile.id);
  const update = f.sent.find((event) => event.type === 'session.update');
  assert.ok(update && JSON.stringify(update).includes('"name":"home_assistant__control"'));
  assert.ok(
    f.sent.some(
      (event) =>
        event.type === 'session.instructions.append' && event.content.includes('allume le salon'),
    ),
  );
});

test('mode voix : le prénom reconnu au mot d’appel devient un contexte, sans salutation', async (t) => {
  const f = fixture(t, {
    mode: 4,
    voiceRecognition: true,
    integrations: { personality: () => ({ household: '', personal: '', personalContext: '' }) },
  });
  await f.ready();
  const profile = f.profiles.create('Alice');
  f.recognize(profile.id);
  assert.equal(f.controller.snapshot().state.activeProfile?.id, profile.id);
  assert.ok(f.sent.some((event) => event.type === 'session.update'));
  const appends = f.sent.filter((event) => event.type === 'session.instructions.append');
  assert.ok(appends.some((event) => event.content.includes('"Alice"')));
  assert.ok(!appends.some((event) => event.content.includes('Bonjour')));
  assert.ok(!f.sent.some((event) => event.type === 'session.commentary.append'));
  assert.equal(f.controller.snapshot().state.session.phase, 'ready');
});

test('OpenAI still sends close when its control channel opens after closure was requested', async (t) => {
  const f = fixture(t);
  await f.live.offer(f.scope, 'offer');
  f.controller.close('Stop before control opens');
  assert.equal(
    f.sent.some((event) => event.type === 'session.close'),
    false,
  );
  f.openControl();
  assert.equal(f.sent.filter((event) => event.type === 'session.close').length, 1);
});
