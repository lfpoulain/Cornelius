import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/** Au-delà, un arrêt imprévu n'est plus un démarrage qui échoue en boucle. */
const stableMs = 5 * 60_000;
/** Attente avant chaque relance rapprochée ; la dernière vaut pour toutes les suivantes. */
const relaunchDelaysMs = [0, 5_000, 15_000, 30_000, 60_000];

/**
 * Relance après une erreur imprévue : immédiate la première fois, de plus en plus espacée si le
 * serveur retombe aussitôt. `crashes` est transmis à l'instance suivante.
 */
export function crashRelaunch(uptimeMs: number, previous: number) {
  const crashes = uptimeMs >= stableMs ? 1 : Math.max(0, previous) + 1;
  const delayMs = relaunchDelaysMs[Math.min(crashes, relaunchDelaysMs.length) - 1]!;
  return { crashes, delayMs };
}

/** Variables de l'environnement actuel qui viennent du fichier .env, lues au démarrage. */
export function envFileKeys(path = '.env', env: NodeJS.ProcessEnv = process.env): string[] {
  if (!existsSync(path)) return [];
  try {
    return Object.entries(parseEnv(readFileSync(path, 'utf8')))
      .filter(([name, value]) => env[name] === value)
      .map(([name]) => name);
  } catch {
    return [];
  }
}

/**
 * Environnement d'une instance relancée. Node préfère une variable déjà présente à celle du
 * fichier : laisser les anciennes valeurs de .env empêcherait la nouvelle instance de le relire.
 */
export function relaunchEnv(
  fromFile: readonly string[],
  crashes: number,
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = {
    ...env,
    CORNELIUS_RESTARTED: '1',
    CORNELIUS_CRASHES: String(crashes),
  };
  for (const name of fromFile) delete next[name];
  return next;
}
