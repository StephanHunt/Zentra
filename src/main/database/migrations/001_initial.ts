export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_bookmarks_and_history',
    sql: `
      CREATE TABLE IF NOT EXISTS bookmarks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        url TEXT NOT NULL UNIQUE,
        favicon TEXT,
        folder TEXT NOT NULL DEFAULT 'General',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_bookmarks_folder
        ON bookmarks(folder);

      CREATE INDEX IF NOT EXISTS idx_bookmarks_created
        ON bookmarks(created_at DESC);

      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        favicon TEXT,
        visited_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_history_visited
        ON history(visited_at DESC);

      CREATE INDEX IF NOT EXISTS idx_history_url
        ON history(url);
    `,
  },
];
