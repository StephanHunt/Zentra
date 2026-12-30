import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC_CHANNELS } from './shared/ipcChannels';
import type {
  AdBlockStatus,
  AIAskRequest,
  AIAskResponse,
  AIConfigPublic,
  AIConfigUpdateInput,
  AIPrefillSelectionPayload,
  AppInfo,
  AppSettings,
  AppSettingsUpdate,
  BookmarkCreateInput,
  BookmarkItem,
  BookmarkUpdateInput,
  BuiltInToolId,
  DownloadRecord,
  ExtensionsSnapshot,
  ExtractedPageContext,
  FindInPageOptions,
  FindInPageResult,
  HistoryClearRange,
  HistoryEntry,
  NavigateResult,
  ServiceResult,
  ShortcutStatus,
  ShortcutTarget,
  TabsSnapshot,
  ViewportBounds,
  WindowContextInfo,
  ZentraAPI,
  ZoomAction,
} from './shared/types';

function isTabsSnapshot(value: unknown): value is TabsSnapshot {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return Array.isArray(record.tabs) && typeof record.activeTabId === 'string';
}

function isAdBlockStatus(value: unknown): value is AdBlockStatus {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.enabled === 'boolean' &&
    typeof record.totalBlocked === 'number' &&
    Array.isArray(record.allowlist)
  );
}

function isAppSettings(value: unknown): value is AppSettings {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.theme === 'string' &&
    typeof record.accent === 'string' &&
    typeof record.density === 'string' &&
    typeof record.searchEngine === 'string'
  );
}

const zentraAPI: ZentraAPI = {
  window: {
    minimize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
    toggleMaximize: () =>
      ipcRenderer.invoke(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
    isMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_IS_MAXIMIZED),
    getContext: () =>
      ipcRenderer.invoke(
        IPC_CHANNELS.WINDOW_GET_CONTEXT,
      ) as Promise<WindowContextInfo>,
    openPrivate: (initialUrl?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.WINDOW_OPEN_PRIVATE, initialUrl),
    onMaximizedChange: (callback: (isMaximized: boolean) => void) => {
      const listener = (_event: IpcRendererEvent, value: unknown) => {
        if (typeof value === 'boolean') {
          callback(value);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(
          IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED,
          listener,
        );
      };
    },
  },
  app: {
    getInfo: () =>
      ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO) as Promise<AppInfo>,
  },
  tabs: {
    getState: () =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_GET_STATE) as Promise<TabsSnapshot>,
    create: (initialInput?: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.TABS_CREATE,
        initialInput,
      ) as Promise<NavigateResult>,
    close: (tabId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_CLOSE, tabId),
    activate: (tabId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_ACTIVATE, tabId),
    navigate: (tabId: string, input: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.TABS_NAVIGATE,
        tabId,
        input,
      ) as Promise<NavigateResult>,
    goBack: (tabId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_GO_BACK, tabId),
    goForward: (tabId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_GO_FORWARD, tabId),
    reload: (tabId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_RELOAD, tabId),
    stop: (tabId: string) => ipcRenderer.invoke(IPC_CHANNELS.TABS_STOP, tabId),
    goHome: (tabId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_GO_HOME, tabId),
    setZoom: (tabId: string, action: ZoomAction) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_SET_ZOOM, tabId, action),
    findInPage: (tabId: string, query: string, options?: FindInPageOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_FIND_IN_PAGE, tabId, query, options),
    stopFindInPage: (tabId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_STOP_FIND_IN_PAGE, tabId),
    onFindResult: (callback: (result: FindInPageResult) => void) => {
      const listener = (_event: IpcRendererEvent, value: unknown) => {
        if (typeof value === 'object' && value !== null) {
          callback(value as FindInPageResult);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.TABS_FIND_RESULT, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.TABS_FIND_RESULT, listener);
      };
    },
    setViewportBounds: (bounds: ViewportBounds) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABS_SET_VIEWPORT_BOUNDS, bounds),
    onStateChange: (callback: (snapshot: TabsSnapshot) => void) => {
      const listener = (_event: IpcRendererEvent, value: unknown) => {
        if (isTabsSnapshot(value)) {
          callback(value);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.TABS_STATE_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.TABS_STATE_CHANGED, listener);
      };
    },
  },
  bookmarks: {
    list: (query?: string, folder?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_LIST, query, folder) as Promise<
        BookmarkItem[]
      >,
    folders: () =>
      ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_FOLDERS) as Promise<string[]>,
    findByUrl: (url: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.BOOKMARKS_FIND_BY_URL,
        url,
      ) as Promise<BookmarkItem | null>,
    add: (input: BookmarkCreateInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_ADD, input) as Promise<
        ServiceResult<BookmarkItem>
      >,
    update: (id: number, input: BookmarkUpdateInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_UPDATE, id, input) as Promise<
        ServiceResult<BookmarkItem>
      >,
    remove: (id: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_REMOVE, id),
  },
  history: {
    list: (query?: string, limit?: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.HISTORY_LIST, query, limit) as Promise<
        HistoryEntry[]
      >,
    remove: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.HISTORY_REMOVE, id),
    clear: (range: HistoryClearRange) =>
      ipcRenderer.invoke(IPC_CHANNELS.HISTORY_CLEAR, range) as Promise<number>,
  },
  adblock: {
    getStatus: () =>
      ipcRenderer.invoke(
        IPC_CHANNELS.ADBLOCK_GET_STATUS,
      ) as Promise<AdBlockStatus>,
    setEnabled: (enabled: boolean) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.ADBLOCK_SET_ENABLED,
        enabled,
      ) as Promise<AdBlockStatus>,
    addAllowlist: (host: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ADBLOCK_ADD_ALLOWLIST, host) as Promise<
        ServiceResult<AdBlockStatus>
      >,
    removeAllowlist: (host: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.ADBLOCK_REMOVE_ALLOWLIST,
        host,
      ) as Promise<AdBlockStatus>,
    updateFilterList: () =>
      ipcRenderer.invoke(IPC_CHANNELS.ADBLOCK_UPDATE_LIST) as Promise<
        ServiceResult<AdBlockStatus>
      >,
    onStatusChange: (callback: (status: AdBlockStatus) => void) => {
      const listener = (_event: IpcRendererEvent, value: unknown) => {
        if (isAdBlockStatus(value)) {
          callback(value);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.ADBLOCK_STATUS_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(
          IPC_CHANNELS.ADBLOCK_STATUS_CHANGED,
          listener,
        );
      };
    },
  },
  settings: {
    get: () =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET) as Promise<AppSettings>,
    update: (patch: AppSettingsUpdate) =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch) as Promise<
        ServiceResult<AppSettings>
      >,
    chooseDownloadDir: () =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_CHOOSE_DOWNLOAD_DIR) as Promise<
        ServiceResult<AppSettings | null>
      >,
    backupDatabase: () =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_BACKUP_DB) as Promise<
        ServiceResult<{ path: string } | null>
      >,
    getShortcutStatus: () =>
      ipcRenderer.invoke(
        IPC_CHANNELS.SETTINGS_SHORTCUT_STATUS,
      ) as Promise<ShortcutStatus>,
    createShortcut: (target: ShortcutTarget) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.SETTINGS_SHORTCUT_CREATE,
        target,
      ) as Promise<ServiceResult<ShortcutStatus>>,
    removeShortcut: (target: ShortcutTarget) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.SETTINGS_SHORTCUT_REMOVE,
        target,
      ) as Promise<ServiceResult<ShortcutStatus>>,
    onChange: (callback: (settings: AppSettings) => void) => {
      const listener = (_event: IpcRendererEvent, value: unknown) => {
        if (isAppSettings(value)) {
          callback(value);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.SETTINGS_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.SETTINGS_CHANGED, listener);
      };
    },
  },
  downloads: {
    list: () =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_LIST) as Promise<
        DownloadRecord[]
      >,
    pause: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_PAUSE, id),
    resume: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_RESUME, id),
    cancel: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_CANCEL, id),
    showInFolder: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_SHOW_IN_FOLDER, id) as Promise<
        ServiceResult<void>
      >,
    remove: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_REMOVE, id),
    clearCompleted: () =>
      ipcRenderer.invoke(IPC_CHANNELS.DOWNLOADS_CLEAR_COMPLETED),
    onChange: (callback: (records: DownloadRecord[]) => void) => {
      const listener = (_event: IpcRendererEvent, value: unknown) => {
        if (Array.isArray(value)) {
          callback(value as DownloadRecord[]);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.DOWNLOADS_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.DOWNLOADS_CHANGED, listener);
      };
    },
  },
  ai: {
    getConfig: () =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_GET_CONFIG) as Promise<AIConfigPublic>,
    updateConfig: (input: AIConfigUpdateInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_UPDATE_CONFIG, input) as Promise<
        ServiceResult<AIConfigPublic>
      >,
    extractPageContext: () =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_EXTRACT_PAGE_CONTEXT) as Promise<
        ServiceResult<ExtractedPageContext>
      >,
    ask: (request: AIAskRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_ASK, request) as Promise<
        ServiceResult<AIAskResponse>
      >,
    cancel: () => ipcRenderer.invoke(IPC_CHANNELS.AI_CANCEL),
    onPrefillSelection: (
      callback: (payload: AIPrefillSelectionPayload) => void,
    ) => {
      const listener = (_event: IpcRendererEvent, value: unknown) => {
        if (typeof value === 'object' && value !== null) {
          callback(value as AIPrefillSelectionPayload);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.AI_PREFILL_SELECTION, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.AI_PREFILL_SELECTION, listener);
      };
    },
  },
  extensions: {
    getState: () =>
      ipcRenderer.invoke(
        IPC_CHANNELS.EXTENSIONS_GET_STATE,
      ) as Promise<ExtensionsSnapshot>,
    setBuiltInTool: (id: BuiltInToolId, enabled: boolean) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.EXTENSIONS_SET_BUILTIN,
        id,
        enabled,
      ) as Promise<ExtensionsSnapshot>,
    setCustomCss: (css: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.EXTENSIONS_SET_CUSTOM_CSS,
        css,
      ) as Promise<ExtensionsSnapshot>,
    loadLocalExtension: () =>
      ipcRenderer.invoke(IPC_CHANNELS.EXTENSIONS_LOAD_LOCAL) as Promise<
        ServiceResult<ExtensionsSnapshot | null>
      >,
    toggleLocalExtension: (id: string, enabled: boolean) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.EXTENSIONS_TOGGLE_LOCAL,
        id,
        enabled,
      ) as Promise<ServiceResult<ExtensionsSnapshot>>,
    removeLocalExtension: (id: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.EXTENSIONS_REMOVE_LOCAL,
        id,
      ) as Promise<ExtensionsSnapshot>,
    onChange: (callback: (snapshot: ExtensionsSnapshot) => void) => {
      const listener = (_event: IpcRendererEvent, value: unknown) => {
        if (typeof value === 'object' && value !== null) {
          callback(value as ExtensionsSnapshot);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.EXTENSIONS_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.EXTENSIONS_CHANGED, listener);
      };
    },
  },
};

contextBridge.exposeInMainWorld('zentraAPI', zentraAPI);
