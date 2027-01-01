import assert from 'node:assert/strict';
import test from 'node:test';
import { MicrophoneQueue } from '../web/audio/microphone-queue.js';

/** Trame de 32 ms au niveau demandé, marquée par son premier échantillon. */
const frame = (level: number, mark = 0) => {
  const samples = new Int16Array(512).fill(Math.round(level * 32767));
  samples[0] = mark;
  return samples.buffer;
};
const mark = (pcm: ArrayBuffer | null) => (pcm ? new Int16Array(pcm)[0] : null);

test('à l’heure, chaque trame reçue part aussitôt, blancs compris', () => {
  const queue = new MicrophoneQueue();
  for (let index = 1; index <= 100; index++) {
    assert.equal(queue.push(frame(index % 20 < 10 ? 0 : 0.1, index)), true);
    assert.equal(mark(queue.next()), index);
  }
  assert.equal(queue.next(), null);
});

test('le retard de l’ouverture se rattrape sur les blancs, sans perdre ni accélérer la parole', () => {
  const queue = new MicrophoneQueue();
  // 1,5 s avant que le fournisseur soit prêt : un blanc, puis « quelle heure est-il ».
  const spoken: number[] = [];
  let index = 0;
  const push = (level: number) => {
    index++;
    if (level) spoken.push(index);
    queue.push(frame(level, index));
  };
  for (let i = 0; i < 20; i++) push(0);
  for (let i = 0; i < 27; i++) push(0.1);
  const sent: (number | null | undefined)[] = [];
  // Prêt : une trame part pour chaque trame reçue. La personne se tait, puis reparle.
  for (let i = 0; i < 60; i++) {
    push(0);
    sent.push(mark(queue.next()));
  }
  for (let i = 0; i < 10; i++) {
    push(0.1);
    sent.push(mark(queue.next()));
  }
  const heard = sent.filter((value): value is number => spoken.includes(value ?? -1));
  // Toute la parole est partie, dans l’ordre, sauf l’attente résiduelle d’une centaine de millisecondes.
  assert.deepEqual(heard, spoken.slice(0, heard.length));
  assert.ok(spoken.length - heard.length <= 3, `${spoken.length - heard.length} trames en attente`);
});

test('un retard impossible à garder est refusé, et l’effacement repart de zéro', () => {
  const queue = new MicrophoneQueue();
  for (let i = 0; i < 500; i++) assert.equal(queue.push(frame(0.1)), true);
  assert.equal(queue.push(frame(0.1)), false);
  queue.clear();
  assert.equal(queue.next(), null);
  assert.equal(queue.push(frame(0.1)), true);
});
