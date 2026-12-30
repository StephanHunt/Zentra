import type {
  AccentPresetId,
  AIAskRequest,
  AIAttachedContext,
  AIChatMessage,
  AIConfigUpdateInput,
  AIProviderId,
  AppSettingsUpdate,
  BookmarkCreateInput,
  BookmarkUpdateInput,
  BuiltInToolId,
  FindInPageOptions,
  HistoryClearRange,
  QuickLinkConfig,
  QuickLinkSlotId,
  SearchEngineId,
  ShortcutTarget,
  ThemeMode,
  UiDensity,
  ViewportBounds,
  ZoomAction,
} from '../../shared/types';

const VALID_ZOOM_ACTIONS = new Set<ZoomAction>(['in', 'out', 'reset']);
const VALID_BUILTIN_TOOLS = new Set<BuiltInToolId>([
  'force-dark',
  'reader-view',
  'reduce-motion',
  'custom-css',
]);
const MAX_CUSTOM_CSS_LENGTH = 50_000;

const VALID_AI_PROVIDERS = new Set<AIProviderId>([
  'openai-compatible',
  'gemini',
]);
const MAX_AI_TEXT_LENGTH = 16_000;
const MAX_AI_HISTORY_ITEMS = 20;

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
const VALID_QUICK_SLOTS = new Set<QuickLinkSlotId>([
  'orbital-lab',
  'deep-archive',
  'astro-research',
]);

const VALID_HISTORY_RANGES = new Set<HistoryClearRange>([
  'hour',
  'day',
  'week',
  'month',
  'all',
]);

const HOSTNAME_RE =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

export function assertBoolean(value: unknown, fieldName: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`Invalid ${fieldName}: expected boolean.`);
  }
  return value;
}

export function assertHostname(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error('Invalid hostname: expected string.');
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('Hostname must not be empty.');
  }

  let candidate = trimmed;
  if (candidate.includes('://')) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`Unsupported URL scheme "${parsed.protocol}"`);
      }
      candidate = parsed.hostname;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Unsupported')) {
        throw error;
      }
      throw new Error(`Invalid hostname or URL: "${trimmed}"`);
    }
  } else {
    const authority = candidate.split('/')[0].split('?')[0].split('#')[0];
    const colonIndex = authority.indexOf(':');
    if (colonIndex !== -1) {
      const portPart = authority.slice(colonIndex + 1);
      if (!/^\d{1,5}$/.test(portPart)) {
        throw new Error(`Invalid hostname: "${trimmed}"`);
      }
      candidate = authority.slice(0, colonIndex);
    } else {
      candidate = authority;
    }
  }

  const normalized = candidate.toLowerCase().replace(/^\.+|\.+$/g, '');
  if (!normalized || !HOSTNAME_RE.test(normalized)) {
    throw new Error(`Invalid hostname: "${trimmed}"`);
  }
  return normalized;
}

export function assertNonEmptyString(
  value: unknown,
  fieldName: string,
): string {
  if (typeof value !== 'string') {
    throw new Error(`Invalid ${fieldName}: expected string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`Invalid ${fieldName}: must not be empty.`);
  }
  return trimmed;
}

export function assertOptionalString(
  value: unknown,
  fieldName: string,
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`Invalid ${fieldName}: expected string or undefined.`);
  }
  return value;
}

export function assertPositiveInteger(
  value: unknown,
  fieldName: string,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid ${fieldName}: expected positive integer.`);
  }
  return value;
}

export function assertOptionalLimit(
  value: unknown,
  defaultValue = 200,
  maxValue = 1000,
): number {
  if (value === undefined || value === null) {
    return defaultValue;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new Error('Invalid limit: expected positive integer.');
  }
  return Math.min(value, maxValue);
}

export function assertHistoryClearRange(value: unknown): HistoryClearRange {
  if (
    typeof value !== 'string' ||
    !VALID_HISTORY_RANGES.has(value as HistoryClearRange)
  ) {
    throw new Error(
      'Invalid history clear range: expected hour, day, week, month, or all.',
    );
  }
  return value as HistoryClearRange;
}

export function assertValidBounds(value: unknown): ViewportBounds {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid bounds: expected object.');
  }
  const record = value as Record<string, unknown>;
  const fields: Array<keyof ViewportBounds> = ['x', 'y', 'width', 'height'];
  const result = {} as ViewportBounds;
  for (const field of fields) {
    const raw = record[field];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      throw new Error(`Invalid bounds.${field}: expected finite number.`);
    }
    result[field] = Math.max(0, Math.round(raw));
  }
  return result;
}

export function assertBookmarkCreateInput(value: unknown): BookmarkCreateInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid bookmark input: expected object.');
  }
  const record = value as Record<string, unknown>;
  if (typeof record.title !== 'string') {
    throw new Error('Invalid bookmark title: expected string.');
  }
  const url = assertNonEmptyString(record.url, 'bookmark url');
  const folder = assertOptionalString(record.folder, 'bookmark folder');
  let favicon: string | null | undefined;
  if (record.favicon === null || record.favicon === undefined) {
    favicon = record.favicon;
  } else if (typeof record.favicon === 'string') {
    favicon = record.favicon;
  } else {
    throw new Error('Invalid bookmark favicon: expected string or null.');
  }

  return {
    title: record.title,
    url,
    favicon,
    folder,
  };
}

export function assertBookmarkUpdateInput(value: unknown): BookmarkUpdateInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid bookmark update input: expected object.');
  }
  const record = value as Record<string, unknown>;
  const title = assertOptionalString(record.title, 'bookmark title');
  const url = assertOptionalString(record.url, 'bookmark url');
  const folder = assertOptionalString(record.folder, 'bookmark folder');

  return {
    ...(title !== undefined ? { title } : {}),
    ...(url !== undefined ? { url } : {}),
    ...(folder !== undefined ? { folder } : {}),
  };
}

export function assertSettingsUpdate(value: unknown): AppSettingsUpdate {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid settings patch: expected object.');
  }
  const record = value as Record<string, unknown>;
  const patch: AppSettingsUpdate = {};

  if (record.theme !== undefined) {
    if (
      typeof record.theme !== 'string' ||
      !VALID_THEMES.has(record.theme as ThemeMode)
    ) {
      throw new Error('Invalid theme value.');
    }
    patch.theme = record.theme as ThemeMode;
  }

  if (record.accent !== undefined) {
    if (
      typeof record.accent !== 'string' ||
      !VALID_ACCENTS.has(record.accent as AccentPresetId)
    ) {
      throw new Error('Invalid accent value.');
    }
    patch.accent = record.accent as AccentPresetId;
  }

  if (record.density !== undefined) {
    if (
      typeof record.density !== 'string' ||
      !VALID_DENSITIES.has(record.density as UiDensity)
    ) {
      throw new Error('Invalid density value.');
    }
    patch.density = record.density as UiDensity;
  }

  if (record.searchEngine !== undefined) {
    if (
      typeof record.searchEngine !== 'string' ||
      !VALID_SEARCH_ENGINES.has(record.searchEngine as SearchEngineId)
    ) {
      throw new Error('Invalid searchEngine value.');
    }
    patch.searchEngine = record.searchEngine as SearchEngineId;
  }

  if (record.downloadDir !== undefined) {
    patch.downloadDir = assertNonEmptyString(record.downloadDir, 'downloadDir');
  }

  if (record.askBeforeDownload !== undefined) {
    patch.askBeforeDownload = assertBoolean(
      record.askBeforeDownload,
      'askBeforeDownload',
    );
  }

  if (record.quickLinks !== undefined) {
    if (!Array.isArray(record.quickLinks)) {
      throw new Error('Invalid quickLinks: expected array.');
    }
    const sanitized: QuickLinkConfig[] = [];
    for (const item of record.quickLinks) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        throw new Error('Invalid quickLink item.');
      }
      const entry = item as Record<string, unknown>;
      if (
        typeof entry.id !== 'string' ||
        !VALID_QUICK_SLOTS.has(entry.id as QuickLinkSlotId)
      ) {
        throw new Error('Invalid quickLink slot id.');
      }
      if (typeof entry.title !== 'string' || typeof entry.url !== 'string') {
        throw new Error('Invalid quickLink title or url.');
      }
      sanitized.push({
        id: entry.id as QuickLinkSlotId,
        title: entry.title,
        url: entry.url,
      });
    }
    patch.quickLinks = sanitized;
  }

  return patch;
}

export function assertAIConfigUpdate(value: unknown): AIConfigUpdateInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid AI config update: expected object.');
  }
  const record = value as Record<string, unknown>;
  const result: AIConfigUpdateInput = {};

  if (record.provider !== undefined) {
    if (
      typeof record.provider !== 'string' ||
      !VALID_AI_PROVIDERS.has(record.provider as AIProviderId)
    ) {
      throw new Error('Invalid AI provider.');
    }
    result.provider = record.provider as AIProviderId;
  }

  if (record.model !== undefined) {
    result.model = assertOptionalString(record.model, 'model');
  }

  if (record.baseUrl !== undefined) {
    result.baseUrl = assertOptionalString(record.baseUrl, 'baseUrl');
  }

  if (record.apiKey !== undefined) {
    if (typeof record.apiKey !== 'string') {
      throw new Error('Invalid apiKey: expected string.');
    }
    result.apiKey = record.apiKey;
  }

  if (record.clearApiKey !== undefined) {
    result.clearApiKey = assertBoolean(record.clearApiKey, 'clearApiKey');
  }

  return result;
}

export function assertAIAskRequest(value: unknown): AIAskRequest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid AI request: expected object.');
  }
  const record = value as Record<string, unknown>;
  const prompt = assertNonEmptyString(record.prompt, 'prompt');
  if (prompt.length > MAX_AI_TEXT_LENGTH) {
    throw new Error(
      `Prompt exceeds maximum length (${MAX_AI_TEXT_LENGTH} characters).`,
    );
  }

  let attachedContext: AIAttachedContext | null = null;
  if (record.attachedContext !== undefined && record.attachedContext !== null) {
    if (
      typeof record.attachedContext !== 'object' ||
      Array.isArray(record.attachedContext)
    ) {
      throw new Error('Invalid attachedContext: expected object or null.');
    }
    const ctx = record.attachedContext as Record<string, unknown>;
    if (ctx.mode !== 'page' && ctx.mode !== 'selection') {
      throw new Error('Invalid attachedContext.mode.');
    }
    if (
      typeof ctx.title !== 'string' ||
      typeof ctx.url !== 'string' ||
      typeof ctx.text !== 'string'
    ) {
      throw new Error('Invalid attachedContext fields.');
    }
    attachedContext = {
      mode: ctx.mode,
      title: ctx.title.slice(0, 300),
      url: ctx.url.slice(0, 2000),
      text: ctx.text.slice(0, MAX_AI_TEXT_LENGTH),
    };
  }

  const history: AIChatMessage[] = [];
  if (record.history !== undefined) {
    if (!Array.isArray(record.history)) {
      throw new Error('Invalid history: expected array.');
    }
    for (const item of record.history.slice(-MAX_AI_HISTORY_ITEMS)) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        throw new Error('Invalid history item.');
      }
      const msg = item as Record<string, unknown>;
      if (msg.role !== 'user' && msg.role !== 'assistant') {
        throw new Error('Invalid history message role.');
      }
      if (typeof msg.content !== 'string') {
        throw new Error('Invalid history message content.');
      }
      history.push({
        role: msg.role,
        content: msg.content.slice(0, MAX_AI_TEXT_LENGTH),
      });
    }
  }

  return { prompt, attachedContext, history };
}

export function assertZoomAction(value: unknown): ZoomAction {
  if (
    typeof value !== 'string' ||
    !VALID_ZOOM_ACTIONS.has(value as ZoomAction)
  ) {
    throw new Error('Invalid zoom action: expected in, out, or reset.');
  }
  return value as ZoomAction;
}

export function assertBuiltInToolId(value: unknown): BuiltInToolId {
  if (
    typeof value !== 'string' ||
    !VALID_BUILTIN_TOOLS.has(value as BuiltInToolId)
  ) {
    throw new Error('Invalid built-in tool id.');
  }
  return value as BuiltInToolId;
}

export function assertCustomCss(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error('Invalid custom CSS: expected string.');
  }
  if (value.length > MAX_CUSTOM_CSS_LENGTH) {
    throw new Error(
      `Custom CSS exceeds maximum length (${MAX_CUSTOM_CSS_LENGTH} chars).`,
    );
  }
  return value;
}

export function assertFindOptions(value: unknown): FindInPageOptions {
  if (value === undefined || value === null) {
    return {};
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid find options: expected object.');
  }
  const record = value as Record<string, unknown>;
  return {
    ...(record.forward !== undefined
      ? { forward: assertBoolean(record.forward, 'forward') }
      : {}),
    ...(record.findNext !== undefined
      ? { findNext: assertBoolean(record.findNext, 'findNext') }
      : {}),
  };
}

export function assertShortcutTarget(value: unknown): ShortcutTarget {
  if (value !== 'desktop' && value !== 'start-menu') {
    throw new Error('Invalid shortcut target: expected desktop or start-menu.');
  }
  return value;
}
