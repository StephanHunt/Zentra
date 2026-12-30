import type { Migration } from './001_initial.ts';

export const DOWNLOADS_MIGRATION: Migration = {
  version: 3,
  name: 'downloads_history',
  sql: `
    CREATE TABLE IF NOT EXISTS downloads (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      url TEXT NOT NULL,
      save_path TEXT NOT NULL,
      mime_type TEXT,
      total_bytes INTEGER NOT NULL DEFAULT 0,
      received_bytes INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      completed_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_downloads_started
      ON downloads(started_at DESC);
  `,
};
