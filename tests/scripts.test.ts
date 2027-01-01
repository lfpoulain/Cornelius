import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { parseEnv } from 'node:util';

const scripts = join(import.meta.dirname, '..', 'scripts');

test('chaque script destiné aux utilisateurs figure dans le guide des commandes', () => {
  const internal = new Set([
    'dev.ps1',
    'dev.sh',
    'lib.ps1',
    'lib.sh',
    'mesures.ts',
    'notices.ts',
    'recette-lib.ts',
    'recette.ts',
    'satellite-ajouter.ts',
    'satellite-sim.ts',
    'satellite-sonde.ts',
    'setup.ts',
    'test-modules.ts',
    'wait-server.mjs',
  ]);
  const index = readFileSync(join(scripts, 'README.md'), 'utf8');
  for (const file of readdirSync(scripts).filter((name) => /\.(sh|ps1|ts|mjs)$/u.test(name))) {
    if (internal.delete(file)) continue;
    assert.ok(index.includes(`(${file})`), `Ajouter ${file} au guide scripts/README.md`);
  }
  assert.deepEqual([...internal], [], 'Retirer les scripts internes qui ont disparu');
});

function installation(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cornelius scripts '));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  return root;
}

test('le bilan donne la fréquence minimale du navigateur et la durée maximale de vision', (t) => {
  const path = join(installation(t), 'mesures.log');
  const entries = [
    ...[60, 49, 22, 60].map((value) => ({
      details: { event: 'mesure', name: 'images', message: JSON.stringify({ value }) },
    })),
    ...[150, 400].map((durationMs) => ({
      source: 'mesure',
      event: 'vision_tool',
      details: { durationMs },
    })),
  ];
  writeFileSync(path, entries.map((entry) => JSON.stringify(entry)).join('\n'));
  const report = spawnSync(
    process.execPath,
    ['--import', import.meta.resolve('tsx'), join(scripts, 'mesures.ts'), path],
    { encoding: 'utf8' },
  );
  assert.equal(report.status, 0, report.stderr);
  assert.match(report.stdout, /moyenne 48 i\/s, minimum 22 \(n=4\)/u);
  assert.match(report.stdout, /pire 400 ms \(n=2\)/u);
});

function setup(cwd: string) {
  const launch = spawnSync(
    process.execPath,
    ['--import', import.meta.resolve('tsx'), join(scripts, 'setup.ts')],
    { cwd, encoding: 'utf8' },
  );
  assert.equal(launch.status, 0, launch.stderr);
  return readFileSync(join(cwd, '.env'), 'utf8');
}

test('setup conserve la configuration, les commentaires et les clés écrites avec des espaces', (t) => {
  const root = installation(t);
  const configured = [
    'export CORNELIUS_ADMIN_PASSWORD = "ne # pas remplacer"',
    'CORNELIUS_PERCEPTION_TOKEN = "déjà installé"',
    "OPENAI_API_KEY = 'existante' # sur cette machine",
  ].join('\r\n');
  writeFileSync(join(root, '.env'), configured);
  assert.equal(setup(root), configured);
});

test('setup complète un .env sans retour final et garde le même jeton au lancement suivant', (t) => {
  const root = installation(t);
  const existing = 'CORNELIUS_ADMIN_PASSWORD=privé\r\nCORNELIUS_PERCEPTION_TOKEN=original';
  writeFileSync(join(root, '.env'), existing);
  assert.equal(setup(root), existing + '\r\nOPENAI_API_KEY=\r\n');
  writeFileSync(join(root, '.env'), '\uFEFFPORT=3100\nCORNELIUS_PERCEPTION_TOKEN=\n');
  const completed = setup(root);
  assert.equal(parseEnv(completed).PORT, '3100');
  assert.match(parseEnv(completed).CORNELIUS_PERCEPTION_TOKEN ?? '', /^[\w-]{43}$/u);
  assert.equal(setup(root), completed);
});

test('le démarrage exige la réponse de Cornelius sur /api/health', () => {
  for (const [body, expected] of [
    ['{}', 1],
    ['{"status":"ok","version":"1.0.0"}', 0],
  ] as const) {
    const launch = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `globalThis.fetch = async () => ({ ok: true, json: async () => (${body}) });
         await import('./wait-server.mjs');`,
        'wait-server.mjs',
        'http://127.0.0.1:3000/api/health',
        '0.2',
      ],
      { cwd: scripts, encoding: 'utf8' },
    );
    assert.equal(launch.status, expected, launch.stderr);
    if (expected === 1) assert.match(launch.stderr, /Pas de réponse/u);
  }
});

test(
  'Windows vérifie l’installation et la commande avant de reprendre un PID',
  { skip: process.platform !== 'win32' },
  (t) => {
    const root = installation(t);
    const lib = join(root, 'scripts', 'lib.ps1');
    mkdirSync(join(root, 'scripts'));
    writeFileSync(lib, readFileSync(join(scripts, 'lib.ps1')));
    const command = String.raw`
    $ErrorActionPreference = 'Stop'
    . ./scripts/lib.ps1
    $env:PORT = '3200'
    if ((Get-CorneliusPort) -ne 3200) { exit 8 }
    function Invoke-WebRequest { @{ StatusCode = 200; Content = $script:body } }
    $script:body = '{"status":"ok","version":"1.0.0"}'
    if (-not (Wait-CorneliusHttp -Url 'http://localhost/api/health' -TimeoutSeconds 1)) { exit 9 }
    $script:body = '{}'
    if (Wait-CorneliusHttp -Url 'http://localhost/api/health' -TimeoutSeconds 1) { exit 10 }
    $proc = @{Name='node.exe'; CommandLine=('node --import tsx "' + $Root + '\server\index.ts"')}
    if (-not (Test-CorneliusCommand -Process $proc -Name backend)) { exit 1 }
    if (Test-CorneliusCommand -Process $proc -Name frontend) { exit 2 }
    $proc.CommandLine = 'node --import tsx C:\autre\server\index.ts'
    if (Test-CorneliusCommand -Process $proc -Name backend -Tracked) { exit 3 }
    $proc.CommandLine = 'node --env-file-if-exists=.env --import tsx server/index.ts'
    if (Test-CorneliusCommand -Process $proc -Name backend) { exit 4 }
    if (-not (Test-CorneliusCommand -Process $proc -Name backend -Tracked)) { exit 5 }
    # Après une erreur, le serveur attend parfois avant de repartir, sans port ouvert : sa
    # commande suffit à l'arrêter.
    $proc = @{Name='node.exe'; ProcessId=12; CommandLine=('node --import tsx "' + $Root + '\server\index.ts"')}
    function Get-CimInstance { param($Class, $Filter) $script:filter = $Filter; $proc }
    if (@(Get-CorneliusWorkerPids -Name backend) -ne 12) { exit 11 }
    if ($script:filter -ne "Name = 'node.exe'") { exit 12 }
    if (@(Get-CorneliusWorkerPids -Name perception).Count -ne 0) { exit 13 }
    if ($script:filter -ne "Name = 'python.exe'") { exit 14 }
    $proc.Name = 'python.exe'
    $proc.CommandLine = 'python "' + $Root + '\perception\worker.py"'
    if (-not (Test-CorneliusCommand -Process $proc -Name perception)) { exit 6 }
    $proc.CommandLine += '.bak'
    if (Test-CorneliusCommand -Process $proc -Name perception) { exit 7 }
  `;
    const launch = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
      { cwd: root, encoding: 'utf8' },
    );
    assert.equal(launch.status, 0, launch.stderr);
  },
);

test(
  'Windows ignore les préversions quand il recherche la dernière version de main',
  { skip: process.platform !== 'win32' },
  (t) => {
    const root = installation(t);
    mkdirSync(join(root, '.git'));
    mkdirSync(join(root, 'scripts'));
    for (const name of ['lib.ps1', 'update.ps1']) {
      writeFileSync(join(root, 'scripts', name), readFileSync(join(scripts, name)));
    }
    // Le faux dépôt pointe déjà sur v1.2.3. Tout autre tag doit faire échouer le test.
    const command = String.raw`
      function git {
        $global:LASTEXITCODE = 0
        switch ($args[0]) {
          'symbolic-ref' { 'main' }
          'for-each-ref' { 'v2.0.0-beta.1'; 'v2.0.0-rc'; 'v1.2.3'; 'v1.0.0' }
          'rev-parse' {
            if ($args[1] -notin @('HEAD', 'v1.2.3^{commit}', '--verify')) { throw 'tag' }
            'stable'
          }
        }
      }
      & ./scripts/update.ps1
      exit $LASTEXITCODE
    `;
    const launch = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
      { cwd: root, encoding: 'utf8' },
    );
    assert.equal(launch.status, 0, launch.stderr + launch.stdout);
    const result = JSON.parse(readFileSync(join(root, 'data/run/update-result.json'), 'utf8'));
    assert.equal(result.ok, true);
    assert.equal(result.to, 'stable');
  },
);

test(
  'Windows : une mise à jour qui échoue rend la version et les dépendances d’avant',
  { skip: process.platform !== 'win32' },
  (t) => {
    const root = installation(t);
    const origin = join(root, 'origine');
    const app = join(root, 'Cornelius de Zoé');
    const git = (cwd: string, ...args: string[]) => {
      const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.test'];
      const run = spawnSync('git', [...identity, ...args], { cwd, encoding: 'utf8' });
      assert.equal(run.status, 0, run.stderr);
      return run.stdout.trim();
    };
    const publish = (version: string) => {
      writeFileSync(join(origin, 'package.json'), JSON.stringify({ version }));
      writeFileSync(join(origin, 'package-lock.json'), version);
      git(origin, 'add', '.');
      git(origin, 'commit', '--quiet', '-m', version);
      git(origin, 'tag', 'v' + version);
      return git(origin, 'rev-parse', 'HEAD');
    };
    mkdirSync(join(origin, 'scripts'), { recursive: true });
    git(origin, 'init', '--quiet', '--initial-branch=main');
    for (const name of ['lib.ps1', 'update.ps1'])
      writeFileSync(join(origin, 'scripts', name), readFileSync(join(scripts, name)));
    writeFileSync(join(origin, 'scripts', 'stop.ps1'), '');
    // Comme restart.ps1 sans Internet : npm ci ne remet rien, donc rien ne démarre.
    writeFileSync(
      join(origin, 'scripts', 'restart.ps1'),
      'if (Test-Path ./node_modules/version) { exit 0 }\r\nexit 1\r\n',
    );
    const before = publish('1.0.0');
    git(root, 'clone', '--quiet', origin, app);
    mkdirSync(join(app, 'node_modules'));
    writeFileSync(join(app, 'node_modules', 'version'), 'ancien');
    writeFileSync(join(app, 'node_modules', '.package-lock.json'), '{}');
    publish('1.1.0');
    const launch = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/update.ps1'],
      { cwd: app, encoding: 'utf8' },
    );
    assert.equal(launch.status, 1, launch.stderr + launch.stdout);
    const result = JSON.parse(readFileSync(join(app, 'data/run/update-result.json'), 'utf8'));
    assert.equal(result.ok, false);
    assert.match(result.message, /revenu à la version précédente/u);
    assert.equal(git(app, 'rev-parse', 'HEAD'), before);
    assert.equal(readFileSync(join(app, 'node_modules', 'version'), 'utf8'), 'ancien');
    assert.deepEqual(
      readdirSync(join(app, 'data', 'run')).filter((name) => name.startsWith('node_modules')),
      [],
    );
  },
);

test(
  'Linux vérifie les échecs de mise à jour et les options de modèles sans téléchargement',
  { skip: process.platform !== 'linux' },
  (t) => {
    const root = installation(t);
    const launch = spawnSync('bash', [join(import.meta.dirname, 'scripts-linux.sh'), scripts], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(launch.status, 0, launch.stdout + launch.stderr);
  },
);
