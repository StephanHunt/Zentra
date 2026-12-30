import { app, BrowserWindow, safeStorage, session, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import started from 'electron-squirrel-startup';
import { BrowserManager } from './main/browser/BrowserManager';
import { SessionManager } from './main/browser/SessionManager';
import { DatabaseManager } from './main/database/Database';
import {
  registerGlobalIpcHandlers,
  WindowRegistry,
} from './main/ipc/registerHandlers';
import { AdBlockService } from './main/services/AdBlockService';
import { AIService } from './main/services/AIService';
import { BookmarkService } from './main/services/BookmarkService';
import { DownloadService } from './main/services/DownloadService';
import { ExtensionService } from './main/services/ExtensionService';
import { HistoryService } from './main/services/HistoryService';
import { SettingsService } from './main/services/SettingsService';
import { ShortcutService } from './main/services/ShortcutService';
import {
  extractExternalUrlFromArgv,
  getSearchBaseUrl,
  isAllowedNavigationUrl,
} from './shared/urlUtils';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

app.setName('Zentra');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.stephanhunt.zentra');
}

const isSmokeTestMode = process.env.ZENTRA_SMOKE_TEST === '1';
const gotSingleInstanceLock = isSmokeTestMode
  ? true
  : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let databaseManager: DatabaseManager | null = null;
let adBlockService: AdBlockService | null = null;
let settingsService: SettingsService | null = null;
let downloadService: DownloadService | null = null;
let aiService: AIService | null = null;
let extensionService: ExtensionService | null = null;
let shortcutService: ShortcutService | null = null;
let sessionManager: SessionManager | null = null;
let bookmarkService: BookmarkService | null = null;
let historyService: HistoryService | null = null;
let cleanupGlobalIpc: (() => void) | null = null;
let tempDirPath: string | null = null;

const windowRegistry = new WindowRegistry();

function resolveResourcePath(subDir: string, fileName?: string): string {
  const basePath = app.isPackaged
    ? path.join(process.resourcesPath, subDir)
    : path.join(app.getAppPath(), 'resources', subDir);
  return fileName ? path.join(basePath, fileName) : basePath;
}

function resolveAppIconPath(): string | undefined {
  const iconFile = process.platform === 'win32' ? 'zentra.ico' : 'zentra.png';
  const fullPath = resolveResourcePath('icons', iconFile);
  return fs.existsSync(fullPath) ? fullPath : undefined;
}

function cleanupTempDir(): void {
  if (!tempDirPath) {
    return;
  }
  try {
    fs.rmSync(tempDirPath, { recursive: true, force: true });
  } catch {
    // Best-effort temp cleanup
  }
  tempDirPath = null;
}

function isAllowedAppNavigation(
  targetUrl: string,
  allowedOrigin: string | null,
  indexFileUrl: string,
): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (allowedOrigin) {
      return parsed.origin === allowedOrigin;
    }
    return parsed.href.split('#')[0] === indexFileUrl;
  } catch {
    return false;
  }
}

function configureDefaultPermissions(): void {
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => {
      callback(false);
    },
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
}

interface CreatedWindowBundle {
  window: BrowserWindow;
  browserManager: BrowserManager;
  browsingSession: Electron.Session;
}

function createBrowserWindow(options: {
  isPrivate: boolean;
  initialUrl?: string;
  runSmoke?: boolean;
}): CreatedWindowBundle {
  if (
    !sessionManager ||
    !historyService ||
    !settingsService ||
    !downloadService ||
    !extensionService
  ) {
    throw new Error('Core services are not initialized.');
  }

  const windowId = randomUUID();
  const indexHtmlPath = path.join(
    __dirname,
    `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`,
  );
  const indexFileUrl = pathToFileURL(indexHtmlPath).href;
  const devOrigin = MAIN_WINDOW_VITE_DEV_SERVER_URL
    ? new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).origin
    : null;
  const iconPath = resolveAppIconPath();

  const mainWindow = new BrowserWindow({
    title: options.isPrivate ? 'Zentra — Private' : 'Zentra',
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    backgroundColor: '#141517',
    show: false,
    autoHideMenuBar: true,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  const browsingSession = options.isPrivate
    ? sessionManager.createPrivateSession(windowId, mainWindow)
    : sessionManager.getNormalSession();

  // Security: prevent the shell UI renderer from opening popups or navigating away.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedAppNavigation(url, devOrigin, indexFileUrl)) {
      event.preventDefault();
    }
  });

  const activeHistoryService = historyService;
  const activeSettingsService = settingsService;
  const activeExtensionService = extensionService;
  const browserManager = new BrowserManager(mainWindow, {
    browsingSession,
    isPrivate: options.isPrivate,
    getSearchBaseUrl: () =>
      getSearchBaseUrl(activeSettingsService.get().searchEngine),
    getActiveCss: () => activeExtensionService.getActiveCssBundle(),
    callbacks: {
      onVisit: (entry) => {
        activeHistoryService.recordVisit(entry);
      },
      onMetadataUpdate: (entry) => {
        activeHistoryService.updateLatestMetadata(entry);
      },
      onOpenPrivate: (initialUrl) => {
        createBrowserWindow({ isPrivate: true, initialUrl });
      },
    },
  });

  if (options.initialUrl && isAllowedNavigationUrl(options.initialUrl)) {
    const initialTabId = browserManager.getTabsSnapshot().activeTabId;
    if (initialTabId) {
      browserManager.navigateTab(initialTabId, options.initialUrl);
    }
  }

  const unregisterWindow = windowRegistry.register({
    windowId,
    isPrivate: options.isPrivate,
    window: mainWindow,
    browserManager,
  });

  const activeSessionManager = sessionManager;
  const activeDownloadService = downloadService;
  const activeAiService = aiService;
  mainWindow.once('closed', () => {
    activeAiService?.cancel(windowId);
    browserManager.destroyAll();
    unregisterWindow();
    if (options.isPrivate) {
      activeDownloadService.purgePrivateWindow(windowId);
      void activeSessionManager.destroyPrivateSession(browsingSession);
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (options.runSmoke) {
      setTimeout(() => {
        void runSmokeTest(browserManager, browsingSession, iconPath);
      }, 400);
    }
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(indexHtmlPath);
  }

  if (process.env.ZENTRA_DEVTOOLS === '1') {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  return { window: mainWindow, browserManager, browsingSession };
}

async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 5000,
): Promise<boolean> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return predicate();
}

async function runSmokeTest(
  normalBrowserManager: BrowserManager,
  normalSession: Electron.Session,
  iconPath: string | undefined,
): Promise<void> {
  if (
    !databaseManager ||
    !bookmarkService ||
    !historyService ||
    !adBlockService ||
    !settingsService ||
    !downloadService ||
    !aiService ||
    !extensionService ||
    !shortcutService ||
    !tempDirPath
  ) {
    throw new Error('Smoke test services missing.');
  }

  // Ephemeral local HTTP server for deterministic integration tests (download + popup).
  const server = http.createServer((req, res) => {
    if (req.url === '/download') {
      res.writeHead(200, {
        'Content-Type': 'text/plain',
        'Content-Disposition': 'attachment; filename="zentra-smoke.txt"',
      });
      res.end('zentra-download-ok');
      return;
    }
    if (req.url === '/popup-target') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><title>Popup Target</title><h1>Popup OK</h1>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><title>Local Smoke</title><h1>OK</h1>');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Security: blocked scheme
    const blockedResult = normalBrowserManager.navigateTab(
      normalBrowserManager.getTabsSnapshot().activeTabId,
      'javascript:alert(1)',
    );

    // 2. Internal pages: Orbital Lab & Deep Archive
    const orbitalNav = normalBrowserManager.navigateTab(
      normalBrowserManager.getTabsSnapshot().activeTabId,
      'zentra://orbital-lab',
    );
    const orbitalPage =
      normalBrowserManager.getTabsSnapshot().tabs[0]?.internalPage;
    extensionService.setBuiltInTool('force-dark', true);
    const cssBundleHasDark = extensionService
      .getActiveCssBundle()
      .includes('invert(');
    extensionService.setBuiltInTool('force-dark', false);

    // 3. Real HTTP will-download integration test
    const dlTabId = normalBrowserManager.getTabsSnapshot().activeTabId;
    normalBrowserManager.navigateTab(dlTabId, `${baseUrl}/`);
    await waitUntil(() => {
      const t = normalBrowserManager
        .getTabsSnapshot()
        .tabs.find((x) => x.id === dlTabId);
      return Boolean(t && !t.isLoading);
    });
    const activeWc = normalBrowserManager.getActiveWebContents();
    activeWc?.downloadURL(`${baseUrl}/download`);
    const downloadCompleted = await waitUntil(() => {
      const list =
        downloadService?.list({ isPrivate: false, windowId: 'normal' }) ?? [];
      return list.some(
        (item) =>
          item.filename === 'zentra-smoke.txt' && item.state === 'completed',
      );
    }, 5000);
    const dlRecord = downloadService
      .list({ isPrivate: false, windowId: 'normal' })
      .find((item) => item.filename === 'zentra-smoke.txt');
    const dlFileContent =
      dlRecord && fs.existsSync(dlRecord.savePath)
        ? fs.readFileSync(dlRecord.savePath, 'utf8')
        : '';

    // 4. Real setWindowOpenHandler popup -> opens as new tab
    const tabsBeforePopup = normalBrowserManager.getTabsSnapshot().tabs.length;
    await activeWc?.executeJavaScript(
      `window.open('${baseUrl}/popup-target', '_blank'); true;`,
      true,
    );
    const popupOpenedAsTab = await waitUntil(
      () =>
        normalBrowserManager.getTabsSnapshot().tabs.length ===
        tabsBeforePopup + 1,
      4000,
    );
    if (popupOpenedAsTab) {
      await waitUntil(() => {
        const snap = normalBrowserManager.getTabsSnapshot();
        const popupTab = snap.tabs.find((t) => t.id === snap.activeTabId);
        return Boolean(popupTab && !popupTab.isLoading);
      }, 4000);
    }

    // 5. Database backup (VACUUM INTO)
    const backupPath = path.join(tempDirPath, 'backup.db');
    databaseManager.backupTo(backupPath);
    const backupDb = new DatabaseManager(backupPath);
    const backupSchemaVersion = backupDb.getSchemaVersion();
    backupDb.close();

    // 5b. Native shortcut create & remove inside isolated temp directory
    const scCreate = shortcutService.create('desktop');
    const scExistsAfterCreate = shortcutService.getStatus().desktopExists;
    const scRemove = shortcutService.remove('desktop');
    const scExistsAfterRemove = shortcutService.getStatus().desktopExists;

    // 6. AI async safeStorage verification
    const aiUnconfiguredAsk = await aiService.ask('smoke-win', {
      prompt: 'Hello',
    });
    const aiSave = await aiService.updateConfig({
      provider: 'gemini',
      apiKey: 'smoke-dummy-key-never-sent',
    });
    const aiPublic = await aiService.getPublicConfig();
    const aiKeyLeaked = JSON.stringify(aiPublic).includes(
      'smoke-dummy-key-never-sent',
    );
    await aiService.updateConfig({ clearApiKey: true });
    const aiCleared = await aiService.getPublicConfig();

    // 7. AdBlock + Private session isolation verification
    const adBlockInitial = adBlockService.getStatus();
    const blocksDoubleClick = adBlockService.shouldBlockRequest({
      requestUrl:
        'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
      pageUrl: 'https://example.com/',
      resourceType: 'script',
    });
    historyService.clear('all');
    const privateBundle = createBrowserWindow({
      isPrivate: true,
      initialUrl: `${baseUrl}/`,
    });
    const privateSessionPersistent =
      privateBundle.browsingSession.isPersistent();
    const privateTabId =
      privateBundle.browserManager.getTabsSnapshot().activeTabId;
    const privateTab = await waitUntil(() => {
      const t = privateBundle.browserManager
        .getTabsSnapshot()
        .tabs.find((x) => x.id === privateTabId);
      return Boolean(t && t.url.startsWith(baseUrl) && !t.isLoading);
    });
    const historyEntriesAfterPrivate = historyService.list();
    const historyAfterPrivateNav = historyEntriesAfterPrivate.length;
    privateBundle.window.close();

    console.log(
      JSON.stringify({
        event: 'zentra-smoke-ok',
        electron: process.versions.electron,
        chromium: process.versions.chrome,
        node: process.versions.node,
        iconFound: Boolean(iconPath),
        schemaVersion: databaseManager.getSchemaVersion(),
        backupSchemaVersion,
        shortcutCreatedOk: scCreate.ok,
        shortcutExistsAfterCreate: scExistsAfterCreate,
        shortcutRemovedOk: scRemove.ok,
        shortcutExistsAfterRemove: scExistsAfterRemove,
        blockedJsScheme: !blockedResult.ok,
        orbitalNavOk: orbitalNav.ok,
        orbitalPage,
        cssBundleHasDark,
        downloadCompleted,
        downloadContentOk: dlFileContent === 'zentra-download-ok',
        popupOpenedAsTab,
        adBlockRuleCount: adBlockInitial.ruleCount,
        blocksDoubleClick,
        normalSessionPersistent: normalSession.isPersistent(),
        privateSessionPersistent,
        privateNavigated: privateTab,
        historyAfterPrivateNav,
        ...(historyAfterPrivateNav > 0
          ? {
              historyUrlsAfterPrivate: historyEntriesAfterPrivate.map(
                (h) => h.url,
              ),
            }
          : {}),
        aiUnconfiguredRejected: !aiUnconfiguredAsk.ok,
        aiSaveOk: aiSave.ok,
        aiHasApiKeyAfterSave: aiPublic.hasApiKey,
        aiSafeStorageAvailable: aiPublic.safeStorageAvailable,
        aiKeyStorageMode: aiPublic.keyStorageMode,
        aiKeyLeaked,
        aiClearedHasKey: aiCleared.hasApiKey,
      }),
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    app.quit();
  }
}

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) {
    return;
  }
  configureDefaultPermissions();

  const isSmokeTest = isSmokeTestMode;
  let dbPath: string;
  let userFiltersDir: string;
  let defaultDownloadDir: string;

  if (isSmokeTest) {
    tempDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'zentra-smoke-'));
    dbPath = path.join(tempDirPath, 'zentra.db');
    userFiltersDir = path.join(tempDirPath, 'filters');
    defaultDownloadDir = path.join(tempDirPath, 'downloads');
  } else {
    const userData = app.getPath('userData');
    dbPath = path.join(userData, 'zentra.db');
    userFiltersDir = path.join(userData, 'filters');
    defaultDownloadDir = app.getPath('downloads');
  }

  databaseManager = new DatabaseManager(dbPath);
  bookmarkService = new BookmarkService(databaseManager.connection);
  historyService = new HistoryService(databaseManager.connection);
  settingsService = new SettingsService({
    db: databaseManager.connection,
    defaultDownloadDir,
  });
  downloadService = new DownloadService({
    db: databaseManager.connection,
    getSettings: () => (settingsService as SettingsService).get(),
  });
  adBlockService = new AdBlockService({
    db: databaseManager.connection,
    bundledFiltersDir: resolveResourcePath('filters'),
    userFiltersDir,
  });
  aiService = new AIService({
    db: databaseManager.connection,
    secretStore: safeStorage,
  });
  extensionService = new ExtensionService(databaseManager.connection);
  shortcutService = new ShortcutService({
    platform: process.platform,
    isPackaged: app.isPackaged,
    execPath: process.execPath,
    appPath: app.getAppPath(),
    iconPath: resolveAppIconPath(),
    desktopDir: isSmokeTest
      ? path.join(tempDirPath as string, 'desktop')
      : app.getPath('desktop'),
    appDataDir: isSmokeTest
      ? path.join(tempDirPath as string, 'appdata')
      : app.getPath('appData'),
    homeDir: isSmokeTest
      ? path.join(tempDirPath as string, 'home')
      : os.homedir(),
    writeWinShortcut: (shortcutPath, operation, details) =>
      shell.writeShortcutLink(shortcutPath, operation, details),
  });

  adBlockService.subscribe((status) => {
    windowRegistry.broadcastAdBlockStatus(status);
  });
  settingsService.subscribe((settings) => {
    windowRegistry.broadcastSettings(settings);
  });
  downloadService.subscribe((targetWindowId) => {
    if (downloadService) {
      windowRegistry.broadcastDownloads(targetWindowId, downloadService);
    }
  });
  extensionService.subscribe((snapshot) => {
    if (extensionService) {
      windowRegistry.broadcastExtensions(
        snapshot,
        extensionService.getActiveCssBundle(),
      );
    }
  });

  sessionManager = new SessionManager({
    adBlockService,
    downloadService,
    onBlockedForWebContents: (wcId) => {
      windowRegistry.recordBlockedRequest(wcId);
    },
  });

  // Load persisted local unpacked extensions into the normal browsing session only.
  await extensionService.attachToNormalSession(
    sessionManager.getNormalSession(),
  );

  cleanupGlobalIpc = registerGlobalIpcHandlers(
    windowRegistry,
    {
      database: databaseManager,
      bookmarks: bookmarkService,
      history: historyService,
      adblock: adBlockService,
      settings: settingsService,
      downloads: downloadService,
      ai: aiService,
      extensions: extensionService,
      shortcuts: shortcutService,
    },
    (initialUrl) => {
      createBrowserWindow({ isPrivate: true, initialUrl });
    },
  );

  if (!isSmokeTest) {
    app.on('second-instance', (_event, commandLine) => {
      const externalUrl = extractExternalUrlFromArgv(commandLine);
      const primary = windowRegistry.getPrimaryNormalWindow();
      if (primary) {
        if (primary.window.isMinimized()) {
          primary.window.restore();
        }
        primary.window.focus();
        if (externalUrl) {
          primary.browserManager.createTab(externalUrl);
        }
      } else if (databaseManager) {
        createBrowserWindow({
          isPrivate: false,
          initialUrl: externalUrl ?? undefined,
        });
      }
    });
  }

  const startupUrl = isSmokeTest
    ? undefined
    : (extractExternalUrlFromArgv(process.argv) ?? undefined);
  createBrowserWindow({
    isPrivate: false,
    initialUrl: startupUrl,
    runSmoke: isSmokeTest,
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && databaseManager) {
      createBrowserWindow({ isPrivate: false });
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  cleanupGlobalIpc?.();
  cleanupGlobalIpc = null;
  aiService?.cancelAll();
  adBlockService?.flushStats();
  databaseManager?.close();
  databaseManager = null;
  cleanupTempDir();
});
