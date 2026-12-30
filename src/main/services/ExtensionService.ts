import type { DatabaseSync } from 'node:sqlite';
import type { Session } from 'electron';
import { randomUUID } from 'node:crypto';
import type {
  BuiltInToolId,
  ExtensionsSnapshot,
  LocalExtensionRecord,
  ServiceResult,
} from '../../shared/types.ts';
import {
  BUILTIN_TOOL_DEFINITIONS,
  composeActiveCss,
  validateManifestDirectory,
} from './extensionUtils.ts';

const EXTENSIONS_STATE_KEY = 'extensions.state';

interface StoredExtensionEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  path: string;
  enabled: boolean;
}

interface StoredExtensionsState {
  builtInEnabled: Record<BuiltInToolId, boolean>;
  customCss: string;
  localExtensions: StoredExtensionEntry[];
}

export class ExtensionService {
  private readonly db: DatabaseSync;
  private readonly listeners = new Set<
    (snapshot: ExtensionsSnapshot) => void
  >();
  private readonly runtimeState = new Map<
    string,
    { extensionId: string | null; loaded: boolean; error: string | null }
  >();
  private normalSession: Session | null = null;
  private state: StoredExtensionsState;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.state = this.loadState();
  }

  subscribe(listener: (snapshot: ExtensionsSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): ExtensionsSnapshot {
    return {
      builtInTools: BUILTIN_TOOL_DEFINITIONS.map((def) => ({
        ...def,
        enabled: Boolean(this.state.builtInEnabled[def.id]),
      })),
      customCss: this.state.customCss,
      localExtensions: this.state.localExtensions.map((item) => {
        const runtime = this.runtimeState.get(item.id);
        return {
          ...item,
          extensionId: runtime?.extensionId ?? null,
          loaded: runtime?.loaded ?? false,
          error: runtime?.error ?? null,
        };
      }),
    };
  }

  getActiveCssBundle(): string {
    return composeActiveCss(this.state.builtInEnabled, this.state.customCss);
  }

  async attachToNormalSession(normalSession: Session): Promise<void> {
    this.normalSession = normalSession;
    for (const entry of this.state.localExtensions) {
      if (!entry.enabled) {
        this.runtimeState.set(entry.id, {
          extensionId: null,
          loaded: false,
          error: null,
        });
        continue;
      }
      await this.loadIntoSession(entry);
    }
    this.emit();
  }

  setBuiltInTool(id: BuiltInToolId, enabled: boolean): ExtensionsSnapshot {
    this.state.builtInEnabled[id] = enabled;
    this.persist();
    this.emit();
    return this.getSnapshot();
  }

  setCustomCss(css: string): ExtensionsSnapshot {
    this.state.customCss = css;
    this.persist();
    this.emit();
    return this.getSnapshot();
  }

  async loadLocalExtensionFromDir(
    dirPath: string,
  ): Promise<ServiceResult<ExtensionsSnapshot>> {
    const validated = validateManifestDirectory(dirPath);
    if (!validated.ok) {
      return validated;
    }

    const normalizedPath = dirPath.trim();
    const duplicate = this.state.localExtensions.find(
      (item) => item.path.toLowerCase() === normalizedPath.toLowerCase(),
    );
    if (duplicate) {
      return {
        ok: false,
        error: 'This extension folder is already added to Orbital Lab.',
      };
    }

    const entry: StoredExtensionEntry = {
      id: randomUUID(),
      name: validated.data.name,
      version: validated.data.version,
      description: validated.data.description,
      path: normalizedPath,
      enabled: true,
    };

    this.state.localExtensions.push(entry);
    if (this.normalSession) {
      const loadOk = await this.loadIntoSession(entry);
      if (!loadOk) {
        const runtime = this.runtimeState.get(entry.id);
        this.persist();
        this.emit();
        return {
          ok: false,
          error: runtime?.error ?? 'Failed to load extension.',
        };
      }
    }

    this.persist();
    this.emit();
    return { ok: true, data: this.getSnapshot() };
  }

  async toggleLocalExtension(
    id: string,
    enabled: boolean,
  ): Promise<ServiceResult<ExtensionsSnapshot>> {
    const entry = this.state.localExtensions.find((item) => item.id === id);
    if (!entry) {
      return { ok: false, error: 'Extension not found.' };
    }
    entry.enabled = enabled;

    if (this.normalSession) {
      if (enabled) {
        await this.loadIntoSession(entry);
      } else {
        this.unloadFromSession(entry);
      }
    }

    this.persist();
    this.emit();
    return { ok: true, data: this.getSnapshot() };
  }

  removeLocalExtension(id: string): ExtensionsSnapshot {
    const entry = this.state.localExtensions.find((item) => item.id === id);
    if (entry && this.normalSession) {
      this.unloadFromSession(entry);
    }
    this.runtimeState.delete(id);
    this.state.localExtensions = this.state.localExtensions.filter(
      (item) => item.id !== id,
    );
    this.persist();
    this.emit();
    return this.getSnapshot();
  }

  private async loadIntoSession(entry: StoredExtensionEntry): Promise<boolean> {
    if (!this.normalSession) {
      return false;
    }
    try {
      const ext = await this.normalSession.extensions.loadExtension(
        entry.path,
        {
          allowFileAccess: false,
        },
      );
      entry.name = ext.name || entry.name;
      entry.version = ext.version || entry.version;
      this.runtimeState.set(entry.id, {
        extensionId: ext.id,
        loaded: true,
        error: null,
      });
      return true;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to load unpacked extension.';
      this.runtimeState.set(entry.id, {
        extensionId: null,
        loaded: false,
        error: message,
      });
      return false;
    }
  }

  private unloadFromSession(entry: StoredExtensionEntry): void {
    const runtime = this.runtimeState.get(entry.id);
    if (this.normalSession && runtime?.extensionId) {
      try {
        this.normalSession.extensions.removeExtension(runtime.extensionId);
      } catch {
        // Ignore if already unloaded
      }
    }
    this.runtimeState.set(entry.id, {
      extensionId: null,
      loaded: false,
      error: null,
    });
  }

  private getDefaults(): StoredExtensionsState {
    return {
      builtInEnabled: {
        'force-dark': false,
        'reader-view': false,
        'reduce-motion': false,
        'custom-css': false,
      },
      customCss: '',
      localExtensions: [],
    };
  }

  private loadState(): StoredExtensionsState {
    const defaults = this.getDefaults();
    const row = this.db
      .prepare('SELECT value FROM app_state WHERE key = ?')
      .get(EXTENSIONS_STATE_KEY) as { value: string } | undefined;
    if (!row) {
      return defaults;
    }

    try {
      const parsed = JSON.parse(
        String(row.value),
      ) as Partial<StoredExtensionsState>;
      if (parsed.builtInEnabled && typeof parsed.builtInEnabled === 'object') {
        for (const def of BUILTIN_TOOL_DEFINITIONS) {
          if (typeof parsed.builtInEnabled[def.id] === 'boolean') {
            defaults.builtInEnabled[def.id] = parsed.builtInEnabled[def.id];
          }
        }
      }
      if (typeof parsed.customCss === 'string') {
        defaults.customCss = parsed.customCss;
      }
      if (Array.isArray(parsed.localExtensions)) {
        defaults.localExtensions = parsed.localExtensions
          .filter(
            (item): item is StoredExtensionEntry =>
              Boolean(item) &&
              typeof item.id === 'string' &&
              typeof item.path === 'string' &&
              typeof item.name === 'string',
          )
          .map((item) => ({
            id: item.id,
            name: item.name,
            version: typeof item.version === 'string' ? item.version : '0.0.0',
            description:
              typeof item.description === 'string' ? item.description : '',
            path: item.path,
            enabled: Boolean(item.enabled),
          }));
      }
    } catch {
      return defaults;
    }
    return defaults;
  }

  private persist(): void {
    this.db
      .prepare(
        `INSERT INTO app_state (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(EXTENSIONS_STATE_KEY, JSON.stringify(this.state), Date.now());
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export type { LocalExtensionRecord };
