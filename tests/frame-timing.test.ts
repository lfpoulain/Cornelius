import assert from 'node:assert/strict';
import test from 'node:test';
import { observeDisplayRate, orbFrameTime } from '../web/frame-timing.js';

test('les horodatages arrondis ne font pas redessiner deux fois une période de l’orbe', () => {
  for (const hz of [60, 90, 120, 144]) {
    for (const reduced of [false, true]) {
      let last = -Infinity;
      let rendered = 0;
      for (let frame = 0; frame < 10 * hz; frame++) {
        const at = Math.round((frame * 10_000) / hz) / 10;
        const next = orbFrameTime(last, at, reduced);
        if (next === null) continue;
        last = next;
        rendered++;
      }
      assert.equal(rendered, reduced ? 40 : 300, `${hz} Hz, mouvement réduit ${reduced}`);
    }
  }
});

test('une image en retard ne lance pas une rafale de rattrapage', () => {
  const last = orbFrameTime(0, 5_000, false)!;
  assert.equal(orbFrameTime(last, 5_016.7, false), null);
  assert.notEqual(orbFrameTime(last, 5_033.3, false), null);
});

test('la cadence du navigateur ne mélange jamais les périodes visibles et masquées', () => {
  const document = Object.assign(new EventTarget(), { hidden: true });
  const measured: number[] = [];
  let callback: FrameRequestCallback | undefined;
  const stop = observeDisplayRate(
    {
      document,
      requestAnimationFrame(next) {
        assert.equal(callback, undefined);
        callback = next;
        return 0;
      },
      cancelAnimationFrame() {
        callback = undefined;
      },
    },
    (fps) => measured.push(fps),
  );
  const visible = (show: boolean) => {
    document.hidden = !show;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const frame = (at: number) => {
    const draw = callback;
    assert.ok(draw);
    callback = undefined;
    draw(at);
  };
  assert.equal(callback, undefined);
  visible(true);
  for (let i = 0; i <= 120; i++) frame((i * 1000) / 60);
  visible(false);
  assert.equal(callback, undefined);
  visible(true);
  for (let i = 0; i < 300; i++) frame(60_000 + (i * 1000) / 60);
  assert.deepEqual(measured, []);
  frame(65_000);
  for (let i = 1; i <= 110; i++) frame(65_000 + (i * 1000) / 22);
  assert.deepEqual(measured, [60, 22]);
  stop();
  visible(false);
  visible(true);
  assert.equal(callback, undefined);
});
