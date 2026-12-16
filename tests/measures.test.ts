import assert from 'node:assert/strict';
import test from 'node:test';
import { ConversationMeasures, type ConversationMeasureName } from '../web/audio/measures.js';

function recorder() {
  const events: Array<{ name: ConversationMeasureName; durationMs: number }> = [];
  return {
    events,
    emit: (name: ConversationMeasureName, durationMs: number) => events.push({ name, durationMs }),
  };
}

test('la latence de réponse va de la fin de parole à la première sortie audible', () => {
  const r = recorder();
  const measures = new ConversationMeasures(r.emit);
  measures.onPhase('listening', 1000);
  measures.sample(0, 1100);
  measures.onPhase('thinking', 2000);
  measures.sample(0, 2100);
  measures.sample(0.5, 2450);
  assert.deepEqual(r.events, [{ name: 'reponse_latence', durationMs: 450 }]);
});

test('une interruption mesure la parole utilisateur jusqu’au silence de la réponse', () => {
  const r = recorder();
  const measures = new ConversationMeasures(r.emit);
  measures.sample(0.4, 1000);
  measures.onPhase('listening', 1050);
  measures.sample(0.4, 1200);
  measures.sample(0, 1430);
  assert.deepEqual(r.events, [{ name: 'interruption', durationMs: 380 }]);
});

test('une attente sans réponse est abandonnée sans faux relevé', () => {
  const r = recorder();
  const measures = new ConversationMeasures(r.emit);
  measures.onPhase('listening', 1000);
  measures.onPhase('thinking', 2000);
  measures.sample(0, 12_500);
  measures.sample(0.5, 12_600);
  measures.reset();
  assert.equal(r.events.length, 0);
});

test('une parole sans réponse audible ne déclenche pas d’interruption', () => {
  const r = recorder();
  const measures = new ConversationMeasures(r.emit);
  measures.sample(0, 1000);
  measures.onPhase('listening', 1100);
  measures.sample(0, 1400);
  measures.onPhase('thinking', 1500);
  measures.sample(0.4, 1900);
  assert.deepEqual(r.events, [{ name: 'reponse_latence', durationMs: 400 }]);
});

test('Localive ne compte qu’une réponse malgré une phrase d’attente et les retours à l’écoute', () => {
  const r = recorder();
  const measures = new ConversationMeasures(r.emit);
  const first = { turn: 1, silenceMs: 200, interruptions: 0 };
  measures.onPhase('listening', 1000, undefined, 'localive');
  measures.onPhase('idle', 1500, undefined, 'localive');
  measures.onPhase('thinking', 2000, first, 'localive');
  measures.sample(0.35, 2450);
  // Pendant l’outil, le détecteur de parole et l’orbe changent d’état.
  measures.onPhase('listening', 2500, first, 'localive');
  measures.sample(0, 2650);
  measures.onPhase('thinking', 2700, first, 'localive');
  measures.onPhase('speaking', 2800, first, 'localive');
  measures.sample(0.45, 2900);
  // La lecture finit sur le miroir après la réouverture du micro.
  measures.onPhase('listening', 3200, first, 'localive');
  measures.sample(0, 3300);
  assert.deepEqual(r.events, [{ name: 'reponse_latence', durationMs: 650 }]);
});

test('une interruption confirmée et le tour suivant sont mesurés même dans le même état', () => {
  const r = recorder();
  const measures = new ConversationMeasures(r.emit);
  // Localive peut être utilisé via le point d’accès compatible Live.
  const first = { turn: 1, silenceMs: 0, interruptions: 0 };
  const second = { turn: 2, silenceMs: 250, interruptions: 1 };
  measures.onPhase('thinking', 1000, first, 'openai');
  measures.sample(0.5, 1300);
  measures.onPhase('thinking', 1700, second, 'openai');
  measures.onPhase('listening', 1750, second, 'openai');
  measures.sample(0, 1800);
  measures.onPhase('speaking', 2000, second, 'openai');
  measures.sample(0.5, 2100);
  assert.deepEqual(r.events, [
    { name: 'reponse_latence', durationMs: 300 },
    { name: 'interruption', durationMs: 100 },
    { name: 'reponse_latence', durationMs: 650 },
  ]);
});

test('Grok et Mistral ne déduisent pas une interruption de la fin de lecture', () => {
  for (const provider of ['xai', 'mistral'] as const) {
    const r = recorder();
    const measures = new ConversationMeasures(r.emit);
    measures.sample(0.5, 1000);
    measures.onPhase('listening', 1100, undefined, provider);
    measures.sample(0, 1150);
    measures.onPhase('thinking', 1500, undefined, provider);
    measures.sample(0.5, 1750);
    const interrupted = { turn: 0, silenceMs: 0, interruptions: 1 };
    measures.onPhase('listening', 2000, interrupted, provider);
    measures.sample(0, 2060);
    measures.onPhase('thinking', 3000, interrupted, provider);
    measures.sample(0.5, 3100);
    assert.deepEqual(r.events, [
      { name: 'reponse_latence', durationMs: 250 },
      { name: 'interruption', durationMs: 60 },
      { name: 'reponse_latence', durationMs: 100 },
    ]);
  }
});

test('la reconnexion ne rejoue pas le dernier tour et une nouvelle session repart de zéro', () => {
  const r = recorder();
  const measures = new ConversationMeasures(r.emit);
  const signals = { turn: 1, silenceMs: 250, interruptions: 0 };
  measures.reset(signals);
  measures.onPhase('speaking', 1000, signals, 'localive');
  measures.sample(0.25, 1100);
  measures.reset();
  measures.onPhase('thinking', 2000, signals, 'localive');
  measures.sample(0.25, 2250);
  assert.deepEqual(r.events, [{ name: 'reponse_latence', durationMs: 500 }]);
});

test('une reprise des échantillons après expiration ne mesure pas un ancien tour', () => {
  const r = recorder();
  const measures = new ConversationMeasures(r.emit);
  measures.onPhase('thinking', 1000, { turn: 1, silenceMs: 0, interruptions: 0 });
  measures.sample(0.7, 12_000);
  measures.onPhase('listening', 12_100, { turn: 1, silenceMs: 0, interruptions: 1 });
  measures.sample(0, 19_000);
  assert.deepEqual(r.events, []);
});
