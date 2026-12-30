import type { DatabaseSync } from 'node:sqlite';
import type {
  BookmarkCreateInput,
  BookmarkItem,
  BookmarkUpdateInput,
  ServiceResult,
} from '../../shared/types.ts';
import {
  getDisplayHost,
  isAllowedFaviconUrl,
  isAllowedNavigationUrl,
  normalizeUserInput,
} from '../../shared/urlUtils.ts';

interface BookmarkRow {
  id: number;
  title: string;
  url: string;
  favicon: string | null;
  folder: string;
  created_at: number;
  updated_at: number;
}

const DEFAULT_FOLDER = 'General';

function escapeLikePattern(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

function mapRow(row: BookmarkRow): BookmarkItem {
  return {
    id: Number(row.id),
    title: String(row.title),
    url: String(row.url),
    favicon: row.favicon === null ? null : String(row.favicon),
    folder: String(row.folder),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function normalizeBookmarkUrl(rawUrl: string): ServiceResult<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Bookmark URL cannot be empty.' };
  }
  if (isAllowedNavigationUrl(trimmed)) {
    return { ok: true, data: new URL(trimmed).href };
  }
  const normalized = normalizeUserInput(trimmed);
  if (normalized.kind === 'blocked') {
    return { ok: false, error: normalized.reason };
  }
  if (normalized.kind === 'home') {
    return {
      ok: false,
      error: 'The internal start page cannot be bookmarked.',
    };
  }
  // Reject bare search phrases when manually adding a bookmark URL.
  if (trimmed.includes(' ') || !trimmed.includes('.')) {
    return {
      ok: false,
      error: 'Please enter a valid http:// or https:// URL.',
    };
  }
  return { ok: true, data: normalized.url };
}

function normalizeFolder(folder?: string): string {
  const trimmed = folder?.trim();
  return trimmed && trimmed.length > 0 ? trimmed.slice(0, 60) : DEFAULT_FOLDER;
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return error.message.toUpperCase().includes('UNIQUE CONSTRAINT');
}

export class BookmarkService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(query?: string, folder?: string): BookmarkItem[] {
    const trimmedQuery = query?.trim() ?? '';
    const trimmedFolder = folder?.trim() ?? '';
    const hasQuery = trimmedQuery.length > 0;
    const hasFolder = trimmedFolder.length > 0 && trimmedFolder !== 'All';

    if (hasQuery && hasFolder) {
      const pattern = `%${escapeLikePattern(trimmedQuery)}%`;
      const rows = this.db
        .prepare(
          `SELECT id, title, url, favicon, folder, created_at, updated_at
           FROM bookmarks
           WHERE folder = ?
             AND (title LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\')
           ORDER BY created_at DESC, id DESC`,
        )
        .all(trimmedFolder, pattern, pattern) as unknown as BookmarkRow[];
      return rows.map(mapRow);
    }

    if (hasQuery) {
      const pattern = `%${escapeLikePattern(trimmedQuery)}%`;
      const rows = this.db
        .prepare(
          `SELECT id, title, url, favicon, folder, created_at, updated_at
           FROM bookmarks
           WHERE title LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\'
           ORDER BY created_at DESC, id DESC`,
        )
        .all(pattern, pattern) as unknown as BookmarkRow[];
      return rows.map(mapRow);
    }

    if (hasFolder) {
      const rows = this.db
        .prepare(
          `SELECT id, title, url, favicon, folder, created_at, updated_at
           FROM bookmarks
           WHERE folder = ?
           ORDER BY created_at DESC, id DESC`,
        )
        .all(trimmedFolder) as unknown as BookmarkRow[];
      return rows.map(mapRow);
    }

    const rows = this.db
      .prepare(
        `SELECT id, title, url, favicon, folder, created_at, updated_at
         FROM bookmarks
         ORDER BY created_at DESC, id DESC`,
      )
      .all() as unknown as BookmarkRow[];
    return rows.map(mapRow);
  }

  listFolders(): string[] {
    const rows = this.db
      .prepare(
        'SELECT DISTINCT folder FROM bookmarks ORDER BY folder COLLATE NOCASE ASC',
      )
      .all() as unknown as Array<{ folder: string }>;
    const folderSet = new Set<string>([DEFAULT_FOLDER]);
    for (const row of rows) {
      const name = String(row.folder).trim();
      if (name) {
        folderSet.add(name);
      }
    }
    return [...folderSet];
  }

  findByUrl(url: string): BookmarkItem | null {
    const trimmed = url.trim();
    if (!trimmed || !isAllowedNavigationUrl(trimmed)) {
      return null;
    }
    const canonical = new URL(trimmed).href;
    const row = this.db
      .prepare(
        `SELECT id, title, url, favicon, folder, created_at, updated_at
         FROM bookmarks
         WHERE url = ?`,
      )
      .get(canonical) as unknown as BookmarkRow | undefined;
    return row ? mapRow(row) : null;
  }

  add(input: BookmarkCreateInput): ServiceResult<BookmarkItem> {
    const urlResult = normalizeBookmarkUrl(input.url);
    if (!urlResult.ok) {
      return urlResult;
    }
    const canonicalUrl = urlResult.data;
    const existing = this.findByUrl(canonicalUrl);
    if (existing) {
      return { ok: false, error: 'This URL is already bookmarked.' };
    }

    const title = input.title.trim() || getDisplayHost(canonicalUrl);
    const folder = normalizeFolder(input.folder);
    const favicon =
      input.favicon && isAllowedFaviconUrl(input.favicon)
        ? input.favicon
        : null;
    const now = Date.now();

    try {
      const info = this.db
        .prepare(
          `INSERT INTO bookmarks (title, url, favicon, folder, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(title, canonicalUrl, favicon, folder, now, now);

      const created = this.getById(Number(info.lastInsertRowid));
      if (!created) {
        return { ok: false, error: 'Failed to read created bookmark.' };
      }
      return { ok: true, data: created };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return { ok: false, error: 'This URL is already bookmarked.' };
      }
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : 'Failed to save bookmark.',
      };
    }
  }

  update(id: number, input: BookmarkUpdateInput): ServiceResult<BookmarkItem> {
    const current = this.getById(id);
    if (!current) {
      return { ok: false, error: 'Bookmark not found.' };
    }

    let nextUrl = current.url;
    if (input.url !== undefined) {
      const urlResult = normalizeBookmarkUrl(input.url);
      if (!urlResult.ok) {
        return urlResult;
      }
      nextUrl = urlResult.data;
    }

    const nextTitle =
      input.title !== undefined
        ? input.title.trim() || getDisplayHost(nextUrl)
        : current.title;
    const nextFolder =
      input.folder !== undefined
        ? normalizeFolder(input.folder)
        : current.folder;
    const now = Date.now();

    try {
      this.db
        .prepare(
          `UPDATE bookmarks
           SET title = ?, url = ?, folder = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(nextTitle, nextUrl, nextFolder, now, id);

      const updated = this.getById(id);
      if (!updated) {
        return { ok: false, error: 'Failed to read updated bookmark.' };
      }
      return { ok: true, data: updated };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return { ok: false, error: 'Another bookmark already uses this URL.' };
      }
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : 'Failed to update bookmark.',
      };
    }
  }

  remove(id: number): void {
    this.db.prepare('DELETE FROM bookmarks WHERE id = ?').run(id);
  }

  private getById(id: number): BookmarkItem | null {
    const row = this.db
      .prepare(
        `SELECT id, title, url, favicon, folder, created_at, updated_at
         FROM bookmarks
         WHERE id = ?`,
      )
      .get(id) as unknown as BookmarkRow | undefined;
    return row ? mapRow(row) : null;
  }
}
