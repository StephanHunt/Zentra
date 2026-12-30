export type ThemeMode = 'dark' | 'light';

export type UiDensity = 'compact' | 'comfortable' | 'spacious';

export type SearchEngineId = 'duckduckgo' | 'google' | 'brave' | 'startpage';

export type AccentPresetId =
  | 'orbital-blue'
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet';

export type QuickLinkSlotId = 'orbital-lab' | 'deep-archive' | 'astro-research';

export interface QuickLinkConfig {
  id: QuickLinkSlotId;
  title: string;
  url: string;
}

export interface AppSettings {
  theme: ThemeMode;
  accent: AccentPresetId;
  density: UiDensity;
  searchEngine: SearchEngineId;
  downloadDir: string;
  askBeforeDownload: boolean;
  quickLinks: QuickLinkConfig[];
}

export interface AppSettingsUpdate {
  theme?: ThemeMode;
  accent?: AccentPresetId;
  density?: UiDensity;
  searchEngine?: SearchEngineId;
  downloadDir?: string;
  askBeforeDownload?: boolean;
  quickLinks?: QuickLinkConfig[];
}

export type ShortcutTarget = 'desktop' | 'start-menu';

export interface ShortcutStatus {
  supported: boolean;
  platform: string;
  isPackaged: boolean;
  desktopExists: boolean;
  startMenuExists: boolean;
  desktopPath: string;
  startMenuPath: string;
}

export type DrawerSection =
  | 'bookmarks'
  | 'history'
  | 'downloads'
  | 'private'
  | 'shield'
  | 'settings';

export type QuickAccessId =
  | 'orbital-lab'
  | 'deep-archive'
  | 'astro-research'
  | 'tor-travel';

export interface QuickAccessCard {
  id: QuickAccessId;
  title: string;
  subtitle: string;
  plannedMilestone: string;
  isPrivateLauncher?: boolean;
}

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chromium: string;
  node: string;
  platform: string;
  arch: string;
  hasNodeSqlite: boolean;
}

export interface WindowContextInfo {
  isPrivate: boolean;
  windowId: string;
}

export interface ViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type InternalPageKind = 'home' | 'orbital-lab' | 'deep-archive';

export type ZoomAction = 'in' | 'out' | 'reset';

export interface FindInPageOptions {
  forward?: boolean;
  findNext?: boolean;
}

export interface FindInPageResult {
  tabId: string;
  activeMatchOrdinal: number;
  matches: number;
  finalUpdate: boolean;
}

export interface TabState {
  id: string;
  title: string;
  url: string;
  favicon: string | null;
  isHome: boolean;
  internalPage: InternalPageKind | null;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  blockedCount: number;
  zoomFactor: number;
  errorMessage: string | null;
}

export interface TabsSnapshot {
  tabs: TabState[];
  activeTabId: string;
}

export interface NavigateResult {
  ok: boolean;
  error?: string;
}

export type ServiceResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface BookmarkItem {
  id: number;
  title: string;
  url: string;
  favicon: string | null;
  folder: string;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkCreateInput {
  title: string;
  url: string;
  favicon?: string | null;
  folder?: string;
}

export interface BookmarkUpdateInput {
  title?: string;
  url?: string;
  folder?: string;
}

export interface HistoryEntry {
  id: number;
  url: string;
  title: string;
  favicon: string | null;
  visitedAt: number;
}

export type HistoryClearRange = 'hour' | 'day' | 'week' | 'month' | 'all';

export interface FilterListStatus {
  id: string;
  name: string;
  source: string;
  license: string;
  ruleCount: number;
  loaded: boolean;
  updatedAt: number | null;
  error: string | null;
}

export interface AdBlockStatus {
  enabled: boolean;
  totalBlocked: number;
  sessionBlocked: number;
  ruleCount: number;
  allowlist: string[];
  lists: FilterListStatus[];
  lastError: string | null;
}

export type DownloadState =
  | 'progressing'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'interrupted';

export interface DownloadRecord {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  mimeType: string | null;
  totalBytes: number;
  receivedBytes: number;
  state: DownloadState;
  canResume: boolean;
  isPrivate: boolean;
  startedAt: number;
  completedAt: number | null;
}

export type AIProviderId = 'openai-compatible' | 'gemini';

export type AIKeyStorageMode = 'os-safe-storage' | 'session-memory' | 'none';

export interface AIConfigPublic {
  provider: AIProviderId;
  model: string;
  baseUrl: string;
  hasApiKey: boolean;
  keyStorageMode: AIKeyStorageMode;
  safeStorageAvailable: boolean;
}

export interface AIConfigUpdateInput {
  provider?: AIProviderId;
  model?: string;
  baseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
}

export interface ExtractedPageContext {
  title: string;
  url: string;
  selectedText: string;
  pageText: string;
  truncated: boolean;
}

export interface AIChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIAttachedContext {
  mode: 'page' | 'selection';
  title: string;
  url: string;
  text: string;
}

export interface AIAskRequest {
  prompt: string;
  attachedContext?: AIAttachedContext | null;
  history?: AIChatMessage[];
}

export interface AIAskResponse {
  reply: string;
  provider: AIProviderId;
  model: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface AIPrefillSelectionPayload {
  title: string;
  url: string;
  selectedText: string;
}

export type BuiltInToolId =
  | 'force-dark'
  | 'reader-view'
  | 'reduce-motion'
  | 'custom-css';

export interface BuiltInToolState {
  id: BuiltInToolId;
  name: string;
  description: string;
  enabled: boolean;
}

export interface LocalExtensionRecord {
  id: string;
  extensionId: string | null;
  name: string;
  version: string;
  description: string;
  path: string;
  enabled: boolean;
  loaded: boolean;
  error: string | null;
}

export interface ExtensionsSnapshot {
  builtInTools: BuiltInToolState[];
  customCss: string;
  localExtensions: LocalExtensionRecord[];
}

export interface ZentraAPI {
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    getContext: () => Promise<WindowContextInfo>;
    openPrivate: (initialUrl?: string) => Promise<void>;
    onMaximizedChange: (callback: (isMaximized: boolean) => void) => () => void;
  };
  app: {
    getInfo: () => Promise<AppInfo>;
  };
  tabs: {
    getState: () => Promise<TabsSnapshot>;
    create: (initialInput?: string) => Promise<NavigateResult>;
    close: (tabId: string) => Promise<void>;
    activate: (tabId: string) => Promise<void>;
    navigate: (tabId: string, input: string) => Promise<NavigateResult>;
    goBack: (tabId: string) => Promise<void>;
    goForward: (tabId: string) => Promise<void>;
    reload: (tabId: string) => Promise<void>;
    stop: (tabId: string) => Promise<void>;
    goHome: (tabId: string) => Promise<void>;
    setZoom: (tabId: string, action: ZoomAction) => Promise<void>;
    findInPage: (
      tabId: string,
      query: string,
      options?: FindInPageOptions,
    ) => Promise<void>;
    stopFindInPage: (tabId: string) => Promise<void>;
    onFindResult: (callback: (result: FindInPageResult) => void) => () => void;
    setViewportBounds: (bounds: ViewportBounds) => Promise<void>;
    onStateChange: (callback: (snapshot: TabsSnapshot) => void) => () => void;
  };
  bookmarks: {
    list: (query?: string, folder?: string) => Promise<BookmarkItem[]>;
    folders: () => Promise<string[]>;
    findByUrl: (url: string) => Promise<BookmarkItem | null>;
    add: (input: BookmarkCreateInput) => Promise<ServiceResult<BookmarkItem>>;
    update: (
      id: number,
      input: BookmarkUpdateInput,
    ) => Promise<ServiceResult<BookmarkItem>>;
    remove: (id: number) => Promise<void>;
  };
  history: {
    list: (query?: string, limit?: number) => Promise<HistoryEntry[]>;
    remove: (id: number) => Promise<void>;
    clear: (range: HistoryClearRange) => Promise<number>;
  };
  adblock: {
    getStatus: () => Promise<AdBlockStatus>;
    setEnabled: (enabled: boolean) => Promise<AdBlockStatus>;
    addAllowlist: (host: string) => Promise<ServiceResult<AdBlockStatus>>;
    removeAllowlist: (host: string) => Promise<AdBlockStatus>;
    updateFilterList: () => Promise<ServiceResult<AdBlockStatus>>;
    onStatusChange: (callback: (status: AdBlockStatus) => void) => () => void;
  };
  settings: {
    get: () => Promise<AppSettings>;
    update: (patch: AppSettingsUpdate) => Promise<ServiceResult<AppSettings>>;
    chooseDownloadDir: () => Promise<ServiceResult<AppSettings | null>>;
    backupDatabase: () => Promise<ServiceResult<{ path: string } | null>>;
    getShortcutStatus: () => Promise<ShortcutStatus>;
    createShortcut: (
      target: ShortcutTarget,
    ) => Promise<ServiceResult<ShortcutStatus>>;
    removeShortcut: (
      target: ShortcutTarget,
    ) => Promise<ServiceResult<ShortcutStatus>>;
    onChange: (callback: (settings: AppSettings) => void) => () => void;
  };
  downloads: {
    list: () => Promise<DownloadRecord[]>;
    pause: (id: string) => Promise<void>;
    resume: (id: string) => Promise<void>;
    cancel: (id: string) => Promise<void>;
    showInFolder: (id: string) => Promise<ServiceResult<void>>;
    remove: (id: string) => Promise<void>;
    clearCompleted: () => Promise<void>;
    onChange: (callback: (records: DownloadRecord[]) => void) => () => void;
  };
  ai: {
    getConfig: () => Promise<AIConfigPublic>;
    updateConfig: (
      input: AIConfigUpdateInput,
    ) => Promise<ServiceResult<AIConfigPublic>>;
    extractPageContext: () => Promise<ServiceResult<ExtractedPageContext>>;
    ask: (request: AIAskRequest) => Promise<ServiceResult<AIAskResponse>>;
    cancel: () => Promise<void>;
    onPrefillSelection: (
      callback: (payload: AIPrefillSelectionPayload) => void,
    ) => () => void;
  };
  extensions: {
    getState: () => Promise<ExtensionsSnapshot>;
    setBuiltInTool: (
      id: BuiltInToolId,
      enabled: boolean,
    ) => Promise<ExtensionsSnapshot>;
    setCustomCss: (css: string) => Promise<ExtensionsSnapshot>;
    loadLocalExtension: () => Promise<ServiceResult<ExtensionsSnapshot | null>>;
    toggleLocalExtension: (
      id: string,
      enabled: boolean,
    ) => Promise<ServiceResult<ExtensionsSnapshot>>;
    removeLocalExtension: (id: string) => Promise<ExtensionsSnapshot>;
    onChange: (callback: (snapshot: ExtensionsSnapshot) => void) => () => void;
  };
}
