import type { DatabaseSync } from 'node:sqlite';
import type { DownloadRecord, DownloadState } from '../../shared/types.ts';

interface DownloadRow {
  id: string;
  filename: string;
  url: string;
  save_path: string;
  mime_type: string | null;
  total_bytes: number;
  received_bytes: number;
  state: DownloadState;
  started_at: number;
  completed_at: number | null;
}

export interface DownloadContext {
  isPrivate: boolean;
  windowId: string;
}

function mapRow(row: DownloadRow): DownloadRecord {
  return {
    id: String(row.id),
    filename: String(row.filename),
    url: String(row.url),
    savePath: String(row.save_path),
    mimeType: row.mime_type === null ? null : String(row.mime_type),
    totalBytes: Number(row.total_bytes),
    receivedBytes: Number(row.received_bytes),
    state: row.state,
    canResume: false,
    isPrivate: false,
    startedAt: Number(row.started_at),
    completedAt: row.completed_at === null ? null : Number(row.completed_at),
  };
}

export class DownloadStore {
  private readonly db: DatabaseSync;
  private readonly privateRecords = new Map<string, DownloadRecord[]>();

  constructor(db: DatabaseSync) {
    this.db = db;
    // Recover stale active downloads from an unclean exit.
    this.db
      .prepare(
        `UPDATE downloads
         SET state = 'interrupted'
         WHERE state IN ('progressing', 'paused')`,
      )
      .run();
  }

  saveRecord(record: DownloadRecord, windowId: string | null): void {
    if (record.isPrivate) {
      if (!windowId) {
        return;
      }
      const list = this.privateRecords.get(windowId) ?? [];
      const idx = list.findIndex((item) => item.id === record.id);
      const copy = { ...record };
      if (idx === -1) {
        list.unshift(copy);
      } else {
        list[idx] = copy;
      }
      this.privateRecords.set(windowId, list);
      return;
    }

    this.db
      .prepare(
        `INSERT INTO downloads (
          id, filename, url, save_path, mime_type,
          total_bytes, received_bytes, state, started_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          filename = excluded.filename,
          save_path = excluded.save_path,
          total_bytes = excluded.total_bytes,
          received_bytes = excluded.received_bytes,
          state = excluded.state,
          completed_at = excluded.completed_at`,
      )
      .run(
        record.id,
        record.filename,
        record.url,
        record.savePath,
        record.mimeType,
        record.totalBytes,
        record.receivedBytes,
        record.state,
        record.startedAt,
        record.completedAt,
      );
  }

  list(ctx: DownloadContext, limit = 200): DownloadRecord[] {
    if (ctx.isPrivate) {
      return (this.privateRecords.get(ctx.windowId) ?? []).map((item) => ({
        ...item,
      }));
    }

    const rows = this.db
      .prepare(
        `SELECT id, filename, url, save_path, mime_type,
                total_bytes, received_bytes, state, started_at, completed_at
         FROM downloads
         ORDER BY started_at DESC
         LIMIT ?`,
      )
      .all(
        Math.max(1, Math.min(500, Math.floor(limit))),
      ) as unknown as DownloadRow[];
    return rows.map(mapRow);
  }

  findById(id: string, ctx: DownloadContext): DownloadRecord | null {
    if (ctx.isPrivate) {
      const found = (this.privateRecords.get(ctx.windowId) ?? []).find(
        (item) => item.id === id,
      );
      return found ? { ...found } : null;
    }

    const row = this.db
      .prepare(
        `SELECT id, filename, url, save_path, mime_type,
                total_bytes, received_bytes, state, started_at, completed_at
         FROM downloads
         WHERE id = ?`,
      )
      .get(id) as unknown as DownloadRow | undefined;
    return row ? mapRow(row) : null;
  }

  remove(id: string, ctx: DownloadContext): void {
    if (ctx.isPrivate) {
      const list = this.privateRecords.get(ctx.windowId);
      if (!list) {
        return;
      }
      this.privateRecords.set(
        ctx.windowId,
        list.filter((item) => item.id !== id),
      );
      return;
    }

    this.db.prepare('DELETE FROM downloads WHERE id = ?').run(id);
  }

  clearCompleted(ctx: DownloadContext): void {
    if (ctx.isPrivate) {
      const list = this.privateRecords.get(ctx.windowId);
      if (!list) {
        return;
      }
      this.privateRecords.set(
        ctx.windowId,
        list.filter(
          (item) => item.state === 'progressing' || item.state === 'paused',
        ),
      );
      return;
    }

    this.db
      .prepare(
        `DELETE FROM downloads
         WHERE state NOT IN ('progressing', 'paused')`,
      )
      .run();
  }

  purgePrivateWindow(windowId: string): void {
    this.privateRecords.delete(windowId);
  }
}
