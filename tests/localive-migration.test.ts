import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { CustomProviderRepository } from '../server/custom-provider.js';
import { SecretStore } from '../server/secrets.js';
import { migrations, openDatabase, SessionPreferences } from '../server/storage.js';
import { VoiceUsage } from '../server/voice-usage.js';
import { DEFAULT_LOCALIVE_BASE_URL } from '../shared/localive.js';

test('la migration bêta puis les changements de fournisseur préservent les choix et les compteurs', () => {
  const beta = migrations.findIndex((sql) => sql.includes('localive_preferences'));
  assert.ok(beta > 0);
  const directory = mkdtempSync(join(tmpdir(), 'cornelius-localive-'));
  const path = join(directory, 'cornelius.sqlite');
  let db = new DatabaseSync(path);
  try {
    // Reconstituer la dernière base bêta avant Localive, sans les migrations suivantes.
    db.exec('PRAGMA foreign_keys = ON');
    for (const sql of migrations.slice(0, beta)) db.exec(sql);
    db.exec(`PRAGMA user_version = ${beta};
      UPDATE voice_provider_preferences SET provider = 'xai' WHERE id = 1;
      UPDATE xai_voice_preferences SET voice = 'rex', per_minute = 0.08 WHERE id = 1;
      UPDATE voice_preferences SET voice = 'brise' WHERE id = 1;
      UPDATE live_preferences SET base_url = 'https://ancien.example/v1',
        delegation_model = 'modele-maison' WHERE id = 1;
      UPDATE custom_provider_preferences SET memory_provider = 'mistral' WHERE id = 1;
      INSERT INTO secrets (name, value, updated_at) VALUES ('OPENAI_API_KEY', 'cle-historique', 1);
      UPDATE voice_usage_price SET per_minute = 0.05, currency = '€' WHERE id = 1;
      INSERT INTO voice_usage_days (day, provider, seconds, sessions) VALUES
        ('2026-12-11', 'openai', 120, 2),
        ('2026-12-11', 'mistral', 60, 1),
        ('2026-12-11', 'xai', 90, 3);`);

    const reopen = () => {
      db.close();
      db = openDatabase(path);
      return new SessionPreferences(db);
    };
    const usage = () =>
      new VoiceUsage(
        db,
        () => Date.UTC(2026, 11, 11, 12),
        () => 'UTC',
      );
    const checkHistory = (localive: boolean) => {
      const prefs = new SessionPreferences(db);
      assert.equal(prefs.getLiveBaseUrl(), 'https://ancien.example/v1');
      assert.equal(prefs.getDelegationModel(), 'modele-maison');
      assert.equal(prefs.getSpeechVoice(), 'brise');
      assert.equal(prefs.getXaiVoice(), 'rex');
      assert.equal(new CustomProviderRepository(db).get().memoryProvider, 'mistral');
      const secrets = new SecretStore(db, () => undefined);
      assert.equal(secrets.get('OPENAI_API_KEY'), 'cle-historique');
      assert.equal(secrets.get('LOCALIVE_API_KEY'), undefined);
      const view = usage().view();
      assert.equal(view.perMinute, 0.05);
      assert.equal(view.xaiPerMinute, 0.08);
      assert.equal(view.currency, '€');
      assert.equal(view.today.seconds, localive ? 315 : 270);
      assert.equal(view.today.sessions, localive ? 7 : 6);
      assert.equal(view.today.cost, 0.05);
      assert.equal(view.today.xaiCost, 0.12);
      assert.deepEqual(
        db
          .prepare('SELECT provider, seconds, sessions FROM voice_usage_days ORDER BY provider')
          .all()
          .map((row) => ({ ...row })),
        [
          ...(localive ? [{ provider: 'localive', seconds: 45, sessions: 1 }] : []),
          { provider: 'mistral', seconds: 60, sessions: 1 },
          { provider: 'openai', seconds: 120, sessions: 2 },
          { provider: 'xai', seconds: 90, sessions: 3 },
        ],
      );
    };

    let prefs = reopen();
    assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, migrations.length);
    assert.equal(prefs.getVoiceProvider(), 'xai');
    const defaults = { baseUrl: DEFAULT_LOCALIVE_BASE_URL, voice: 'female' };
    assert.deepEqual(prefs.getLocalive(), defaults);
    checkHistory(false);

    const localive = { baseUrl: 'http://127.0.0.1:9999/v1', voice: 'male' } as const;
    // Refuser le choix du fournisseur pour vérifier le retour à l’adresse et à la voix initiales.
    db.exec(`CREATE TEMP TRIGGER refuse_switch BEFORE UPDATE ON voice_provider_preferences
      BEGIN SELECT RAISE(ABORT, 'switch refused'); END;`);
    assert.throws(() => prefs.setVoiceProvider('localive', localive), /switch refused/u);
    assert.equal(prefs.getVoiceProvider(), 'xai');
    assert.deepEqual(prefs.getLocalive(), defaults);
    db.exec('DROP TRIGGER refuse_switch');
    prefs.setVoiceProvider('localive', localive);
    usage().add(45, 'localive');

    prefs = reopen();
    assert.equal(prefs.getVoiceProvider(), 'localive');
    assert.deepEqual(prefs.getLocalive(), localive);
    checkHistory(true);
    prefs.setVoiceProvider('openai');
    prefs = reopen();
    assert.equal(prefs.getVoiceProvider(), 'openai');
    assert.deepEqual(prefs.getLocalive(), localive);
    checkHistory(true);
    // Changer de serveur puis redémarrer ne doit pas déplacer le jeton du fichier .env.
    assert.equal(prefs.bindLocaliveEnv(), localive.baseUrl);
    prefs.setVoiceProvider('localive', { baseUrl: 'http://127.0.0.1:9998/v1', voice: 'female' });
    prefs = reopen();
    assert.equal(prefs.bindLocaliveEnv(), localive.baseUrl);
  } finally {
    if (db.isOpen) db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
