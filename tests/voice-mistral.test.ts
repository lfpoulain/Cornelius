import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { liveConfiguration } from '../server/live/configuration.js';
import { createVoiceGateway } from '../server/voice/live-bridge.js';
import { createMistralVoiceAdapter } from '../server/voice/mistral.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fixture(options: {
  failFrames?: number[];
  greeting?: Promise<void>;
  init?: Promise<void>;
  connect?: Promise<void>;
}) {
  const calls: string[] = [];
  const frames: number[] = [];
  const events: { type: string }[] = [];
  const signals: { greeting?: AbortSignal; init?: AbortSignal } = {};
  let onError: ((event: unknown) => void) | undefined;
  const session = {
    id: 'mistral',
    on(name: string, callback: (event: unknown) => void) {
      if (name === 'error') onError = callback;
    },
    async connect() {
      calls.push('connect');
      await options.connect;
    },
    async close() {
      calls.push('close');
    },
    async sendAudio(pcm: Uint8Array) {
      const frame = pcm[0]!;
      frames.push(frame);
      if (options.failFrames?.includes(frame)) {
        // The SDK emits a non-fatal error and rejects the same sendAudio call.
        onError?.({ fatal: false, code: 'audio_send_failed', message: 'private detail' });
        throw new Error('private detail');
      }
    },
  };
  const client = {
    chat: {
      async complete(_request: unknown, requestOptions?: { signal: AbortSignal }) {
        calls.push('greeting');
        signals.greeting = requestOptions?.signal;
        await options.greeting;
        return { choices: [{ message: { content: 'Bonjour !' } }] };
      },
    },
    audio: {
      sessions: {
        async init(_request: unknown, requestOptions?: { signal: AbortSignal }) {
          calls.push('init');
          signals.init = requestOptions?.signal;
          await options.init;
          return session;
        },
      },
    },
  };
  const gateway = createVoiceGateway(createMistralVoiceAdapter('unused', client as never));
  const live = gateway.connect!(
    liveConfiguration(),
    {
      open: () => calls.push('open'),
      event: (event) => events.push(event),
      failure: () => calls.push('failure'),
    },
    undefined,
    options.greeting ? 'Salue librement' : undefined,
  );
  return { live, calls, frames, events, signals };
}

test('Mistral drops failed frames without replaying, leaking details or interrupting the queue', async () => {
  const { live, frames, events, calls } = fixture({ failFrames: [1, 2, 4] });
  await tick();
  for (const n of [1, 2, 3, 4, 5]) live.sendAudio(Buffer.from([n, 0]));
  await tick();
  assert.deepEqual(frames, [1, 2, 3, 4, 5]);
  assert.deepEqual(events, [
    { type: 'session.started', session: { id: 'mistral' } },
    { type: 'voice.provider_warning', error: { code: 'audio_send_failed' } },
  ]);
  assert.deepEqual(calls, ['init', 'connect', 'open']);
  live.dispose();
});

test('Mistral stops after three consecutive audio failures and closes once', async () => {
  const { live, frames, events, calls } = fixture({ failFrames: [1, 2, 3, 4] });
  await tick();
  for (const n of [1, 2, 3, 4]) live.sendAudio(Buffer.from([n, 0]));
  await tick();
  live.sendAudio(Buffer.from([5, 0]));
  live.dispose();
  await tick();
  assert.deepEqual(frames, [1, 2, 3]);
  assert.deepEqual(calls, ['init', 'connect', 'open', 'close']);
  assert.deepEqual(
    events.map((event) => event.type),
    ['session.started', 'voice.provider_warning', 'error', 'session.closed'],
  );
  assert.doesNotMatch(JSON.stringify(events), /private detail/);
});

for (const stop of ['dispose', 'session.close'] as const) {
  test(`Mistral ${stop} during the greeting prevents even a late reply from opening a session`, async () => {
    const greeting = deferred();
    const { live, signals, calls, events } = fixture({ greeting: greeting.promise });
    if (stop === 'dispose') live.dispose();
    else live.send({ type: 'session.close' });
    greeting.resolve();
    await tick();
    assert.deepEqual(calls, ['greeting']);
    assert.equal(signals.greeting?.aborted, true);
    assert.deepEqual(events, stop === 'dispose' ? [] : [{ type: 'session.closed' }]);
  });
}

for (const stage of ['init', 'connect'] as const) {
  test(`Mistral closes a session returned late during ${stage} without sending buffered audio`, async () => {
    const gate = deferred();
    const { live, signals, calls, events, frames } = fixture({ [stage]: gate.promise });
    await tick();
    live.sendAudio(Buffer.from([1, 0]));
    live.dispose();
    gate.resolve();
    await tick();
    assert.deepEqual(calls, stage === 'init' ? ['init', 'close'] : ['init', 'connect', 'close']);
    assert.equal(signals.init?.aborted, true);
    assert.deepEqual(frames, []);
    assert.deepEqual(events, []);
  });
}
