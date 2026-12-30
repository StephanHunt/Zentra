import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS, type Migration } from './migrations/001_initial.ts';
import { PRIVACY_AND_STATE_MIGRATION } from './migrations/002_privacy_and_state.ts';
import { DOWNLOADS_MIGRATION } from './migrations/003_downloads.ts';

const ALL_MIGRATIONS: Migration[] = [
  ...MIGRATIONS,
  PRIVACY_AND_STATE_MIGRATION,
  DOWNLOADS_MIGRATION,
];

export class DatabaseManager {
  readonly connection: DatabaseSync;
  readonly dbPath: string;
  private closed = false;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }

    this.connection = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.connection.exec('PRAGMA journal_mode = WAL;');
    }
    this.connection.exec('PRAGMA foreign_keys = ON;');
    this.connection.exec('PRAGMA busy_timeout = 5000;');

    this.runMigrations();
  }

  getSchemaVersion(): number {
    const row = this.connection
      .prepare(
        'SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations',
      )
      .get() as { version: number } | undefined;
    return Number(row?.version ?? 0);
  }

  backupTo(destPath: string): void {
    const trimmed = destPath.trim();
    if (!trimmed) {
      throw new Error('Backup destination path cannot be empty.');
    }
    const resolvedDest = path.resolve(trimmed);
    if (
      this.dbPath !== ':memory:' &&
      path.resolve(this.dbPath) === resolvedDest
    ) {
      throw new Error(
        'Backup destination must be different from the active database.',
      );
    }
    fs.mkdirSync(path.dirname(resolvedDest), { recursive: true });
    if (fs.existsSync(resolvedDest)) {
      fs.unlinkSync(resolvedDest);
    }
    const escapedPath = resolvedDest.replaceAll("'", "''");
    this.connection.exec(`VACUUM INTO '${escapedPath}';`);
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.connection.close();
  }

  private runMigrations(): void {
    this.connection.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      );
    `);

    const appliedRows = this.connection
      .prepare('SELECT version FROM schema_migrations')
      .all() as Array<{ version: number }>;
    const appliedVersions = new Set(
      appliedRows.map((row) => Number(row.version)),
    );

    const insertMigration = this.connection.prepare(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
    );

    const pending = [...ALL_MIGRATIONS]
      .sort((a, b) => a.version - b.version)
      .filter((migration) => !appliedVersions.has(migration.version));

    for (const migration of pending) {
      this.connection.exec('BEGIN');
      try {
        this.connection.exec(migration.sql);
        insertMigration.run(migration.version, migration.name, Date.now());
        this.connection.exec('COMMIT');
      } catch (error) {
        this.connection.exec('ROLLBACK');
        throw error;
      }
    }
  }
}
