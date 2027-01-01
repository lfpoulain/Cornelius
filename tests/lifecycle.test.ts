import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { crashRelaunch, envFileKeys, relaunchEnv } from '../server/lifecycle.js';

function folder(t: TestContext) {
  const path = mkdtempSync(join(tmpdir(), 'cornelius-lifecycle-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

test('reprise après une erreur : aussitôt la première fois, puis de plus en plus espacée', () => {
  assert.deepEqual(crashRelaunch(3_600_000, 0), { crashes: 1, delayMs: 0 });
  const delays: number[] = [];
  let crashes = 0;
  for (let i = 0; i < 7; i++) {
    const next = crashRelaunch(2_000, crashes);
    crashes = next.crashes;
    delays.push(next.delayMs);
  }
  assert.deepEqual(delays, [0, 5_000, 15_000, 30_000, 60_000, 60_000, 60_000]);
  // Le serveur a tenu : la panne suivante repart sans attente.
  assert.deepEqual(crashRelaunch(3_600_000, crashes), { crashes: 1, delayMs: 0 });
});

test('un redémarrage relit .env : les anciennes valeurs du fichier ne sont pas transmises', (t) => {
  const path = join(folder(t), '.env');
  writeFileSync(path, 'PORT=3000\nOPENAI_API_KEY="ancienne"\nCORNELIUS_LAN=1\n');
  // CORNELIUS_LAN vient de la ligne de commande : elle l’emporte sur le fichier, et reste.
  const env = { PORT: '3000', OPENAI_API_KEY: 'ancienne', CORNELIUS_LAN: '0', PATH: '/bin' };
  const keys = envFileKeys(path, env);
  assert.deepEqual(keys.sort(), ['OPENAI_API_KEY', 'PORT']);
  assert.deepEqual(relaunchEnv(keys, 2, env), {
    CORNELIUS_LAN: '0',
    PATH: '/bin',
    CORNELIUS_RESTARTED: '1',
    CORNELIUS_CRASHES: '2',
  });
  assert.deepEqual(envFileKeys(join(folder(t), 'absent'), env), []);
});

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  await new Promise((done) => server.close(done));
  return port;
}

test(
  'une promesse oubliée n’arrête pas le serveur, une exception le fait repartir proprement',
  { timeout: 60_000 },
  async (t) => {
    const directory = folder(t);
    const port = await freePort();
    const fault = `
      const url = 'http://127.0.0.1:${port}/api/health';
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      (async () => {
        for (;;) { try { if ((await fetch(url)).ok) break; } catch {} await wait(100); }
        Promise.reject(new Error('promesse oubliée'));
        await wait(200);
        console.log('toujours là : ' + (await fetch(url)).status);
        setTimeout(() => { throw new Error('exception imprévue'); }, 10);
      })();`;
    const inherited = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !/^(CORNELIUS_|PORT$|NODE_)/u.test(name)),
    );
    const server = spawn(
      process.execPath,
      [
        '--disable-warning=ExperimentalWarning',
        '--import',
        'tsx',
        '--import',
        `data:text/javascript,${encodeURIComponent(fault)}`,
        'server/index.ts',
      ],
      {
        cwd: resolve(import.meta.dirname, '..'),
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...inherited,
          PORT: String(port),
          CORNELIUS_ADMIN_PASSWORD: 'essai-du-cycle',
          CORNELIUS_DATABASE: ':memory:',
          CORNELIUS_LAN: '0',
          // Contrôlé même sans réseau local : un port libre tiré au hasard dépasserait la borne.
          CORNELIUS_HTTPS_PORT: '1444',
          CORNELIUS_MDNS: '0',
          // Le superviseur relance : rien ne doit survivre à ce test.
          CORNELIUS_SUPERVISED: '1',
          CORNELIUS_MODULES_DIR: join(directory, 'aucun'),
          CORNELIUS_MANAGED_MODULES_DIR: join(directory, 'modules'),
        },
      },
    );
    t.after(() => server.kill('SIGKILL'));
    let output = '';
    server.stdout.on('data', (chunk) => (output += String(chunk)));
    server.stderr.on('data', (chunk) => (output += String(chunk)));
    const code = await new Promise((done) => server.once('exit', done));
    assert.match(output, /Erreur imprévue, sans arrêt du serveur.*promesse oubliée/u);
    assert.match(output, /toujours là : 200/u);
    assert.match(output, /Erreur imprévue".*exception imprévue/u);
    assert.match(output, /Arrêt du serveur/u, 'les services sont fermés avant de quitter');
    assert.equal(code, 1, 'arrêt dès le démarrage : signalé au superviseur');
  },
);
