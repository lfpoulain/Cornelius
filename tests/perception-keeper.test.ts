import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test, { type TestContext } from 'node:test';
import { PerceptionKeeper, processAlive } from '../server/perception-keeper.js';

function fixture(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const running = new Set<number>();
  const launched: number[] = [];
  const events: string[] = [];
  let refused = false;
  const keeper = new PerceptionKeeper(
    { write: (_level, _source, event) => events.push(event) },
    Date.now,
    (pid) => running.has(pid),
    () => {
      if (refused) throw new Error('Environnement Python absent (.venv).');
      const pid = 1000 + launched.length;
      launched.push(pid);
      running.add(pid);
      return pid;
    },
  );
  t.after(() => keeper.dispose());
  return {
    keeper,
    running,
    launched,
    events,
    refuse: (value: boolean) => (refused = value),
    wait: (seconds: number) => t.mock.timers.tick(seconds * 1000),
  };
}

test('une perception disparue est relancée, une seule fois tant que la nouvelle se prépare', (t) => {
  const f = fixture(t);
  f.running.add(42);
  f.keeper.connected(42);
  f.running.delete(42);
  f.keeper.disconnected();
  f.wait(9);
  assert.equal(f.launched.length, 0, 'une coupure brève se répare seule');
  f.wait(1);
  assert.equal(f.launched.length, 1);
  // Chargement des modèles sur une petite machine : toujours là, donc pas de doublon.
  f.wait(120);
  assert.equal(f.launched.length, 1);
  f.keeper.connected(1000);
  f.wait(3600);
  assert.equal(f.launched.length, 1);
  assert.deepEqual(f.events, ['Perception arrêtée : relance']);
});

test('une perception encore en vie se reconnecte d’elle-même, sans relance', (t) => {
  const f = fixture(t);
  f.running.add(42);
  f.keeper.connected(42);
  f.keeper.disconnected();
  f.wait(240);
  assert.equal(f.launched.length, 0);
});

test('un numéro de processus repris par un autre programme ne fait pas attendre pour toujours', (t) => {
  const f = fixture(t);
  f.running.add(42);
  f.keeper.connected(42);
  f.keeper.disconnected();
  f.wait(310);
  assert.equal(f.launched.length, 1);
});

test('lancée à la main, par systemd ou par l’add-on : rien n’est relancé', (t) => {
  const f = fixture(t);
  f.keeper.connected(null);
  f.keeper.disconnected();
  f.wait(3600);
  assert.equal(f.launched.length, 0);
});

test('une perception qui retombe aussitôt est relancée de moins en moins souvent', (t) => {
  const f = fixture(t);
  f.keeper.connected(42);
  f.keeper.disconnected();
  const at: number[] = [];
  for (let second = 1; second <= 1800; second++) {
    f.wait(1);
    if (f.launched.length > at.length) {
      at.push(second);
      f.running.clear();
    }
  }
  assert.deepEqual(at, [10, 40, 160, 760, 1360]);
  // Repartie pour de bon : la panne suivante retrouve une relance rapide.
  f.keeper.connected(9);
  f.wait(600);
  f.keeper.disconnected();
  f.wait(10);
  assert.equal(f.launched.length, 6);
});

test('une relance impossible est dite au journal et réessayée', (t) => {
  const f = fixture(t);
  f.refuse(true);
  f.keeper.connected(42);
  f.keeper.disconnected();
  f.wait(10);
  assert.deepEqual(f.events, ['Relance de la perception impossible']);
  f.refuse(false);
  f.wait(30);
  assert.equal(f.launched.length, 1);
});

test('le contrôle distingue un processus en vie d’un processus terminé', async () => {
  const child = spawn(process.execPath, ['--eval', 'setTimeout(() => {}, 30_000)']);
  assert.equal(processAlive(child.pid!), true);
  const exited = new Promise((done) => child.once('exit', done));
  child.kill('SIGKILL');
  await exited;
  assert.equal(processAlive(child.pid!), false);
});
