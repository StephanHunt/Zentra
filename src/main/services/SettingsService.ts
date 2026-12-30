import type { DatabaseSync } from 'node:sqlite';
import type {
  AccentPresetId,
  AppSettings,
  AppSettingsUpdate,
  QuickLinkConfig,
  QuickLinkSlotId,
  SearchEngineId,
  ServiceResult,
  ThemeMode,
  UiDensity,
} from '../../shared/types.ts';
import {
  isAllowedNavigationUrl,
  normalizeUserInput,
} from '../../shared/urlUtils.ts';

const SETTINGS_STATE_KEY = 'settings.preferences';

const VALID_THEMES = new Set<ThemeMode>(['dark', 'light']);
const VALID_ACCENTS = new Set<AccentPresetId>([
  'orbital-blue',
  'cyan',
  'emerald',
  'amber',
  'rose',
  'violet',
]);
const VALID_DENSITIES = new Set<UiDensity>([
  'compact',
  'comfortable',
  'spacious',
]);
const VALID_SEARCH_ENGINES = new Set<SearchEngineId>([
  'duckduckgo',
  'google',
  'brave',
  'startpage',
]);

const DEFAULT_QUICK_LINKS: QuickLinkConfig[] = [
  { id: 'orbital-lab', title: 'Orbital Lab', url: '' },
  { id: 'deep-archive', title: 'Deep Archive', url: '' },
  { id: 'astro-research', title: 'Astro Research', url: '' },
];

const QUICK_LINK_ORDER: QuickLinkSlotId[] = [
  'orbital-lab',
  'deep-archive',
  'astro-research',
];

function cloneSettings(settings: AppSettings): AppSettings {
  return {
    ...settings,
    quickLinks: settings.quickLinks.map((link) => ({ ...link })),
  };
}

function normalizeQuickLinkUrl(rawUrl: string): ServiceResult<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true, data: '' };
  }
  if (isAllowedNavigationUrl(trimmed)) {
    return { ok: true, data: new URL(trimmed).href };
  }
  const normalized = normalizeUserInput(trimmed);
  if (normalized.kind === 'blocked') {
    return { ok: false, error: normalized.reason };
  }
  if (normalized.kind === 'home') {
    return { ok: true, data: '' };
  }
  if (trimmed.includes(' ') || !trimmed.includes('.')) {
    return {
      ok: false,
      error: `Invalid Speed Dial URL "${trimmed}". Use http:// or https://.`,
    };
  }
  return { ok: true, data: normalized.url };
}

export class SettingsService {
  private readonly db: DatabaseSync;
  private readonly defaultDownloadDir: string;
  private readonly listeners = new Set<(settings: AppSettings) => void>();
  private current: AppSettings;

  constructor(options: { db: DatabaseSync; defaultDownloadDir: string }) {
    this.db = options.db;
    this.defaultDownloadDir = options.defaultDownloadDir;
    this.current = this.load();
  }

  get(): AppSettings {
    return cloneSettings(this.current);
  }

  subscribe(listener: (settings: AppSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  update(patch: AppSettingsUpdate): ServiceResult<AppSettings> {
    const next = cloneSettings(this.current);

    if (patch.theme !== undefined && VALID_THEMES.has(patch.theme)) {
      next.theme = patch.theme;
    }
    if (patch.accent !== undefined && VALID_ACCENTS.has(patch.accent)) {
      next.accent = patch.accent;
    }
    if (patch.density !== undefined && VALID_DENSITIES.has(patch.density)) {
      next.density = patch.density;
    }
    if (
      patch.searchEngine !== undefined &&
      VALID_SEARCH_ENGINES.has(patch.searchEngine)
    ) {
      next.searchEngine = patch.searchEngine;
    }
    if (patch.downloadDir !== undefined) {
      const trimmedDir = patch.downloadDir.trim();
      if (!trimmedDir) {
        return { ok: false, error: 'Download folder path cannot be empty.' };
      }
      next.downloadDir = trimmedDir;
    }
    if (patch.askBeforeDownload !== undefined) {
      next.askBeforeDownload = Boolean(patch.askBeforeDownload);
    }

    if (patch.quickLinks !== undefined) {
      const merged = new Map<QuickLinkSlotId, QuickLinkConfig>(
        next.quickLinks.map((item) => [item.id, { ...item }]),
      );
      for (const item of patch.quickLinks) {
        const defaultLink = DEFAULT_QUICK_LINKS.find((d) => d.id === item.id);
        if (!defaultLink) {
          continue;
        }
        const urlResult = normalizeQuickLinkUrl(item.url);
        if (!urlResult.ok) {
          return urlResult;
        }
        const cleanTitle = item.title.trim().slice(0, 40) || defaultLink.title;
        merged.set(item.id, {
          id: item.id,
          title: cleanTitle,
          url: urlResult.data,
        });
      }
      next.quickLinks = QUICK_LINK_ORDER.map(
        (slotId) =>
          merged.get(slotId) ?? {
            ...(DEFAULT_QUICK_LINKS.find(
              (d) => d.id === slotId,
            ) as QuickLinkConfig),
          },
      );
    }

    this.current = next;
    this.persist();
    this.emit();
    return { ok: true, data: this.get() };
  }

  private getDefaults(): AppSettings {
    return {
      theme: 'dark',
      accent: 'orbital-blue',
      density: 'comfortable',
      searchEngine: 'duckduckgo',
      downloadDir: this.defaultDownloadDir,
      askBeforeDownload: false,
      quickLinks: DEFAULT_QUICK_LINKS.map((link) => ({ ...link })),
    };
  }

  private load(): AppSettings {
    const defaults = this.getDefaults();
    const row = this.db
      .prepare('SELECT value FROM app_state WHERE key = ?')
      .get(SETTINGS_STATE_KEY) as { value: string } | undefined;
    if (!row) {
      return defaults;
    }

    try {
      const parsed = JSON.parse(String(row.value)) as Partial<AppSettings>;
      if (parsed.theme && VALID_THEMES.has(parsed.theme)) {
        defaults.theme = parsed.theme;
      }
      if (parsed.accent && VALID_ACCENTS.has(parsed.accent)) {
        defaults.accent = parsed.accent;
      }
      if (parsed.density && VALID_DENSITIES.has(parsed.density)) {
        defaults.density = parsed.density;
      }
      if (
        parsed.searchEngine &&
        VALID_SEARCH_ENGINES.has(parsed.searchEngine)
      ) {
        defaults.searchEngine = parsed.searchEngine;
      }
      if (typeof parsed.downloadDir === 'string' && parsed.downloadDir.trim()) {
        defaults.downloadDir = parsed.downloadDir.trim();
      }
      if (typeof parsed.askBeforeDownload === 'boolean') {
        defaults.askBeforeDownload = parsed.askBeforeDownload;
      }
      if (Array.isArray(parsed.quickLinks)) {
        const map = new Map<QuickLinkSlotId, QuickLinkConfig>(
          defaults.quickLinks.map((item) => [item.id, { ...item }]),
        );
        for (const item of parsed.quickLinks) {
          if (
            item &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            map.has(item.id as QuickLinkSlotId)
          ) {
            const slotId = item.id as QuickLinkSlotId;
            const fallback = map.get(slotId) as QuickLinkConfig;
            const safeUrl =
              typeof item.url === 'string' &&
              (!item.url.trim() || isAllowedNavigationUrl(item.url.trim()))
                ? item.url.trim()
                : '';
            const safeTitle =
              typeof item.title === 'string' && item.title.trim()
                ? item.title.trim().slice(0, 40)
                : fallback.title;
            map.set(slotId, { id: slotId, title: safeTitle, url: safeUrl });
          }
        }
        defaults.quickLinks = QUICK_LINK_ORDER.map(
          (slotId) => map.get(slotId) as QuickLinkConfig,
        );
      }
    } catch {
      return this.getDefaults();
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
      .run(SETTINGS_STATE_KEY, JSON.stringify(this.current), Date.now());
  }

  private emit(): void {
    const snapshot = this.get();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
