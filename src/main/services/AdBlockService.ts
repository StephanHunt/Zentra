import type { DatabaseSync } from 'node:sqlite';
import { type Session, webContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdBlockStatus,
  FilterListStatus,
  ServiceResult,
} from '../../shared/types.ts';
import { assertHostname } from '../ipc/validators.ts';
import { FilterEngine } from './FilterEngine.ts';

const STATE_ENABLED_KEY = 'adblock.enabled';
const STATE_TOTAL_BLOCKED_KEY = 'adblock.totalBlocked';
const STATE_PGL_UPDATED_AT_KEY = 'adblock.pglUpdatedAt';

const DEFAULT_FILTER_FILENAME = 'default-filters.txt';
const PGL_FILTER_FILENAME = 'pgl-yoyo.txt';
const PGL_FILTER_URL =
  'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=1&mimetype=plaintext';

const BROADCAST_THROTTLE_MS = 400;
const STATS_PERSIST_INTERVAL = 25;

export interface AdBlockServiceOptions {
  db: DatabaseSync;
  bundledFiltersDir: string;
  userFiltersDir: string;
}

export class AdBlockService {
  private readonly db: DatabaseSync;
  private readonly bundledFiltersDir: string;
  private readonly userFiltersDir: string;
  private readonly engine = new FilterEngine();
  private readonly allowlist = new Set<string>();
  private readonly listeners = new Set<(status: AdBlockStatus) => void>();

  private enabled = true;
  private totalBlocked = 0;
  private sessionBlocked = 0;
  private unsavedBlockIncrements = 0;
  private lists: FilterListStatus[] = [];
  private lastError: string | null = null;
  private broadcastTimer: NodeJS.Timeout | null = null;

  constructor(options: AdBlockServiceOptions) {
    this.db = options.db;
    this.bundledFiltersDir = options.bundledFiltersDir;
    this.userFiltersDir = options.userFiltersDir;

    this.loadPersistedState();
    this.reloadFilterLists();
  }

  getStatus(): AdBlockStatus {
    return {
      enabled: this.enabled,
      totalBlocked: this.totalBlocked,
      sessionBlocked: this.sessionBlocked,
      ruleCount: this.engine.ruleCount,
      allowlist: [...this.allowlist].sort(),
      lists: this.lists.map((list) => ({ ...list })),
      lastError: this.lastError,
    };
  }

  subscribe(listener: (status: AdBlockStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setEnabled(enabled: boolean): AdBlockStatus {
    this.enabled = enabled;
    this.writeStateValue(STATE_ENABLED_KEY, enabled ? '1' : '0');
    const status = this.getStatus();
    this.emitImmediate();
    return status;
  }

  addAllowlist(rawHost: string): ServiceResult<AdBlockStatus> {
    let host: string;
    try {
      host = assertHostname(rawHost);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid hostname.',
      };
    }

    this.db
      .prepare(
        'INSERT OR IGNORE INTO adblock_allowlist (host, created_at) VALUES (?, ?)',
      )
      .run(host, Date.now());
    this.allowlist.add(host);
    this.emitImmediate();
    return { ok: true, data: this.getStatus() };
  }

  removeAllowlist(rawHost: string): AdBlockStatus {
    let host: string;
    try {
      host = assertHostname(rawHost);
    } catch {
      return this.getStatus();
    }

    this.db.prepare('DELETE FROM adblock_allowlist WHERE host = ?').run(host);
    this.allowlist.delete(host);
    this.emitImmediate();
    return this.getStatus();
  }

  shouldBlockRequest(params: {
    requestUrl: string;
    pageUrl?: string | null;
    resourceType?: string;
  }): boolean {
    if (!this.enabled) {
      return false;
    }
    return this.engine.shouldBlock({
      ...params,
      allowlist: this.allowlist,
    });
  }

  attachToSession(
    targetSession: Session,
    onBlockedForWebContents?: (webContentsId: number) => void,
  ): void {
    targetSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (details, callback) => {
        if (!this.enabled || details.resourceType === 'mainFrame') {
          callback({ cancel: false });
          return;
        }

        let pageUrl: string | null = details.referrer || null;
        if (typeof details.webContentsId === 'number') {
          const wc = webContents.fromId(details.webContentsId);
          if (wc && !wc.isDestroyed()) {
            const currentUrl = wc.getURL();
            if (currentUrl) {
              pageUrl = currentUrl;
            }
          }
        }

        const blocked = this.engine.shouldBlock({
          requestUrl: details.url,
          pageUrl,
          resourceType: details.resourceType,
          allowlist: this.allowlist,
        });

        if (blocked) {
          this.sessionBlocked += 1;
          this.totalBlocked += 1;
          this.unsavedBlockIncrements += 1;
          if (this.unsavedBlockIncrements >= STATS_PERSIST_INTERVAL) {
            this.flushStats();
          }
          if (typeof details.webContentsId === 'number') {
            onBlockedForWebContents?.(details.webContentsId);
          }
          this.scheduleBroadcast();
          callback({ cancel: true });
          return;
        }

        callback({ cancel: false });
      },
    );
  }

  async updateRemoteFilterList(): Promise<ServiceResult<AdBlockStatus>> {
    try {
      const response = await fetch(PGL_FILTER_URL, {
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) {
        throw new Error(
          `HTTP ${response.status} while downloading filter list.`,
        );
      }
      const text = await response.text();
      const testEngine = new FilterEngine();
      const parsedCount = testEngine.loadFilterText(text);
      if (parsedCount < 100) {
        throw new Error(
          `Downloaded filter list contained too few valid rules (${parsedCount}).`,
        );
      }

      fs.mkdirSync(this.userFiltersDir, { recursive: true });
      const targetPath = path.join(this.userFiltersDir, PGL_FILTER_FILENAME);
      const tmpPath = `${targetPath}.tmp`;
      fs.writeFileSync(tmpPath, text, 'utf8');
      fs.renameSync(tmpPath, targetPath);

      this.writeStateValue(STATE_PGL_UPDATED_AT_KEY, String(Date.now()));
      this.reloadFilterLists();
      this.emitImmediate();
      return { ok: true, data: this.getStatus() };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to update filter list.';
      this.lastError = message;
      this.emitImmediate();
      return { ok: false, error: message };
    }
  }

  reloadFilterLists(): void {
    this.engine.clear();
    const nextLists: FilterListStatus[] = [];
    const errors: string[] = [];

    const bundledPath = path.join(
      this.bundledFiltersDir,
      DEFAULT_FILTER_FILENAME,
    );
    try {
      const content = fs.readFileSync(bundledPath, 'utf8');
      const count = this.engine.loadFilterText(content);
      nextLists.push({
        id: 'default',
        name: 'Zentra Offline Baseline',
        source: 'Bundled default-filters.txt',
        license: 'CC0-1.0',
        ruleCount: count,
        loaded: true,
        updatedAt: null,
        error: null,
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Could not read bundled filter list.';
      errors.push(msg);
      nextLists.push({
        id: 'default',
        name: 'Zentra Offline Baseline',
        source: 'Bundled default-filters.txt',
        license: 'CC0-1.0',
        ruleCount: 0,
        loaded: false,
        updatedAt: null,
        error: msg,
      });
    }

    const pglPath = path.join(this.userFiltersDir, PGL_FILTER_FILENAME);
    const savedUpdatedAtRaw = this.readStateValue(STATE_PGL_UPDATED_AT_KEY);
    const savedUpdatedAt = savedUpdatedAtRaw ? Number(savedUpdatedAtRaw) : null;

    if (fs.existsSync(pglPath)) {
      try {
        const content = fs.readFileSync(pglPath, 'utf8');
        const count = this.engine.loadFilterText(content);
        nextLists.push({
          id: 'pgl-yoyo',
          name: "Peter Lowe's Ad & Tracking List",
          source: 'pgl.yoyo.org',
          license: 'Free to use (attribution)',
          ruleCount: count,
          loaded: true,
          updatedAt:
            savedUpdatedAt && Number.isFinite(savedUpdatedAt)
              ? savedUpdatedAt
              : null,
          error: null,
        });
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'Could not read cached filter list.';
        errors.push(msg);
        nextLists.push({
          id: 'pgl-yoyo',
          name: "Peter Lowe's Ad & Tracking List",
          source: 'pgl.yoyo.org',
          license: 'Free to use (attribution)',
          ruleCount: 0,
          loaded: false,
          updatedAt: null,
          error: msg,
        });
      }
    } else {
      nextLists.push({
        id: 'pgl-yoyo',
        name: "Peter Lowe's Ad & Tracking List",
        source: 'pgl.yoyo.org',
        license: 'Free to use (attribution)',
        ruleCount: 0,
        loaded: false,
        updatedAt: null,
        error: null,
      });
    }

    this.lists = nextLists;
    this.lastError = errors.length > 0 ? errors.join(' | ') : null;
  }

  flushStats(): void {
    if (this.broadcastTimer) {
      clearTimeout(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    this.writeStateValue(STATE_TOTAL_BLOCKED_KEY, String(this.totalBlocked));
    this.unsavedBlockIncrements = 0;
  }

  private loadPersistedState(): void {
    const enabledRaw = this.readStateValue(STATE_ENABLED_KEY);
    this.enabled = enabledRaw === null ? true : enabledRaw !== '0';

    const blockedRaw = this.readStateValue(STATE_TOTAL_BLOCKED_KEY);
    const parsedBlocked = blockedRaw ? Number(blockedRaw) : 0;
    this.totalBlocked =
      Number.isFinite(parsedBlocked) && parsedBlocked >= 0
        ? Math.floor(parsedBlocked)
        : 0;

    const rows = this.db
      .prepare('SELECT host FROM adblock_allowlist')
      .all() as unknown as Array<{ host: string }>;
    this.allowlist.clear();
    for (const row of rows) {
      const host = String(row.host).trim().toLowerCase();
      if (host) {
        this.allowlist.add(host);
      }
    }
  }

  private readStateValue(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM app_state WHERE key = ?')
      .get(key) as { value: string } | undefined;
    return row ? String(row.value) : null;
  }

  private writeStateValue(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO app_state (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, value, Date.now());
  }

  private scheduleBroadcast(): void {
    if (this.broadcastTimer) {
      return;
    }
    this.broadcastTimer = setTimeout(() => {
      this.broadcastTimer = null;
      this.emitImmediate();
    }, BROADCAST_THROTTLE_MS);
  }

  private emitImmediate(): void {
    const snapshot = this.getStatus();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
