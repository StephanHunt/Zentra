import type { DatabaseSync } from 'node:sqlite';
import {
  type BrowserWindow,
  type DownloadItem,
  type Session,
  dialog,
  shell,
} from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  DownloadRecord,
  ServiceResult,
} from '../../shared/types.ts';
import { type DownloadContext, DownloadStore } from './DownloadStore.ts';
import { resolveUniqueFilePath, sanitizeFilename } from './downloadUtils.ts';

interface ActiveDownloadEntry {
  item: DownloadItem;
  record: DownloadRecord;
  windowId: string | null;
}

const PROGRESS_BROADCAST_THROTTLE_MS = 200;

export { type DownloadContext, DownloadStore } from './DownloadStore.ts';

export class DownloadService {
  readonly store: DownloadStore;
  private readonly getSettings: () => AppSettings;
  private readonly activeItems = new Map<string, ActiveDownloadEntry>();
  private readonly listeners = new Set<
    (targetWindowId: string | null) => void
  >();
  private readonly broadcastTimers = new Map<string, NodeJS.Timeout>();

  constructor(options: { db: DatabaseSync; getSettings: () => AppSettings }) {
    this.store = new DownloadStore(options.db);
    this.getSettings = options.getSettings;
  }

  subscribe(listener: (targetWindowId: string | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  attachToSession(
    targetSession: Session,
    options: {
      isPrivate: boolean;
      windowId: string | null;
      parentWindow?: BrowserWindow;
    },
  ): void {
    targetSession.on('will-download', (_event, item) => {
      const settings = this.getSettings();
      const safeName = sanitizeFilename(item.getFilename());
      const downloadDir = settings.downloadDir;

      try {
        fs.mkdirSync(downloadDir, { recursive: true });
      } catch {
        // Dialog or OS fallback may still work if mkdir fails
      }

      const defaultPath = resolveUniqueFilePath(downloadDir, safeName);
      let savePath = defaultPath;

      if (settings.askBeforeDownload) {
        const chosen =
          options.parentWindow && !options.parentWindow.isDestroyed()
            ? dialog.showSaveDialogSync(options.parentWindow, {
                title: 'Save download as',
                defaultPath,
              })
            : dialog.showSaveDialogSync({
                title: 'Save download as',
                defaultPath,
              });
        if (!chosen) {
          item.cancel();
          return;
        }
        savePath = chosen;
      }

      item.setSavePath(savePath);

      const id = randomUUID();
      const record: DownloadRecord = {
        id,
        filename: path.basename(savePath),
        url: item.getURL(),
        savePath,
        mimeType: item.getMimeType() || null,
        totalBytes: item.getTotalBytes(),
        receivedBytes: item.getReceivedBytes(),
        state: 'progressing',
        canResume: item.canResume(),
        isPrivate: options.isPrivate,
        startedAt: Date.now(),
        completedAt: null,
      };

      this.activeItems.set(id, {
        item,
        record,
        windowId: options.isPrivate ? options.windowId : null,
      });
      this.store.saveRecord(
        record,
        options.isPrivate ? options.windowId : null,
      );
      this.emitImmediate(options.isPrivate ? options.windowId : null);

      item.on('updated', (_updateEvent, state) => {
        record.receivedBytes = item.getReceivedBytes();
        record.totalBytes = item.getTotalBytes();
        record.canResume = item.canResume();
        if (state === 'interrupted') {
          record.state = 'interrupted';
        } else if (item.isPaused()) {
          record.state = 'paused';
        } else {
          record.state = 'progressing';
        }
        this.store.saveRecord(
          record,
          options.isPrivate ? options.windowId : null,
        );
        this.scheduleBroadcast(options.isPrivate ? options.windowId : null);
      });

      item.once('done', (_doneEvent, state) => {
        record.receivedBytes = item.getReceivedBytes();
        record.totalBytes = item.getTotalBytes();
        record.canResume = false;
        record.completedAt = Date.now();
        if (state === 'completed') {
          record.state = 'completed';
        } else if (state === 'cancelled') {
          record.state = 'cancelled';
        } else {
          record.state = 'interrupted';
        }

        this.activeItems.delete(id);
        this.store.saveRecord(
          record,
          options.isPrivate ? options.windowId : null,
        );
        this.emitImmediate(options.isPrivate ? options.windowId : null);
        // Security invariant: never auto-open or execute downloaded files.
      });
    });
  }

  list(ctx: DownloadContext): DownloadRecord[] {
    const records = this.store.list(ctx);
    return records.map((record) => {
      const active = this.activeItems.get(record.id);
      if (active) {
        return { ...active.record };
      }
      return record;
    });
  }

  pause(id: string, ctx: DownloadContext): void {
    const active = this.activeItems.get(id);
    if (!active || !this.canAccess(active, ctx)) {
      return;
    }
    if (!active.item.isPaused()) {
      active.item.pause();
    }
  }

  resume(id: string, ctx: DownloadContext): void {
    const active = this.activeItems.get(id);
    if (!active || !this.canAccess(active, ctx)) {
      return;
    }
    if (active.item.canResume()) {
      active.item.resume();
    }
  }

  cancel(id: string, ctx: DownloadContext): void {
    const active = this.activeItems.get(id);
    if (!active || !this.canAccess(active, ctx)) {
      return;
    }
    active.item.cancel();
  }

  showInFolder(id: string, ctx: DownloadContext): ServiceResult<void> {
    const record = this.store.findById(id, ctx);
    if (!record) {
      return { ok: false, error: 'Download record not found.' };
    }
    if (!fs.existsSync(record.savePath)) {
      return {
        ok: false,
        error: 'File no longer exists at its saved location.',
      };
    }
    shell.showItemInFolder(record.savePath);
    return { ok: true, data: undefined };
  }

  remove(id: string, ctx: DownloadContext): void {
    if (this.activeItems.has(id)) {
      return;
    }
    this.store.remove(id, ctx);
    this.emitImmediate(ctx.isPrivate ? ctx.windowId : null);
  }

  clearCompleted(ctx: DownloadContext): void {
    this.store.clearCompleted(ctx);
    this.emitImmediate(ctx.isPrivate ? ctx.windowId : null);
  }

  purgePrivateWindow(windowId: string): void {
    for (const [id, entry] of this.activeItems.entries()) {
      if (entry.windowId === windowId) {
        entry.item.cancel();
        this.activeItems.delete(id);
      }
    }
    const timer = this.broadcastTimers.get(windowId);
    if (timer) {
      clearTimeout(timer);
      this.broadcastTimers.delete(windowId);
    }
    this.store.purgePrivateWindow(windowId);
  }

  private canAccess(
    active: ActiveDownloadEntry,
    ctx: DownloadContext,
  ): boolean {
    if (ctx.isPrivate) {
      return active.windowId === ctx.windowId;
    }
    return active.windowId === null;
  }

  private scheduleBroadcast(targetWindowId: string | null): void {
    const key = targetWindowId ?? '__normal__';
    if (this.broadcastTimers.has(key)) {
      return;
    }
    const timer = setTimeout(() => {
      this.broadcastTimers.delete(key);
      this.emitImmediate(targetWindowId);
    }, PROGRESS_BROADCAST_THROTTLE_MS);
    this.broadcastTimers.set(key, timer);
  }

  private emitImmediate(targetWindowId: string | null): void {
    for (const listener of this.listeners) {
      listener(targetWindowId);
    }
  }
}
