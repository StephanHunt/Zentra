import {
  app,
  type BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
} from 'electron';
import { IPC_CHANNELS } from '../../shared/ipcChannels';
import type {
  AdBlockStatus,
  AIAskResponse,
  AIConfigPublic,
  AppInfo,
  AppSettings,
  BookmarkItem,
  DownloadRecord,
  ExtensionsSnapshot,
  ExtractedPageContext,
  HistoryEntry,
  NavigateResult,
  ServiceResult,
  ShortcutStatus,
  TabsSnapshot,
  WindowContextInfo,
} from '../../shared/types';
import type { BrowserManager } from '../browser/BrowserManager';
import type { DatabaseManager } from '../database/Database';
import type { AdBlockService } from '../services/AdBlockService';
import type { AIService } from '../services/AIService';
import type { BookmarkService } from '../services/BookmarkService';
import type { DownloadService } from '../services/DownloadService';
import type { ExtensionService } from '../services/ExtensionService';
import type { HistoryService } from '../services/HistoryService';
import type { SettingsService } from '../services/SettingsService';
import type { ShortcutService } from '../services/ShortcutService';
import {
  assertAIAskRequest,
  assertAIConfigUpdate,
  assertBookmarkCreateInput,
  assertBookmarkUpdateInput,
  assertBoolean,
  assertBuiltInToolId,
  assertCustomCss,
  assertFindOptions,
  assertHistoryClearRange,
  assertNonEmptyString,
  assertOptionalLimit,
  assertOptionalString,
  assertPositiveInteger,
  assertSettingsUpdate,
  assertShortcutTarget,
  assertValidBounds,
  assertZoomAction,
} from './validators';

export interface RegisteredWindow {
  windowId: string;
  isPrivate: boolean;
  window: BrowserWindow;
  browserManager: BrowserManager;
}

export interface MainServices {
  database: DatabaseManager;
  bookmarks: BookmarkService;
  history: HistoryService;
  adblock: AdBlockService;
  settings: SettingsService;
  downloads: DownloadService;
  ai: AIService;
  extensions: ExtensionService;
  shortcuts: ShortcutService;
}

export class WindowRegistry {
  private readonly windows = new Map<number, RegisteredWindow>();

  register(entry: RegisteredWindow): () => void {
    const wcId = entry.window.webContents.id;
    this.windows.set(wcId, entry);

    const emitMaximize = (): void => {
      if (!entry.window.isDestroyed()) {
        entry.window.webContents.send(
          IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED,
          true,
        );
      }
    };
    const emitUnmaximize = (): void => {
      if (!entry.window.isDestroyed()) {
        entry.window.webContents.send(
          IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED,
          false,
        );
      }
    };

    entry.window.on('maximize', emitMaximize);
    entry.window.on('unmaximize', emitUnmaximize);

    return () => {
      entry.window.off('maximize', emitMaximize);
      entry.window.off('unmaximize', emitUnmaximize);
      this.windows.delete(wcId);
    };
  }

  assertSender(event: IpcMainInvokeEvent): RegisteredWindow {
    const entry = this.windows.get(event.sender.id);
    if (
      !entry ||
      entry.window.isDestroyed() ||
      event.sender !== entry.window.webContents
    ) {
      throw new Error('Unauthorized IPC sender.');
    }
    return entry;
  }

  getPrimaryNormalWindow(): RegisteredWindow | null {
    for (const entry of this.windows.values()) {
      if (!entry.isPrivate && !entry.window.isDestroyed()) {
        return entry;
      }
    }
    return null;
  }

  recordBlockedRequest(webContentsId: number): void {
    for (const entry of this.windows.values()) {
      if (entry.browserManager.recordBlockedRequest(webContentsId)) {
        return;
      }
    }
  }

  broadcastAdBlockStatus(status: AdBlockStatus): void {
    for (const entry of this.windows.values()) {
      if (!entry.window.isDestroyed()) {
        entry.window.webContents.send(
          IPC_CHANNELS.ADBLOCK_STATUS_CHANGED,
          status,
        );
      }
    }
  }

  broadcastSettings(settings: AppSettings): void {
    for (const entry of this.windows.values()) {
      if (!entry.window.isDestroyed()) {
        entry.window.webContents.send(IPC_CHANNELS.SETTINGS_CHANGED, settings);
      }
    }
  }

  broadcastDownloads(
    targetWindowId: string | null,
    downloadService: DownloadService,
  ): void {
    for (const entry of this.windows.values()) {
      if (entry.window.isDestroyed()) {
        continue;
      }
      // Privacy invariant: private downloads only go to their owning Private Window.
      if (targetWindowId === null && entry.isPrivate) {
        continue;
      }
      if (targetWindowId !== null && entry.windowId !== targetWindowId) {
        continue;
      }
      const records = downloadService.list({
        isPrivate: entry.isPrivate,
        windowId: entry.windowId,
      });
      entry.window.webContents.send(IPC_CHANNELS.DOWNLOADS_CHANGED, records);
    }
  }

  broadcastExtensions(snapshot: ExtensionsSnapshot, activeCss: string): void {
    for (const entry of this.windows.values()) {
      entry.browserManager.syncBuiltInCss(activeCss);
      if (!entry.window.isDestroyed()) {
        entry.window.webContents.send(
          IPC_CHANNELS.EXTENSIONS_CHANGED,
          snapshot,
        );
      }
    }
  }
}

function detectNodeSqlite(): boolean {
  try {
    const getBuiltin = (
      process as NodeJS.Process & {
        getBuiltinModule?: (id: string) => unknown;
      }
    ).getBuiltinModule;
    return (
      typeof getBuiltin === 'function' && Boolean(getBuiltin('node:sqlite'))
    );
  } catch {
    return false;
  }
}

function getAppInfo(): AppInfo {
  return {
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    hasNodeSqlite: detectNodeSqlite(),
  };
}

export function registerGlobalIpcHandlers(
  registry: WindowRegistry,
  services: MainServices,
  openPrivateWindow: (initialUrl?: string) => void,
): () => void {
  const handleMinimize = (event: IpcMainInvokeEvent): void => {
    registry.assertSender(event).window.minimize();
  };

  const handleToggleMaximize = (event: IpcMainInvokeEvent): boolean => {
    const { window } = registry.assertSender(event);
    if (window.isMaximized()) {
      window.unmaximize();
      return false;
    }
    window.maximize();
    return true;
  };

  const handleClose = (event: IpcMainInvokeEvent): void => {
    registry.assertSender(event).window.close();
  };

  const handleIsMaximized = (event: IpcMainInvokeEvent): boolean => {
    return registry.assertSender(event).window.isMaximized();
  };

  const handleGetContext = (event: IpcMainInvokeEvent): WindowContextInfo => {
    const entry = registry.assertSender(event);
    return {
      isPrivate: entry.isPrivate,
      windowId: entry.windowId,
    };
  };

  const handleOpenPrivate = (
    event: IpcMainInvokeEvent,
    initialUrl?: unknown,
  ): void => {
    registry.assertSender(event);
    openPrivateWindow(assertOptionalString(initialUrl, 'initialUrl'));
  };

  const handleGetAppInfo = (event: IpcMainInvokeEvent): AppInfo => {
    registry.assertSender(event);
    return getAppInfo();
  };

  const handleTabsGetState = (event: IpcMainInvokeEvent): TabsSnapshot => {
    return registry.assertSender(event).browserManager.getTabsSnapshot();
  };

  const handleTabsCreate = (
    event: IpcMainInvokeEvent,
    initialInput?: unknown,
  ): NavigateResult => {
    const entry = registry.assertSender(event);
    const parsedInput = assertOptionalString(initialInput, 'initialInput');
    return entry.browserManager.createTab(parsedInput);
  };

  const handleTabsClose = (event: IpcMainInvokeEvent, tabId: unknown): void => {
    registry
      .assertSender(event)
      .browserManager.closeTab(assertNonEmptyString(tabId, 'tabId'));
  };

  const handleTabsActivate = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
  ): void => {
    registry
      .assertSender(event)
      .browserManager.activateTab(assertNonEmptyString(tabId, 'tabId'));
  };

  const handleTabsNavigate = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
    input: unknown,
  ): NavigateResult => {
    const entry = registry.assertSender(event);
    const parsedTabId = assertNonEmptyString(tabId, 'tabId');
    if (typeof input !== 'string') {
      throw new Error('Invalid input: expected string.');
    }
    return entry.browserManager.navigateTab(parsedTabId, input);
  };

  const handleTabsGoBack = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
  ): void => {
    registry
      .assertSender(event)
      .browserManager.goBack(assertNonEmptyString(tabId, 'tabId'));
  };

  const handleTabsGoForward = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
  ): void => {
    registry
      .assertSender(event)
      .browserManager.goForward(assertNonEmptyString(tabId, 'tabId'));
  };

  const handleTabsReload = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
  ): void => {
    registry
      .assertSender(event)
      .browserManager.reload(assertNonEmptyString(tabId, 'tabId'));
  };

  const handleTabsStop = (event: IpcMainInvokeEvent, tabId: unknown): void => {
    registry
      .assertSender(event)
      .browserManager.stop(assertNonEmptyString(tabId, 'tabId'));
  };

  const handleTabsGoHome = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
  ): void => {
    registry
      .assertSender(event)
      .browserManager.goHome(assertNonEmptyString(tabId, 'tabId'));
  };

  const handleTabsSetZoom = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
    action: unknown,
  ): void => {
    registry
      .assertSender(event)
      .browserManager.setZoom(
        assertNonEmptyString(tabId, 'tabId'),
        assertZoomAction(action),
      );
  };

  const handleTabsFindInPage = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
    query: unknown,
    options?: unknown,
  ): void => {
    const entry = registry.assertSender(event);
    const id = assertNonEmptyString(tabId, 'tabId');
    if (typeof query !== 'string') {
      throw new Error('Invalid find query: expected string.');
    }
    entry.browserManager.findInPage(id, query, assertFindOptions(options));
  };

  const handleTabsStopFindInPage = (
    event: IpcMainInvokeEvent,
    tabId: unknown,
  ): void => {
    registry
      .assertSender(event)
      .browserManager.stopFindInPage(assertNonEmptyString(tabId, 'tabId'));
  };

  const handleTabsSetViewportBounds = (
    event: IpcMainInvokeEvent,
    bounds: unknown,
  ): void => {
    registry
      .assertSender(event)
      .browserManager.setViewportBounds(assertValidBounds(bounds));
  };

  const handleBookmarksList = (
    event: IpcMainInvokeEvent,
    query?: unknown,
    folder?: unknown,
  ): BookmarkItem[] => {
    registry.assertSender(event);
    return services.bookmarks.list(
      assertOptionalString(query, 'query'),
      assertOptionalString(folder, 'folder'),
    );
  };

  const handleBookmarksFolders = (event: IpcMainInvokeEvent): string[] => {
    registry.assertSender(event);
    return services.bookmarks.listFolders();
  };

  const handleBookmarksFindByUrl = (
    event: IpcMainInvokeEvent,
    url: unknown,
  ): BookmarkItem | null => {
    registry.assertSender(event);
    if (typeof url !== 'string') {
      throw new Error('Invalid url: expected string.');
    }
    return services.bookmarks.findByUrl(url);
  };

  const handleBookmarksAdd = (
    event: IpcMainInvokeEvent,
    input: unknown,
  ): ServiceResult<BookmarkItem> => {
    registry.assertSender(event);
    return services.bookmarks.add(assertBookmarkCreateInput(input));
  };

  const handleBookmarksUpdate = (
    event: IpcMainInvokeEvent,
    id: unknown,
    input: unknown,
  ): ServiceResult<BookmarkItem> => {
    registry.assertSender(event);
    return services.bookmarks.update(
      assertPositiveInteger(id, 'bookmark id'),
      assertBookmarkUpdateInput(input),
    );
  };

  const handleBookmarksRemove = (
    event: IpcMainInvokeEvent,
    id: unknown,
  ): void => {
    registry.assertSender(event);
    services.bookmarks.remove(assertPositiveInteger(id, 'bookmark id'));
  };

  const handleHistoryList = (
    event: IpcMainInvokeEvent,
    query?: unknown,
    limit?: unknown,
  ): HistoryEntry[] => {
    registry.assertSender(event);
    return services.history.list(
      assertOptionalString(query, 'query'),
      assertOptionalLimit(limit),
    );
  };

  const handleHistoryRemove = (
    event: IpcMainInvokeEvent,
    id: unknown,
  ): void => {
    registry.assertSender(event);
    services.history.remove(assertPositiveInteger(id, 'history id'));
  };

  const handleHistoryClear = (
    event: IpcMainInvokeEvent,
    range: unknown,
  ): number => {
    registry.assertSender(event);
    return services.history.clear(assertHistoryClearRange(range));
  };

  const handleAdBlockGetStatus = (event: IpcMainInvokeEvent): AdBlockStatus => {
    registry.assertSender(event);
    return services.adblock.getStatus();
  };

  const handleAdBlockSetEnabled = (
    event: IpcMainInvokeEvent,
    enabled: unknown,
  ): AdBlockStatus => {
    registry.assertSender(event);
    return services.adblock.setEnabled(assertBoolean(enabled, 'enabled'));
  };

  const handleAdBlockAddAllowlist = (
    event: IpcMainInvokeEvent,
    host: unknown,
  ): ServiceResult<AdBlockStatus> => {
    registry.assertSender(event);
    if (typeof host !== 'string') {
      throw new Error('Invalid host: expected string.');
    }
    return services.adblock.addAllowlist(host);
  };

  const handleAdBlockRemoveAllowlist = (
    event: IpcMainInvokeEvent,
    host: unknown,
  ): AdBlockStatus => {
    registry.assertSender(event);
    if (typeof host !== 'string') {
      throw new Error('Invalid host: expected string.');
    }
    return services.adblock.removeAllowlist(host);
  };

  const handleAdBlockUpdateList = (
    event: IpcMainInvokeEvent,
  ): Promise<ServiceResult<AdBlockStatus>> => {
    registry.assertSender(event);
    return services.adblock.updateRemoteFilterList();
  };

  const handleSettingsGet = (event: IpcMainInvokeEvent): AppSettings => {
    registry.assertSender(event);
    return services.settings.get();
  };

  const handleSettingsUpdate = (
    event: IpcMainInvokeEvent,
    patch: unknown,
  ): ServiceResult<AppSettings> => {
    registry.assertSender(event);
    return services.settings.update(assertSettingsUpdate(patch));
  };

  const handleSettingsChooseDownloadDir = async (
    event: IpcMainInvokeEvent,
  ): Promise<ServiceResult<AppSettings | null>> => {
    const entry = registry.assertSender(event);
    const result = await dialog.showOpenDialog(entry.window, {
      title: 'Choose download folder',
      defaultPath: services.settings.get().downloadDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: true, data: null };
    }
    return services.settings.update({ downloadDir: result.filePaths[0] });
  };

  const handleSettingsBackupDatabase = async (
    event: IpcMainInvokeEvent,
  ): Promise<ServiceResult<{ path: string } | null>> => {
    const entry = registry.assertSender(event);
    const dateTag = new Date().toISOString().slice(0, 10);
    const result = await dialog.showSaveDialog(entry.window, {
      title: 'Backup Zentra database',
      defaultPath: `zentra-backup-${dateTag}.db`,
      filters: [{ name: 'SQLite Database', extensions: ['db', 'sqlite'] }],
    });
    if (result.canceled || !result.filePath) {
      return { ok: true, data: null };
    }
    try {
      services.database.backupTo(result.filePath);
      return { ok: true, data: { path: result.filePath } };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? `Database backup failed: ${error.message}`
            : 'Database backup failed.',
      };
    }
  };

  const handleSettingsShortcutStatus = (
    event: IpcMainInvokeEvent,
  ): ShortcutStatus => {
    registry.assertSender(event);
    return services.shortcuts.getStatus();
  };

  const handleSettingsShortcutCreate = (
    event: IpcMainInvokeEvent,
    target: unknown,
  ): ServiceResult<ShortcutStatus> => {
    registry.assertSender(event);
    return services.shortcuts.create(assertShortcutTarget(target));
  };

  const handleSettingsShortcutRemove = (
    event: IpcMainInvokeEvent,
    target: unknown,
  ): ServiceResult<ShortcutStatus> => {
    registry.assertSender(event);
    return services.shortcuts.remove(assertShortcutTarget(target));
  };

  const handleDownloadsList = (event: IpcMainInvokeEvent): DownloadRecord[] => {
    const entry = registry.assertSender(event);
    return services.downloads.list({
      isPrivate: entry.isPrivate,
      windowId: entry.windowId,
    });
  };

  const handleDownloadsPause = (
    event: IpcMainInvokeEvent,
    id: unknown,
  ): void => {
    const entry = registry.assertSender(event);
    services.downloads.pause(assertNonEmptyString(id, 'download id'), {
      isPrivate: entry.isPrivate,
      windowId: entry.windowId,
    });
  };

  const handleDownloadsResume = (
    event: IpcMainInvokeEvent,
    id: unknown,
  ): void => {
    const entry = registry.assertSender(event);
    services.downloads.resume(assertNonEmptyString(id, 'download id'), {
      isPrivate: entry.isPrivate,
      windowId: entry.windowId,
    });
  };

  const handleDownloadsCancel = (
    event: IpcMainInvokeEvent,
    id: unknown,
  ): void => {
    const entry = registry.assertSender(event);
    services.downloads.cancel(assertNonEmptyString(id, 'download id'), {
      isPrivate: entry.isPrivate,
      windowId: entry.windowId,
    });
  };

  const handleDownloadsShowInFolder = (
    event: IpcMainInvokeEvent,
    id: unknown,
  ): ServiceResult<void> => {
    const entry = registry.assertSender(event);
    return services.downloads.showInFolder(
      assertNonEmptyString(id, 'download id'),
      {
        isPrivate: entry.isPrivate,
        windowId: entry.windowId,
      },
    );
  };

  const handleDownloadsRemove = (
    event: IpcMainInvokeEvent,
    id: unknown,
  ): void => {
    const entry = registry.assertSender(event);
    services.downloads.remove(assertNonEmptyString(id, 'download id'), {
      isPrivate: entry.isPrivate,
      windowId: entry.windowId,
    });
  };

  const handleDownloadsClearCompleted = (event: IpcMainInvokeEvent): void => {
    const entry = registry.assertSender(event);
    services.downloads.clearCompleted({
      isPrivate: entry.isPrivate,
      windowId: entry.windowId,
    });
  };

  const handleAIGetConfig = (
    event: IpcMainInvokeEvent,
  ): Promise<AIConfigPublic> => {
    registry.assertSender(event);
    return services.ai.getPublicConfig();
  };

  const handleAIUpdateConfig = (
    event: IpcMainInvokeEvent,
    input: unknown,
  ): Promise<ServiceResult<AIConfigPublic>> => {
    registry.assertSender(event);
    return services.ai.updateConfig(assertAIConfigUpdate(input));
  };

  const handleAIExtractPageContext = (
    event: IpcMainInvokeEvent,
  ): Promise<ServiceResult<ExtractedPageContext>> => {
    return registry
      .assertSender(event)
      .browserManager.extractActivePageContext();
  };

  const handleAIAsk = (
    event: IpcMainInvokeEvent,
    request: unknown,
  ): Promise<ServiceResult<AIAskResponse>> => {
    const entry = registry.assertSender(event);
    return services.ai.ask(entry.windowId, assertAIAskRequest(request));
  };

  const handleAICancel = (event: IpcMainInvokeEvent): void => {
    const entry = registry.assertSender(event);
    services.ai.cancel(entry.windowId);
  };

  const handleExtensionsGetState = (
    event: IpcMainInvokeEvent,
  ): ExtensionsSnapshot => {
    registry.assertSender(event);
    return services.extensions.getSnapshot();
  };

  const handleExtensionsSetBuiltIn = (
    event: IpcMainInvokeEvent,
    id: unknown,
    enabled: unknown,
  ): ExtensionsSnapshot => {
    registry.assertSender(event);
    return services.extensions.setBuiltInTool(
      assertBuiltInToolId(id),
      assertBoolean(enabled, 'enabled'),
    );
  };

  const handleExtensionsSetCustomCss = (
    event: IpcMainInvokeEvent,
    css: unknown,
  ): ExtensionsSnapshot => {
    registry.assertSender(event);
    return services.extensions.setCustomCss(assertCustomCss(css));
  };

  const handleExtensionsLoadLocal = async (
    event: IpcMainInvokeEvent,
  ): Promise<ServiceResult<ExtensionsSnapshot | null>> => {
    const entry = registry.assertSender(event);
    const result = await dialog.showOpenDialog(entry.window, {
      title: 'Select unpacked Chromium extension folder',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: true, data: null };
    }
    return services.extensions.loadLocalExtensionFromDir(result.filePaths[0]);
  };

  const handleExtensionsToggleLocal = (
    event: IpcMainInvokeEvent,
    id: unknown,
    enabled: unknown,
  ): Promise<ServiceResult<ExtensionsSnapshot>> => {
    registry.assertSender(event);
    return services.extensions.toggleLocalExtension(
      assertNonEmptyString(id, 'extension id'),
      assertBoolean(enabled, 'enabled'),
    );
  };

  const handleExtensionsRemoveLocal = (
    event: IpcMainInvokeEvent,
    id: unknown,
  ): ExtensionsSnapshot => {
    registry.assertSender(event);
    return services.extensions.removeLocalExtension(
      assertNonEmptyString(id, 'extension id'),
    );
  };

  const handlers: Array<[string, (...args: never[]) => unknown]> = [
    [IPC_CHANNELS.WINDOW_MINIMIZE, handleMinimize],
    [IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE, handleToggleMaximize],
    [IPC_CHANNELS.WINDOW_CLOSE, handleClose],
    [IPC_CHANNELS.WINDOW_IS_MAXIMIZED, handleIsMaximized],
    [IPC_CHANNELS.WINDOW_GET_CONTEXT, handleGetContext],
    [IPC_CHANNELS.WINDOW_OPEN_PRIVATE, handleOpenPrivate],
    [IPC_CHANNELS.APP_GET_INFO, handleGetAppInfo],
    [IPC_CHANNELS.TABS_GET_STATE, handleTabsGetState],
    [IPC_CHANNELS.TABS_CREATE, handleTabsCreate],
    [IPC_CHANNELS.TABS_CLOSE, handleTabsClose],
    [IPC_CHANNELS.TABS_ACTIVATE, handleTabsActivate],
    [IPC_CHANNELS.TABS_NAVIGATE, handleTabsNavigate],
    [IPC_CHANNELS.TABS_GO_BACK, handleTabsGoBack],
    [IPC_CHANNELS.TABS_GO_FORWARD, handleTabsGoForward],
    [IPC_CHANNELS.TABS_RELOAD, handleTabsReload],
    [IPC_CHANNELS.TABS_STOP, handleTabsStop],
    [IPC_CHANNELS.TABS_GO_HOME, handleTabsGoHome],
    [IPC_CHANNELS.TABS_SET_ZOOM, handleTabsSetZoom],
    [IPC_CHANNELS.TABS_FIND_IN_PAGE, handleTabsFindInPage],
    [IPC_CHANNELS.TABS_STOP_FIND_IN_PAGE, handleTabsStopFindInPage],
    [IPC_CHANNELS.TABS_SET_VIEWPORT_BOUNDS, handleTabsSetViewportBounds],
    [IPC_CHANNELS.BOOKMARKS_LIST, handleBookmarksList],
    [IPC_CHANNELS.BOOKMARKS_FOLDERS, handleBookmarksFolders],
    [IPC_CHANNELS.BOOKMARKS_FIND_BY_URL, handleBookmarksFindByUrl],
    [IPC_CHANNELS.BOOKMARKS_ADD, handleBookmarksAdd],
    [IPC_CHANNELS.BOOKMARKS_UPDATE, handleBookmarksUpdate],
    [IPC_CHANNELS.BOOKMARKS_REMOVE, handleBookmarksRemove],
    [IPC_CHANNELS.HISTORY_LIST, handleHistoryList],
    [IPC_CHANNELS.HISTORY_REMOVE, handleHistoryRemove],
    [IPC_CHANNELS.HISTORY_CLEAR, handleHistoryClear],
    [IPC_CHANNELS.ADBLOCK_GET_STATUS, handleAdBlockGetStatus],
    [IPC_CHANNELS.ADBLOCK_SET_ENABLED, handleAdBlockSetEnabled],
    [IPC_CHANNELS.ADBLOCK_ADD_ALLOWLIST, handleAdBlockAddAllowlist],
    [IPC_CHANNELS.ADBLOCK_REMOVE_ALLOWLIST, handleAdBlockRemoveAllowlist],
    [IPC_CHANNELS.ADBLOCK_UPDATE_LIST, handleAdBlockUpdateList],
    [IPC_CHANNELS.SETTINGS_GET, handleSettingsGet],
    [IPC_CHANNELS.SETTINGS_UPDATE, handleSettingsUpdate],
    [
      IPC_CHANNELS.SETTINGS_CHOOSE_DOWNLOAD_DIR,
      handleSettingsChooseDownloadDir,
    ],
    [IPC_CHANNELS.SETTINGS_BACKUP_DB, handleSettingsBackupDatabase],
    [IPC_CHANNELS.SETTINGS_SHORTCUT_STATUS, handleSettingsShortcutStatus],
    [IPC_CHANNELS.SETTINGS_SHORTCUT_CREATE, handleSettingsShortcutCreate],
    [IPC_CHANNELS.SETTINGS_SHORTCUT_REMOVE, handleSettingsShortcutRemove],
    [IPC_CHANNELS.DOWNLOADS_LIST, handleDownloadsList],
    [IPC_CHANNELS.DOWNLOADS_PAUSE, handleDownloadsPause],
    [IPC_CHANNELS.DOWNLOADS_RESUME, handleDownloadsResume],
    [IPC_CHANNELS.DOWNLOADS_CANCEL, handleDownloadsCancel],
    [IPC_CHANNELS.DOWNLOADS_SHOW_IN_FOLDER, handleDownloadsShowInFolder],
    [IPC_CHANNELS.DOWNLOADS_REMOVE, handleDownloadsRemove],
    [IPC_CHANNELS.DOWNLOADS_CLEAR_COMPLETED, handleDownloadsClearCompleted],
    [IPC_CHANNELS.AI_GET_CONFIG, handleAIGetConfig],
    [IPC_CHANNELS.AI_UPDATE_CONFIG, handleAIUpdateConfig],
    [IPC_CHANNELS.AI_EXTRACT_PAGE_CONTEXT, handleAIExtractPageContext],
    [IPC_CHANNELS.AI_ASK, handleAIAsk],
    [IPC_CHANNELS.AI_CANCEL, handleAICancel],
    [IPC_CHANNELS.EXTENSIONS_GET_STATE, handleExtensionsGetState],
    [IPC_CHANNELS.EXTENSIONS_SET_BUILTIN, handleExtensionsSetBuiltIn],
    [IPC_CHANNELS.EXTENSIONS_SET_CUSTOM_CSS, handleExtensionsSetCustomCss],
    [IPC_CHANNELS.EXTENSIONS_LOAD_LOCAL, handleExtensionsLoadLocal],
    [IPC_CHANNELS.EXTENSIONS_TOGGLE_LOCAL, handleExtensionsToggleLocal],
    [IPC_CHANNELS.EXTENSIONS_REMOVE_LOCAL, handleExtensionsRemoveLocal],
  ];

  for (const [channel, handler] of handlers) {
    ipcMain.handle(channel, handler as Parameters<typeof ipcMain.handle>[1]);
  }

  return () => {
    for (const [channel] of handlers) {
      ipcMain.removeHandler(channel);
    }
  };
}
