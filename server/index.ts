import { spawn } from 'node:child_process';
import { existsSync, openSync } from 'node:fs';
import { createServer } from 'node:https';
import { dirname, join } from 'node:path';
import { createApp } from './app.js';
import { explicitlySupervised, loadConfig } from './config.js';
import { announceSatellites } from './discovery.js';
import { crashRelaunch, envFileKeys, relaunchEnv } from './lifecycle.js';
import {
  allowedHostname,
  ensureCertificate,
  localAddresses,
  tlsWithHttpRedirect,
} from './network.js';

/** Écoute un port ; après un redémarrage, attend que l’ancienne instance l’ait libéré. */
async function listenWithRetry(listen: () => Promise<unknown>) {
  const retries = process.env.CORNELIUS_RESTARTED === '1' ? 20 : 0;
  for (let attempt = 0; ; attempt++) {
    try {
      return await listen();
    } catch (error) {
      if ((error as { code?: string }).code !== 'EADDRINUSE' || attempt >= retries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

try {
  // Lu avant toute modification du fichier, pour qu’une relance en prenne les nouvelles valeurs.
  const fromEnvFile = envFileKeys();
  const config = loadConfig();
  // Réseau local : HTTPS obligatoire, sans quoi les navigateurs refusent le micro (et le mot
  // de passe administrateur passerait en clair).
  const certificate = config.lan
    ? await ensureCertificate({
        directory: join(
          config.databasePath === ':memory:' ? 'data' : dirname(config.databasePath),
          'tls',
        ),
        certPath: config.tlsCert,
        keyPath: config.tlsKey,
      })
    : null;
  if (certificate) {
    config.tlsFingerprint = certificate.fingerprint;
    config.tlsKeyFingerprint = certificate.keyFingerprint;
  }
  let lanServer: ReturnType<typeof createServer> | null = null;
  let lanPort: ReturnType<typeof tlsWithHttpRedirect> | null = null;
  let unannounce: (() => Promise<void>) | null = null;
  let mdnsFailed = false;
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await unannounce?.().catch(() => {});
    lanPort?.close();
    lanServer?.close();
    lanServer?.closeAllConnections();
    // Une connexion qui traîne ne bloque pas l’arrêt plus de quelques secondes.
    await Promise.race([app.close(), new Promise((resolve) => setTimeout(resolve, 4000))]);
  };
  /**
   * Redémarrage demandé par l’administration, ou reprise après une erreur imprévue. Sous un
   * superviseur (systemd avec Restart=always, add-on Home Assistant), il suffit de quitter.
   * Sinon, une nouvelle instance est lancée avec les mêmes arguments, journaux dans
   * data/run/logs comme avec les scripts, puis celle-ci s’arrête ; la nouvelle relit .env.
   */
  const restart = async (crash = { crashes: 0, delayMs: 0 }) => {
    await stop();
    if (!config.supervised) {
      if (crash.delayMs) await new Promise((resolve) => setTimeout(resolve, crash.delayMs));
      const logs = join('data', 'run', 'logs');
      const output = (name: string) =>
        existsSync(logs) ? openSync(join(logs, `backend.${name}.log`), 'a') : 'ignore';
      const child = spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
        cwd: process.cwd(),
        detached: true,
        windowsHide: true,
        stdio: ['ignore', output('out'), output('err')],
        env: relaunchEnv(fromEnvFile, crash.crashes),
      });
      child.unref();
    }
    process.exit(0);
  };
  const { app, logs } = await createApp(config, { restart: () => void restart() });
  // Une promesse oubliée ne rend pas le serveur inutilisable : elle est notée, le miroir continue.
  process.on('unhandledRejection', (error) =>
    logs.write('error', 'local', 'Erreur imprévue, sans arrêt du serveur', { error }),
  );
  // Une exception que rien n’a attrapée laisse un état incertain : Cornelius repart de zéro. Sans
  // cela, lancé par les scripts, le miroir resterait muet jusqu’à une relance à la main.
  process.on('uncaughtException', (error) => {
    logs.write('error', 'local', 'Erreur imprévue', { error });
    if (stopping) return;
    const crash = crashRelaunch(
      process.uptime() * 1000,
      Number(process.env.CORNELIUS_CRASHES) || 0,
    );
    logs.write('warn', 'local', 'Redémarrage après une erreur imprévue', { ...crash });
    // L’add-on Home Assistant relance sur 0 et signale le reste : un arrêt dès le démarrage en
    // est un vrai.
    if (config.supervised && process.uptime() < 60) void stop().finally(() => process.exit(1));
    else void restart(crash);
  });
  // HTTP sur la seule boucle locale : le navigateur de la machine, la perception et le
  // générateur d'images.
  await listenWithRetry(() => app.listen({ host: '127.0.0.1', port: config.port }));
  console.info(`Cornelius · http://127.0.0.1:${config.port}`);
  if (certificate) {
    const openLan = async () => {
      const server = createServer({ key: certificate.key, cert: certificate.cert }, (req, res) =>
        app.routing(req, res),
      );
      lanServer = server;
      // Les WebSocket du miroir et de l'administration passent par le même routage.
      server.on('upgrade', (req, socket, head) => app.server.emit('upgrade', req, socket, head));
      // Le même port répond en HTTP par une redirection : taper l'adresse sans « s » suffit.
      const front = tlsWithHttpRedirect(server, (host) =>
        allowedHostname(host, true, config.allowedHosts ?? []),
      );
      lanPort = front;
      await listenWithRetry(
        () =>
          new Promise<void>((resolve, reject) => {
            front.once('error', reject);
            front.listen(config.httpsPort, '0.0.0.0', () => {
              front.off('error', reject);
              resolve();
            });
          }),
      );
      front.on('error', (error) =>
        logs.write('error', 'local', 'Erreur du port du réseau local', { error }),
      );
      for (const address of localAddresses())
        console.info(`Réseau local · https://${address}:${config.httpsPort}`);
      console.info(`Empreinte du certificat · ${certificate.fingerprint}`);
      if (config.mdns !== false) {
        unannounce = announceSatellites({
          port: config.httpsPort ?? 3443,
          keyFingerprint: certificate.keyFingerprint,
          onError: (error) => {
            // Répétée à chaque nouvel essai : une fois suffit au journal.
            if (!mdnsFailed)
              logs.write('warn', 'local', 'Annonce mDNS des satellites impossible', { error });
            mdnsFailed = true;
          },
        });
        console.info('Satellites · annonce mDNS _cornelius._tcp');
      }
    };
    try {
      await openLan();
    } catch (error) {
      // Port déjà pris, ou réservé par Windows : le miroir de cet ordinateur fonctionne sans lui.
      // Sous l’add-on, le superviseur doit voir l’arrêt pour le signaler et relancer.
      if (explicitlySupervised()) throw error;
      logs.write('error', 'local', 'Accès depuis les autres appareils impossible', {
        port: config.httpsPort,
        conseil: 'Choisissez un autre port avec CORNELIUS_HTTPS_PORT dans .env, puis redémarrez.',
        error,
      });
    }
  }
  // Une liaison à moitié fermée retiendrait le processus bien après la fin de ses services.
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => void stop().finally(() => process.exit(0)));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Démarrage impossible.');
  // Sortir pour de bon : un démarrage à moitié fait garderait un processus sans miroir, que ni
  // le script ni le superviseur ne verraient en panne.
  process.exit(1);
}
