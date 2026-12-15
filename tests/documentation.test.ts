import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

const root = join(import.meta.dirname, '..');

test('les liens locaux des guides et les renvois vers les scripts restent valides', () => {
  const sources = [
    'README.md',
    'CONTRIBUTING.md',
    'scripts/README.md',
    ...readdirSync(join(root, 'docs'), { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.md'))
      .map((name) => join('docs', name)),
  ];
  const missing: string[] = [];
  for (const source of sources) {
    const file = join(root, source);
    const markdown = readFileSync(file, 'utf8').replace(/^```[^]*?^```/gm, '');
    for (const [, target] of markdown.matchAll(/\]\(([^\s)#?]+)/gu)) {
      if (!target || /^(?:[a-z]+:|\/)/iu.test(target)) continue;
      if (!existsSync(resolve(dirname(file), decodeURIComponent(target)))) {
        missing.push(source + ' → ' + target);
      }
    }
  }
  assert.deepEqual(missing, []);
});
