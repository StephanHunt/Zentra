import type { Migration } from './001_initial.ts';

export const PRIVACY_AND_STATE_MIGRATION: Migration = {
  version: 2,
  name: 'privacy_and_adblock_state',
  sql: `
    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS adblock_allowlist (
      host TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL
    );
  `,
};
