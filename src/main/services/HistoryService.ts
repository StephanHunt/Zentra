import type { DatabaseSync } from 'node:sqlite';
import type { HistoryClearRange, HistoryEntry } from '../../shared/types.ts';
import {
  getDisplayHost,
  isAllowedFaviconUrl,
  isAllowedNavigationUrl,
} from '../../shared/urlUtils.ts';

interface HistoryRow {
  id: number;
  url: string;
  title: string;
  favicon: string | null;
  visited_at: number;
}

const RANGE_MS: Record<Exclude<HistoryClearRange, 'all'>, number> = {
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
};

const METADATA_UPDATE_WINDOW_MS = 5 * 60_000;

function escapeLikePattern(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

function mapRow(row: HistoryRow): HistoryEntry {
  return {
    id: Number(row.id),
    url: String(row.url),
    title: String(row.title),
    favicon: row.favicon === null ? null : String(row.favicon),
    visitedAt: Number(row.visited_at),
  };
}

export class HistoryService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  recordVisit(input: {
    url: string;
    title?: string;
    favicon?: string | null;
    isPrivate?: boolean;
    visitedAt?: number;
  }): HistoryEntry | null {
    // Privacy invariant: private session visits are never stored in normal history DB.
    if (input.isPrivate) {
      return null;
    }
    if (!isAllowedNavigationUrl(input.url)) {
      return null;
    }

    const canonicalUrl = new URL(input.url).href;
    const title = input.title?.trim() || getDisplayHost(canonicalUrl);
    const favicon =
      input.favicon && isAllowedFaviconUrl(input.favicon)
        ? input.favicon
        : null;
    const visitedAt = input.visitedAt ?? Date.now();

    const info = this.db
      .prepare(
        `INSERT INTO history (url, title, favicon, visited_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(canonicalUrl, title, favicon, visitedAt);

    return {
      id: Number(info.lastInsertRowid),
      url: canonicalUrl,
      title,
      favicon,
      visitedAt,
    };
  }

  updateLatestMetadata(input: {
    url: string;
    title?: string;
    favicon?: string | null;
    isPrivate?: boolean;
    nowMs?: number;
  }): void {
    if (input.isPrivate || !isAllowedNavigationUrl(input.url)) {
      return;
    }

    const canonicalUrl = new URL(input.url).href;
    const cutoff = (input.nowMs ?? Date.now()) - METADATA_UPDATE_WINDOW_MS;
    const row = this.db
      .prepare(
        `SELECT id, url, title, favicon, visited_at
         FROM history
         WHERE url = ? AND visited_at >= ?
         ORDER BY visited_at DESC, id DESC
         LIMIT 1`,
      )
      .get(canonicalUrl, cutoff) as unknown as HistoryRow | undefined;

    if (!row) {
      return;
    }

    const nextTitle =
      input.title !== undefined && input.title.trim().length > 0
        ? input.title.trim()
        : row.title;
    const nextFavicon =
      input.favicon !== undefined
        ? input.favicon && isAllowedFaviconUrl(input.favicon)
          ? input.favicon
          : null
        : row.favicon;

    this.db
      .prepare('UPDATE history SET title = ?, favicon = ? WHERE id = ?')
      .run(nextTitle, nextFavicon, Number(row.id));
  }

  list(query?: string, limit = 200): HistoryEntry[] {
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
    const trimmedQuery = query?.trim() ?? '';

    if (trimmedQuery.length > 0) {
      const pattern = `%${escapeLikePattern(trimmedQuery)}%`;
      const rows = this.db
        .prepare(
          `SELECT id, url, title, favicon, visited_at
           FROM history
           WHERE title LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\'
           ORDER BY visited_at DESC, id DESC
           LIMIT ?`,
        )
        .all(pattern, pattern, safeLimit) as unknown as HistoryRow[];
      return rows.map(mapRow);
    }

    const rows = this.db
      .prepare(
        `SELECT id, url, title, favicon, visited_at
         FROM history
         ORDER BY visited_at DESC, id DESC
         LIMIT ?`,
      )
      .all(safeLimit) as unknown as HistoryRow[];
    return rows.map(mapRow);
  }

  remove(id: number): void {
    this.db.prepare('DELETE FROM history WHERE id = ?').run(id);
  }

  clear(range: HistoryClearRange, nowMs = Date.now()): number {
    if (range === 'all') {
      const result = this.db.prepare('DELETE FROM history').run();
      return Number(result.changes);
    }
    const cutoff = nowMs - RANGE_MS[range];
    const result = this.db
      .prepare('DELETE FROM history WHERE visited_at >= ?')
      .run(cutoff);
    return Number(result.changes);
  }
}
