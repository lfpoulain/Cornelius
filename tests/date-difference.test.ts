import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateDates } from '../server/date-difference.js';
import { validators } from '../shared/validation.js';

const now = Date.parse('2026-12-15T23:30:00Z');
const dateDifference = (args: unknown, at: number, zone: string) =>
  calculateDates(args, at, zone).tool;

test('durée civile : aujourd’hui suit le fuseau du foyer à l’instant de l’appel', () => {
  const args = { from: '2009-06-25', to: 'today' };
  const tool = dateDifference(args, now, 'Europe/Paris');
  assert.ok(validators.toolResult(tool));
  assert.equal(tool.status, 'succeeded');
  assert.deepEqual(tool.result, {
    from: '2009-06-25',
    to: '2026-12-16',
    days: 6383,
    duration: '17 ans, 5 mois et 21 jours',
  });
  assert.match(tool.summary, /17 ans, 5 mois et 21 jours, soit 6383 jours/u);
  const montreal = dateDifference(args, now, 'America/Toronto');
  assert.equal(montreal.result?.to, '2026-12-15');
  assert.equal(montreal.result?.days, 6382);
  const future = dateDifference({ from: 'today', to: '2026-12-17' }, now, 'Europe/Paris');
  assert.equal(future.result?.days, 1);
  assert.match(future.summary, /il y a 1 jour\.$/u);
});

test('durée civile : bissextiles, fins de mois, changements d’heure et dates inversées', () => {
  for (const [from, to, days, duration] of [
    ['2000-02-28', '2000-03-01', 2, '2 jours'],
    ['1900-02-28', '1900-03-01', 1, '1 jour'],
    ['2024-02-29', '2025-02-28', 365, '1 an'],
    ['2024-01-31', '2024-02-29', 29, '1 mois'],
    ['2024-01-31', '2024-03-01', 30, '1 mois et 1 jour'],
    ['2024-10-28', '2024-10-26', 2, '2 jours'],
    ['2024-03-30', '2024-04-01', 2, '2 jours'],
    ['2026-12-16', '2026-12-16', 0, '0 jour'],
  ] as const) {
    const tool = dateDifference({ from, to }, now, 'Europe/Paris');
    assert.deepEqual(tool.result, { from, to, days, duration });
  }
});

test('durée civile : aucune date inventée ou corrigée silencieusement', () => {
  for (const args of [
    null,
    {},
    { from: '2009-06-25' },
    { from: '2009-06-25', to: null },
    { from: '2009-06-25', to: 'today', extra: true },
    { from: '2023-02-29', to: 'today' },
    { from: '2024-02-29', to: '2024-04-31' },
    { from: '2024-02-29', to: '2024-13-01' },
    { from: '2009-06-25T00:00:00Z', to: 'today' },
  ]) {
    const tool = dateDifference(args, now, 'Europe/Paris');
    assert.ok(validators.toolResult(tool));
    assert.equal(tool.status, 'failed');
    assert.equal(tool.error?.code, 'invalid_params');
    assert.equal(tool.result, null);
  }
});
