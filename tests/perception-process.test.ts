import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PerceptionProcessManager } from '../server/perception-process.js';

test('PerceptionProcessManager est OFF par defaut et refuse proprement sans .venv', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cornelius-perception-'));
  try {
    const manager = new PerceptionProcessManager(dir);
    assert.deepEqual(manager.status(), {
      enabled: false,
      running: false,
      venvAvailable: false,
      lastError: null,
    });
    const res = manager.start();
    assert.equal(res.ok, false);
    assert.equal(res.status.enabled, false);
    assert.equal(res.status.running, false);
    assert.match(res.error, /\.venv/);
    const stopped = manager.stop();
    assert.equal(stopped.enabled, false);
    assert.equal(stopped.running, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
