import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { DEFAULT_ADMIN_PASSWORD } from '../server/config.js';

const path = '.env';
const defaultPassword = DEFAULT_ADMIN_PASSWORD;
if (!existsSync(path)) {
  writeFileSync(
    path,
    [
      'PORT=3000',
      'CORNELIUS_DATABASE=data/cornelius.sqlite',
      'CORNELIUS_ADMIN_PASSWORD=' + defaultPassword,
      'CORNELIUS_PERCEPTION_TOKEN=' + randomBytes(32).toString('base64url'),
      'OPENAI_API_KEY=',
      '',
    ].join('\n'),
    { flag: 'wx', mode: 0o600 },
  );
  console.info('Configuration locale créée dans .env.');
} else {
  const original = readFileSync(path, 'utf8');
  let value = original
    .replace(/^\uFEFF/, '')
    .replace(/^CORNELIUS_(?:ADMIN|KIOSK)_TOKEN=.*\r?\n?/gm, '');
  // Les mêmes règles que le serveur, y compris « export », espaces, guillemets et doublons.
  const env = parseEnv(value);
  const missing = [];
  if (!env.CORNELIUS_ADMIN_PASSWORD) {
    value = value.replace(/^CORNELIUS_ADMIN_PASSWORD=(?:\r?\n|$)/gm, '');
    missing.push('CORNELIUS_ADMIN_PASSWORD=' + defaultPassword);
  }
  if (!env.CORNELIUS_PERCEPTION_TOKEN) {
    value = value.replace(/^CORNELIUS_PERCEPTION_TOKEN=(?:\r?\n|$)/gm, '');
    missing.push('CORNELIUS_PERCEPTION_TOKEN=' + randomBytes(32).toString('base64url'));
  }
  if (env.OPENAI_API_KEY === undefined) missing.push('OPENAI_API_KEY=');
  if (missing.length) {
    const newline = original.includes('\r\n') ? '\r\n' : '\n';
    if (value && !value.endsWith('\n')) value += newline;
    value += missing.join(newline) + newline;
  }
  if (value !== original) writeFileSync(path, value, { mode: 0o600 });
  console.info('Configuration conservée. Mot de passe et champs matériels vérifiés.');
}
