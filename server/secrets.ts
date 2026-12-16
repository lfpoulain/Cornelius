import type { DatabaseSync } from 'node:sqlite';

/** Clés saisies dans l’administration (rejouable). Elles passent avant celles du fichier .env. */
export const secretsMigration = `CREATE TABLE IF NOT EXISTS secrets (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;`;

export type SecretSource = 'admin' | 'env';

/**
 * Les clés des fournisseurs et jetons des modules portent le nom de leur variable dans .env.
 * La saisie dans l’administration prime sur .env. L’effacer rétablit la valeur de cette seule
 * variable. L’administration n’en voit que la fin.
 */
export class SecretStore {
  private readonly listeners = new Set<(name: string) => void>();
  constructor(
    private readonly db: DatabaseSync,
    private readonly env: (name: string) => string | undefined,
    private readonly now: () => number = Date.now,
  ) {}
  private stored(name: string): string | undefined {
    const row = this.db.prepare('SELECT value FROM secrets WHERE name = ?').get(name);
    return row ? String(row.value) : undefined;
  }
  get(name: string): string | undefined {
    const value = this.stored(name) ?? this.env(name);
    return value && value.trim() ? value.trim() : undefined;
  }
  source(name: string): SecretSource | null {
    if (this.stored(name)?.trim()) return 'admin';
    return this.env(name)?.trim() ? 'env' : null;
  }
  /** Les quatre derniers caractères, pour reconnaître la clé sans la dévoiler. */
  hint(name: string): string | null {
    const value = this.get(name);
    return value && value.length >= 12 ? value.slice(-4) : null;
  }
  private write(name: string, value: string): void {
    this.db
      .prepare(
        'INSERT INTO secrets (name, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      )
      .run(name, value.trim(), this.now());
  }
  set(name: string, value: string): void {
    this.write(name, value);
    this.changed(name);
  }
  /** Ne publie jamais un couple clé/adresse partiellement enregistré. */
  setForServer(name: string, value: string | null, saveAddress: () => void): void {
    this.db.exec('SAVEPOINT server_key');
    try {
      if (value === null) this.db.prepare('DELETE FROM secrets WHERE name = ?').run(name);
      else this.write(name, value);
      saveAddress();
      this.db.exec('RELEASE server_key');
    } catch (error) {
      this.db.exec('ROLLBACK TO server_key; RELEASE server_key');
      throw error;
    }
    this.changed(name);
  }
  delete(name: string): void {
    this.db.prepare('DELETE FROM secrets WHERE name = ?').run(name);
    this.changed(name);
  }
  /** Supprime tous les jetons attachés à une source de module lors de sa suppression. */
  deleteForSource(instanceId: string): void {
    const prefix = sourceSecretPrefix(instanceId);
    const names = this.db
      .prepare('SELECT name FROM secrets WHERE name LIKE ?')
      .all(`${prefix}%`)
      .map((row) => String(row.name));
    if (names.length === 0) return;
    this.db.prepare('DELETE FROM secrets WHERE name LIKE ?').run(`${prefix}%`);
    for (const name of names) this.changed(name);
  }
  /** Toutes les valeurs connues, pour les masquer dans le journal. */
  values(): string[] {
    return this.db
      .prepare('SELECT value FROM secrets')
      .all()
      .map((row) => String(row.value));
  }
  onChange(listener: (name: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private changed(name: string) {
    for (const listener of this.listeners) listener(name);
  }
}

/** Préfixe interne des jetons stockés par source dans SecretStore (jamais dans addon_instances.config). */
export function sourceSecretPrefix(instanceId: string): string {
  return `addon-source:${instanceId}:`;
}

/** Nom interne dans SecretStore d’un jeton propre à une source de module. */
export function sourceSecretKey(instanceId: string, secretName: string): string {
  return `${sourceSecretPrefix(instanceId)}${secretName}`;
}

export { secretValueError } from '../shared/secrets.js';
