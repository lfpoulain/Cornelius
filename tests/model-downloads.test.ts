import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { ModelDownloads } from '../server/model-downloads.js';

function child() {
  return Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    killed: false,
    kill() {
      this.killed = true;
      return true;
    },
  });
}

function modelRoot(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cornelius-vision-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'perception'));
  mkdirSync(join(root, 'models', 'lfm3-vl-2b'), { recursive: true });
  writeFileSync(
    join(root, 'perception/models.json'),
    JSON.stringify([
      {
        id: '2b',
        name: 'lfm3-vl-2b',
        files: [{ name: 'cpu.onnx' }],
        gpuFiles: [{ name: 'gpu.onnx' }],
      },
    ]),
  );
  return root;
}

test('les téléchargements sont exclusifs, progressent et reprennent après erreur sans événement ancien', (t) => {
  const children: ReturnType<typeof child>[] = [];
  let installed = 0;
  const launched: { model: string; device: string }[] = [];
  const downloads = new ModelDownloads(
    () => {},
    () => installed++,
    modelRoot(t),
    (model, device) => {
      launched.push({ model, device });
      const value = child();
      children.push(value);
      return value as unknown as ChildProcess;
    },
  );
  try {
    downloads.ensure();
    downloads.ensure();
    assert.equal(children.length, 1);
    assert.deepEqual(launched[0], { model: '2b', device: 'auto' });
    assert.throws(() => downloads.setDevice('cpu'), /en cours/);
    children[0]!.stdout.write(
      JSON.stringify({
        state: 'downloading',
        file: 'weights',
        completed: 1,
        files: 2,
        received: 1024,
        total: 4096,
      }) + '\n',
    );
    assert.equal(downloads.snapshot()['2b'].received, 1024);
    children[0]!.emit('error', new Error('réseau indisponible'));
    assert.equal(downloads.snapshot()['2b'].state, 'failed');
    downloads.ensure();
    children[0]!.emit('close', 1);
    assert.equal(downloads.snapshot()['2b'].state, 'checking');
    children[1]!.stdout.write('{"state":"ready"}\n');
    assert.equal(installed, 0);
    children[1]!.emit('close', 0);
    assert.equal(installed, 1);
    assert.equal(downloads.snapshot()['2b'].state, 'ready');
    downloads.setDevice('cpu');
    assert.equal(children.length, 2);
    downloads.ensure();
    assert.deepEqual(launched[2], { model: '2b', device: 'cpu' });
    downloads.dispose();
    assert.equal(children[2]!.killed, true);
    children[2]!.stdout.write('{"state":"ready"}\n');
    children[2]!.emit('close', 0);
    assert.equal(installed, 1);
  } finally {
    downloads.dispose();
  }
});

test('en automatique, les fichiers GPU seuls ne suffisent pas sur une machine CPU', (t) => {
  const root = modelRoot(t);
  const directory = join(root, 'models', 'lfm3-vl-2b');
  writeFileSync(join(directory, 'gpu.onnx'), 'fp16');
  const launched: string[] = [];
  const downloads = new ModelDownloads(
    () => {},
    () => {},
    root,
    (_model, device) => {
      launched.push(device);
      return child() as unknown as ChildProcess;
    },
  );
  t.after(() => downloads.dispose());
  downloads.setAutomaticDevice('cpu');
  assert.equal(downloads.isInstalled(), false);
  assert.equal(downloads.snapshot()['2b'].state, 'missing');
  downloads.setDevice('gpu');
  assert.equal(downloads.snapshot()['2b'].variant, 'gpu');
  downloads.setDevice('auto');
  assert.equal(downloads.isInstalled(), false);
  assert.deepEqual(launched, []);
  writeFileSync(join(directory, 'cpu.onnx'), 'q4');
  downloads.setAutomaticDevice('gpu');
  assert.equal(downloads.snapshot()['2b'].variant, 'gpu');
  downloads.setAutomaticDevice('cpu');
  assert.equal(downloads.snapshot()['2b'].variant, 'cpu');
  downloads.ensure();
  assert.deepEqual(launched, ['cpu']);
});

test('la connexion d’un worker CPU pendant la vérification GPU évite un chargement incompatible', (t) => {
  const root = modelRoot(t);
  writeFileSync(join(root, 'models', 'lfm3-vl-2b', 'gpu.onnx'), 'fp16');
  const launcher = child();
  let installed = 0;
  const downloads = new ModelDownloads(
    () => {},
    () => installed++,
    root,
    () => launcher as unknown as ChildProcess,
  );
  t.after(() => downloads.dispose());
  downloads.ensure();
  downloads.setAutomaticDevice('cpu');
  assert.equal(downloads.snapshot()['2b'].state, 'checking');
  launcher.stdout.write('{"state":"ready","variant":"gpu"}\n');
  launcher.emit('close', 0);
  assert.equal(installed, 0);
  assert.equal(downloads.snapshot()['2b'].state, 'missing');
});

test('le vrai installateur Python vérifie les poids et conserve les fichiers entre deux installations', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'cornelius-model-test-'));
  const data = Buffer.from('poids de test déterministes');
  let requests = 0;
  const server = createServer((_req, response) => {
    requests++;
    response.writeHead(200, { 'content-length': data.length });
    response.end(data);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address() as { port: number };
  mkdirSync(join(root, 'perception'));
  copyFileSync(
    resolve('perception/download_models.py'),
    join(root, 'perception/download_models.py'),
  );
  const entry = {
    name: 'weights.onnx',
    url: `http://127.0.0.1:${address.port}/weights`,
    sha256: createHash('sha256').update(data).digest('hex'),
  };
  writeFileSync(
    join(root, 'perception/models.json'),
    JSON.stringify([
      {
        id: '2b',
        name: 'lfm3-vl-2b',
        shared: [{ ...entry, name: 'tokenizer.json' }],
        files: [entry],
        gpuFiles: [{ ...entry, name: 'weights_gpu.onnx' }],
        license: entry.url,
      },
    ]),
  );
  // L’installateur n’utilise que la bibliothèque standard : sans .venv (CI), le Python du système suffit.
  const localPython = resolve(
    process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python',
  );
  const python = existsSync(localPython)
    ? localPython
    : process.platform === 'win32'
      ? 'python'
      : 'python3';
  const downloads = new ModelDownloads(
    () => {},
    () => {},
    root,
    (model, device) =>
      spawn(
        python,
        [
          join(root, 'perception/download_models.py'),
          '--vision-only',
          '--json',
          '--model',
          model,
          '--device',
          device,
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      ),
  );
  t.after(async () => {
    downloads.dispose();
    await new Promise<void>((done) => server.close(() => done()));
    rmSync(root, { recursive: true, force: true });
  });
  async function install(device: 'cpu' | 'gpu' | 'auto') {
    downloads.setDevice(device);
    downloads.ensure();
    const deadline = Date.now() + 10_000;
    while (['checking', 'downloading'].includes(downloads.snapshot()['2b'].state)) {
      if (Date.now() > deadline) throw new Error('Installateur bloqué');
      await new Promise((done) => setTimeout(done, 20));
    }
    const status = downloads.snapshot()['2b'];
    assert.equal(status.state, 'ready', status.error ?? '');
    assert.equal(status.variant, device === 'auto' ? 'cpu' : device);
    const filename = device === 'gpu' ? 'weights_gpu.onnx' : 'weights.onnx';
    assert.deepEqual(readFileSync(join(root, 'models', 'lfm3-vl-2b', filename)), data);
  }
  await install('cpu');
  assert.ok(downloads.isInstalled());
  const cpuRequests = requests;
  // Le worker peut utiliser ces poids CPU sur une machine GPU. Les vérifier
  // ne doit pas télécharger les poids fp16 sans confirmation.
  downloads.setAutomaticDevice('gpu');
  downloads.setDevice('auto');
  assert.equal(downloads.snapshot()['2b'].variant, 'cpu');
  await install('auto');
  assert.equal(requests, cpuRequests);
  downloads.setDevice('gpu');
  assert.equal(downloads.isInstalled(), false);
  assert.equal(downloads.snapshot()['2b'].state, 'missing');
  assert.equal(requests, cpuRequests);
  await install('gpu');
  const previous = requests;
  downloads.setDevice('cpu');
  assert.equal(downloads.snapshot()['2b'].state, 'present');
  assert.equal(downloads.snapshot()['2b'].variant, 'cpu');
  await install('cpu');
  assert.equal(
    requests,
    previous,
    'aucun téléchargement si poids et licence sont présents et vérifiés',
  );
});
