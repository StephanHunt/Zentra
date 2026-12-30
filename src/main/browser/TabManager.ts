import {
  type BrowserWindow,
  clipboard,
  Menu,
  type MenuItemConstructorOptions,
  type Session,
  WebContentsView,
} from 'electron';
import { randomUUID } from 'node:crypto';
import { IPC_CHANNELS } from '../../shared/ipcChannels';
import type {
  ExtractedPageContext,
  FindInPageOptions,
  FindInPageResult,
  InternalPageKind,
  NavigateResult,
  ServiceResult,
  TabState,
  TabsSnapshot,
  ViewportBounds,
  ZoomAction,
} from '../../shared/types';
import {
  DEFAULT_SEARCH_URL,
  getDisplayHost,
  getInternalPageTitle,
  getInternalPageUrl,
  HOME_URL,
  isAllowedFaviconUrl,
  isAllowedNavigationUrl,
  normalizeUserInput,
} from '../../shared/urlUtils';

interface InternalTab {
  state: TabState;
  view: WebContentsView | null;
  isPrivate: boolean;
  insertedCssKey: string | null;
}

export interface TabManagerCallbacks {
  onVisit?: (entry: {
    url: string;
    title: string;
    favicon: string | null;
    isPrivate: boolean;
  }) => void;
  onMetadataUpdate?: (entry: {
    url: string;
    title?: string;
    favicon?: string | null;
    isPrivate: boolean;
  }) => void;
  onOpenPrivate?: (initialUrl?: string) => void;
}

export interface TabManagerOptions {
  browsingSession: Session;
  isPrivate: boolean;
  getSearchBaseUrl?: () => string;
  getActiveCss?: () => string;
  callbacks?: TabManagerCallbacks;
}

const DEFAULT_BACKGROUND_COLOR = '#141519';
const BLOCKED_EMIT_THROTTLE_MS = 350;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.1;

export class TabManager {
  private readonly mainWindow: BrowserWindow;
  private readonly browsingSession: Session;
  private readonly isPrivate: boolean;
  private readonly getSearchBaseUrl: () => string;
  private readonly getActiveCss: () => string;
  private readonly callbacks: TabManagerCallbacks;
  private readonly tabs = new Map<string, InternalTab>();
  private readonly tabOrder: string[] = [];
  private activeTabId = '';
  private attachedView: WebContentsView | null = null;
  private viewportBounds: ViewportBounds = { x: 0, y: 0, width: 0, height: 0 };
  private blockedEmitTimer: NodeJS.Timeout | null = null;
  private isDestroyed = false;

  constructor(mainWindow: BrowserWindow, options: TabManagerOptions) {
    this.mainWindow = mainWindow;
    this.browsingSession = options.browsingSession;
    this.isPrivate = options.isPrivate;
    this.getSearchBaseUrl =
      options.getSearchBaseUrl ?? (() => DEFAULT_SEARCH_URL);
    this.getActiveCss = options.getActiveCss ?? (() => '');
    this.callbacks = options.callbacks ?? {};
    this.createInternalTab('home', true);
  }

  getSnapshot(): TabsSnapshot {
    const orderedTabs: TabState[] = [];
    for (const id of this.tabOrder) {
      const tab = this.tabs.get(id);
      if (tab) {
        orderedTabs.push({ ...tab.state });
      }
    }
    return {
      tabs: orderedTabs,
      activeTabId: this.activeTabId,
    };
  }

  createTab(initialInput?: string, activate = true): NavigateResult {
    const tab = this.createInternalTab('home', activate);
    if (initialInput !== undefined && initialInput.trim() !== '') {
      const result = this.navigateTab(tab.state.id, initialInput);
      if (!result.ok) {
        this.emitSnapshot();
        return result;
      }
      return result;
    }
    this.syncAttachedView();
    this.emitSnapshot();
    return { ok: true };
  }

  activateTab(tabId: string): void {
    if (!this.tabs.has(tabId)) {
      return;
    }
    if (this.activeTabId === tabId) {
      return;
    }
    this.activeTabId = tabId;
    this.syncAttachedView();
    this.emitSnapshot();
  }

  navigateTab(tabId: string, rawInput: string): NavigateResult {
    const tab = this.tabs.get(tabId);
    if (!tab) {
      return { ok: false, error: 'Tab not found.' };
    }

    const normalized = normalizeUserInput(rawInput, this.getSearchBaseUrl());
    if (normalized.kind === 'blocked') {
      return { ok: false, error: normalized.reason };
    }
    if (normalized.kind === 'home') {
      this.openInternalPage(tab, 'home');
      return { ok: true };
    }
    if (normalized.kind === 'internal') {
      this.openInternalPage(tab, normalized.page);
      return { ok: true };
    }

    const view = this.ensureView(tab);
    tab.state.isHome = false;
    tab.state.internalPage = null;
    tab.state.url = normalized.url;
    tab.state.title = getDisplayHost(normalized.url);
    tab.state.favicon = null;
    tab.state.isLoading = true;
    tab.state.blockedCount = 0;
    tab.state.zoomFactor = view.webContents.getZoomFactor();
    tab.state.errorMessage = null;
    this.syncNavFlags(tab);
    this.syncAttachedView();
    this.emitSnapshot();

    view.webContents.loadURL(normalized.url).catch((error: unknown) => {
      if (this.isDestroyed || view.webContents.isDestroyed()) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('ERR_ABORTED') || message.includes('-3')) {
        return;
      }
      tab.state.isLoading = false;
      tab.state.errorMessage = message;
      this.syncAttachedView();
      this.emitSnapshot();
    });

    return { ok: true };
  }

  goHome(tabId: string): void {
    const tab = this.tabs.get(tabId);
    if (!tab) {
      return;
    }
    this.openInternalPage(tab, 'home');
  }

  goBack(tabId: string): void {
    const tab = this.tabs.get(tabId);
    const wc = tab?.view?.webContents;
    if (!tab || !wc || wc.isDestroyed()) {
      return;
    }
    if (wc.navigationHistory.canGoBack()) {
      tab.state.errorMessage = null;
      wc.navigationHistory.goBack();
      this.syncAttachedView();
      this.emitSnapshot();
    }
  }

  goForward(tabId: string): void {
    const tab = this.tabs.get(tabId);
    const wc = tab?.view?.webContents;
    if (!tab || !wc || wc.isDestroyed()) {
      return;
    }
    if (wc.navigationHistory.canGoForward()) {
      tab.state.errorMessage = null;
      wc.navigationHistory.goForward();
      this.syncAttachedView();
      this.emitSnapshot();
    }
  }

  reload(tabId: string): void {
    const tab = this.tabs.get(tabId);
    const wc = tab?.view?.webContents;
    if (!tab || tab.state.internalPage !== null || !wc || wc.isDestroyed()) {
      return;
    }
    tab.state.errorMessage = null;
    tab.state.isLoading = true;
    tab.state.blockedCount = 0;
    this.syncAttachedView();
    this.emitSnapshot();
    if (tab.state.url && isAllowedNavigationUrl(tab.state.url)) {
      wc.reload();
    }
  }

  stop(tabId: string): void {
    const tab = this.tabs.get(tabId);
    const wc = tab?.view?.webContents;
    if (!tab || !wc || wc.isDestroyed()) {
      return;
    }
    wc.stop();
    tab.state.isLoading = false;
    this.emitSnapshot();
  }

  setZoom(tabId: string, action: ZoomAction): void {
    const tab = this.tabs.get(tabId);
    const wc = tab?.view?.webContents;
    if (!tab || tab.state.internalPage !== null || !wc || wc.isDestroyed()) {
      return;
    }
    const current = tab.state.zoomFactor || 1;
    let next = current;
    if (action === 'reset') {
      next = 1;
    } else if (action === 'in') {
      next = Math.min(MAX_ZOOM, Number((current + ZOOM_STEP).toFixed(2)));
    } else {
      next = Math.max(MIN_ZOOM, Number((current - ZOOM_STEP).toFixed(2)));
    }
    wc.setZoomFactor(next);
    tab.state.zoomFactor = next;
    this.emitSnapshot();
  }

  findInPage(
    tabId: string,
    query: string,
    options: FindInPageOptions = {},
  ): void {
    const tab = this.tabs.get(tabId);
    const wc = tab?.view?.webContents;
    if (!tab || tab.state.internalPage !== null || !wc || wc.isDestroyed()) {
      return;
    }
    if (!query.trim()) {
      wc.stopFindInPage('clearSelection');
      return;
    }
    wc.findInPage(query, {
      forward: options.forward ?? true,
      findNext: options.findNext ?? false,
    });
  }

  stopFindInPage(tabId: string): void {
    const tab = this.tabs.get(tabId);
    const wc = tab?.view?.webContents;
    if (!tab || !wc || wc.isDestroyed()) {
      return;
    }
    wc.stopFindInPage('clearSelection');
  }

  syncBuiltInCss(cssText: string): void {
    for (const tab of this.tabs.values()) {
      void this.applyCssToTab(tab, cssText);
    }
  }

  closeTab(tabId: string): void {
    const tab = this.tabs.get(tabId);
    if (!tab) {
      return;
    }
    const index = this.tabOrder.indexOf(tabId);
    this.destroyTabView(tab);
    this.tabs.delete(tabId);
    if (index !== -1) {
      this.tabOrder.splice(index, 1);
    }

    if (this.tabOrder.length === 0) {
      this.createInternalTab('home', true);
    } else if (this.activeTabId === tabId) {
      const nextIndex = Math.min(index, this.tabOrder.length - 1);
      this.activeTabId = this.tabOrder[Math.max(0, nextIndex)];
    }

    this.syncAttachedView();
    this.emitSnapshot();
  }

  setViewportBounds(bounds: ViewportBounds): void {
    this.viewportBounds = bounds;
    if (this.attachedView && bounds.width > 0 && bounds.height > 0) {
      this.attachedView.setBounds(bounds);
    }
  }

  recordBlockedRequest(webContentsId: number): boolean {
    if (this.isDestroyed) {
      return false;
    }
    for (const tab of this.tabs.values()) {
      const wc = tab.view?.webContents;
      if (wc && !wc.isDestroyed() && wc.id === webContentsId) {
        tab.state.blockedCount += 1;
        this.scheduleBlockedEmit();
        return true;
      }
    }
    return false;
  }

  async extractActivePageContext(): Promise<
    ServiceResult<ExtractedPageContext>
  > {
    const tab = this.tabs.get(this.activeTabId);
    const wc = tab?.view?.webContents;
    if (!tab || tab.state.internalPage !== null || !wc || wc.isDestroyed()) {
      return {
        ok: false,
        error: 'Open a web page before extracting content for AI.',
      };
    }

    const currentUrl = wc.getURL();
    if (!isAllowedNavigationUrl(currentUrl)) {
      return {
        ok: false,
        error:
          'Page content can only be extracted from http:// or https:// pages.',
      };
    }

    try {
      const MAX_PAGE_CHARS = 12_000;
      const MAX_SELECTION_CHARS = 8_000;
      const extracted = (await wc.executeJavaScript(
        `(() => {
          const selection = String(window.getSelection ? window.getSelection() : '').trim();
          const bodyText = document.body && typeof document.body.innerText === 'string'
            ? document.body.innerText.replace(/\\n{3,}/g, '\\n\\n').trim()
            : '';
          return {
            title: String(document.title || ''),
            selectedText: selection.slice(0, ${MAX_SELECTION_CHARS}),
            pageText: bodyText.slice(0, ${MAX_PAGE_CHARS}),
            truncated: bodyText.length > ${MAX_PAGE_CHARS} || selection.length > ${MAX_SELECTION_CHARS},
          };
        })()`,
        false,
      )) as {
        title: string;
        selectedText: string;
        pageText: string;
        truncated: boolean;
      };

      return {
        ok: true,
        data: {
          title: extracted.title || tab.state.title,
          url: currentUrl,
          selectedText: extracted.selectedText,
          pageText: extracted.pageText,
          truncated: Boolean(extracted.truncated),
        },
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? `Failed to read page content: ${error.message}`
            : 'Failed to read page content.',
      };
    }
  }

  getActiveWebContents(): Electron.WebContents | null {
    const tab = this.tabs.get(this.activeTabId);
    const wc = tab?.view?.webContents;
    if (!wc || wc.isDestroyed()) {
      return null;
    }
    return wc;
  }

  getDebugStats(): {
    tabCount: number;
    liveViewCount: number;
    isPrivate: boolean;
  } {
    let liveViewCount = 0;
    for (const tab of this.tabs.values()) {
      if (tab.view && !tab.view.webContents.isDestroyed()) {
        liveViewCount += 1;
      }
    }
    return {
      tabCount: this.tabs.size,
      liveViewCount,
      isPrivate: this.isPrivate,
    };
  }

  destroyAll(): void {
    this.isDestroyed = true;
    if (this.blockedEmitTimer) {
      clearTimeout(this.blockedEmitTimer);
      this.blockedEmitTimer = null;
    }
    for (const tab of this.tabs.values()) {
      this.destroyTabView(tab);
    }
    this.tabs.clear();
    this.tabOrder.length = 0;
    this.attachedView = null;
  }

  private openInternalPage(tab: InternalTab, page: InternalPageKind): void {
    this.destroyTabView(tab);
    tab.state.internalPage = page;
    tab.state.isHome = page === 'home';
    tab.state.url = getInternalPageUrl(page);
    tab.state.title = getInternalPageTitle(page);
    tab.state.favicon = null;
    tab.state.isLoading = false;
    tab.state.canGoBack = false;
    tab.state.canGoForward = false;
    tab.state.blockedCount = 0;
    tab.state.zoomFactor = 1;
    tab.state.errorMessage = null;
    this.syncAttachedView();
    this.emitSnapshot();
  }

  private createInternalTab(
    page: InternalPageKind,
    activate: boolean,
  ): InternalTab {
    const id = randomUUID();
    const tab: InternalTab = {
      state: {
        id,
        title: getInternalPageTitle(page),
        url: page === 'home' ? HOME_URL : getInternalPageUrl(page),
        favicon: null,
        isHome: page === 'home',
        internalPage: page,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        blockedCount: 0,
        zoomFactor: 1,
        errorMessage: null,
      },
      view: null,
      isPrivate: this.isPrivate,
      insertedCssKey: null,
    };
    this.tabs.set(id, tab);
    this.tabOrder.push(id);
    if (activate || !this.activeTabId) {
      this.activeTabId = id;
    }
    return tab;
  }

  private ensureView(tab: InternalTab): WebContentsView {
    if (tab.view && !tab.view.webContents.isDestroyed()) {
      return tab.view;
    }

    // Security: never attach preload or Node integration to arbitrary web content.
    const view = new WebContentsView({
      webPreferences: {
        session: this.browsingSession,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
      },
    });
    view.setBackgroundColor(DEFAULT_BACKGROUND_COLOR);
    const wc = view.webContents;

    // Security: block unsupported schemes and open allowed popups in a new tab in the same session.
    wc.setWindowOpenHandler(({ url }) => {
      if (!this.isDestroyed && isAllowedNavigationUrl(url)) {
        this.createTab(url, true);
      }
      return { action: 'deny' };
    });

    wc.on('will-navigate', (event, url) => {
      if (!isAllowedNavigationUrl(url)) {
        event.preventDefault();
      }
    });

    wc.on('will-redirect', (event, url) => {
      if (!isAllowedNavigationUrl(url)) {
        event.preventDefault();
      }
    });

    wc.on('did-start-loading', () => {
      if (this.isDestroyed || wc.isDestroyed()) {
        return;
      }
      tab.state.isLoading = true;
      tab.state.errorMessage = null;
      this.syncNavFlags(tab);
      if (this.activeTabId === tab.state.id) {
        this.syncAttachedView();
      }
      this.emitSnapshot();
    });

    wc.on('did-stop-loading', () => {
      if (this.isDestroyed || wc.isDestroyed()) {
        return;
      }
      tab.state.isLoading = false;
      this.syncNavFlags(tab);
      this.emitSnapshot();
    });

    wc.on('did-finish-load', () => {
      if (this.isDestroyed || wc.isDestroyed()) {
        return;
      }
      tab.state.isLoading = false;
      tab.insertedCssKey = null;
      void this.applyCssToTab(tab, this.getActiveCss());
      this.syncNavFlags(tab);
      this.emitSnapshot();
    });

    wc.on(
      'did-fail-load',
      (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
        if (
          this.isDestroyed ||
          wc.isDestroyed() ||
          !isMainFrame ||
          errorCode === -3
        ) {
          return;
        }
        tab.state.isLoading = false;
        if (validatedUrl && isAllowedNavigationUrl(validatedUrl)) {
          tab.state.url = validatedUrl;
        }
        tab.state.errorMessage = `${errorDescription || 'Failed to load page'} (${errorCode})`;
        this.syncNavFlags(tab);
        if (this.activeTabId === tab.state.id) {
          this.syncAttachedView();
        }
        this.emitSnapshot();
      },
    );

    wc.on('did-navigate', (_event, url) => {
      if (this.isDestroyed || wc.isDestroyed()) {
        return;
      }
      tab.state.url = url;
      tab.state.isHome = false;
      tab.state.internalPage = null;
      tab.state.blockedCount = 0;
      tab.state.errorMessage = null;
      if (!tab.state.title || tab.state.title === 'Zentra Home') {
        tab.state.title = getDisplayHost(url);
      }
      if (isAllowedNavigationUrl(url)) {
        this.callbacks.onVisit?.({
          url,
          title: tab.state.title,
          favicon: tab.state.favicon,
          isPrivate: tab.isPrivate,
        });
      }
      this.syncNavFlags(tab);
      this.emitSnapshot();
    });

    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (this.isDestroyed || wc.isDestroyed() || !isMainFrame) {
        return;
      }
      tab.state.url = url;
      this.syncNavFlags(tab);
      this.emitSnapshot();
    });

    wc.on('page-title-updated', (_event, title) => {
      if (this.isDestroyed || wc.isDestroyed()) {
        return;
      }
      const cleanTitle = title.trim();
      tab.state.title = cleanTitle || getDisplayHost(tab.state.url);
      if (
        tab.state.internalPage === null &&
        isAllowedNavigationUrl(tab.state.url)
      ) {
        this.callbacks.onMetadataUpdate?.({
          url: tab.state.url,
          title: tab.state.title,
          isPrivate: tab.isPrivate,
        });
      }
      this.emitSnapshot();
    });

    wc.on('page-favicon-updated', (_event, favicons) => {
      if (this.isDestroyed || wc.isDestroyed()) {
        return;
      }
      const validFavicon =
        favicons.find((candidate) => isAllowedFaviconUrl(candidate)) ?? null;
      tab.state.favicon = validFavicon;
      if (
        tab.state.internalPage === null &&
        isAllowedNavigationUrl(tab.state.url)
      ) {
        this.callbacks.onMetadataUpdate?.({
          url: tab.state.url,
          favicon: validFavicon,
          isPrivate: tab.isPrivate,
        });
      }
      this.emitSnapshot();
    });

    wc.on('found-in-page', (_event, result) => {
      if (this.isDestroyed || this.mainWindow.isDestroyed()) {
        return;
      }
      const payload: FindInPageResult = {
        tabId: tab.state.id,
        activeMatchOrdinal: result.activeMatchOrdinal,
        matches: result.matches,
        finalUpdate: result.finalUpdate,
      };
      this.mainWindow.webContents.send(IPC_CHANNELS.TABS_FIND_RESULT, payload);
    });

    wc.on('context-menu', (_event, params) => {
      if (
        this.isDestroyed ||
        this.mainWindow.isDestroyed() ||
        wc.isDestroyed()
      ) {
        return;
      }
      this.showContextMenu(tab, wc, params);
    });

    tab.view = view;
    return view;
  }

  private showContextMenu(
    tab: InternalTab,
    wc: Electron.WebContents,
    params: Electron.ContextMenuParams,
  ): void {
    const template: MenuItemConstructorOptions[] = [];

    if (params.linkURL && isAllowedNavigationUrl(params.linkURL)) {
      const linkUrl = params.linkURL;
      template.push(
        {
          label: 'Open Link in New Tab',
          click: () => this.createTab(linkUrl, true),
        },
        {
          label: 'Open Link in Private Window',
          click: () => this.callbacks.onOpenPrivate?.(linkUrl),
        },
        {
          label: 'Copy Link Address',
          click: () => clipboard.writeText(linkUrl),
        },
        { type: 'separator' },
      );
    }

    const selection = params.selectionText.trim();
    if (selection.length > 0) {
      template.push(
        {
          label: 'Copy',
          role: 'copy',
        },
        {
          label: 'Ask Zentra AI about selection',
          click: () => {
            if (!this.mainWindow.isDestroyed()) {
              this.mainWindow.webContents.send(
                IPC_CHANNELS.AI_PREFILL_SELECTION,
                {
                  title: tab.state.title,
                  url: tab.state.url,
                  selectedText: selection.slice(0, 8_000),
                },
              );
            }
          },
        },
        { type: 'separator' },
      );
    }

    if (params.isEditable) {
      template.push(
        { label: 'Cut', role: 'cut' },
        { label: 'Copy', role: 'copy' },
        { label: 'Paste', role: 'paste' },
        { label: 'Select All', role: 'selectAll' },
        { type: 'separator' },
      );
    }

    template.push(
      {
        label: 'Back',
        enabled: wc.navigationHistory.canGoBack(),
        click: () => this.goBack(tab.state.id),
      },
      {
        label: 'Forward',
        enabled: wc.navigationHistory.canGoForward(),
        click: () => this.goForward(tab.state.id),
      },
      {
        label: 'Reload',
        click: () => this.reload(tab.state.id),
      },
    );

    const menu = Menu.buildFromTemplate(template);
    menu.popup({ window: this.mainWindow });
  }

  private async applyCssToTab(
    tab: InternalTab,
    cssText: string,
  ): Promise<void> {
    const wc = tab.view?.webContents;
    if (!wc || wc.isDestroyed() || tab.state.internalPage !== null) {
      return;
    }
    if (tab.insertedCssKey) {
      const prevKey = tab.insertedCssKey;
      tab.insertedCssKey = null;
      await wc.removeInsertedCSS(prevKey).catch(() => {
        // Ignore if page navigated away before removal
      });
    }
    const trimmed = cssText.trim();
    if (!trimmed || wc.isDestroyed()) {
      return;
    }
    try {
      tab.insertedCssKey = await wc.insertCSS(trimmed);
    } catch {
      tab.insertedCssKey = null;
    }
  }

  private destroyTabView(tab: InternalTab): void {
    const view = tab.view;
    if (!view) {
      return;
    }
    if (this.attachedView === view) {
      if (!this.mainWindow.isDestroyed()) {
        this.mainWindow.contentView.removeChildView(view);
      }
      this.attachedView = null;
    }
    const wc = view.webContents;
    if (!wc.isDestroyed()) {
      wc.removeAllListeners();
      wc.close({ waitForBeforeUnload: false });
    }
    tab.view = null;
    tab.insertedCssKey = null;
  }

  private syncNavFlags(tab: InternalTab): void {
    const wc = tab.view?.webContents;
    if (!wc || wc.isDestroyed()) {
      tab.state.canGoBack = false;
      tab.state.canGoForward = false;
      return;
    }
    tab.state.canGoBack = wc.navigationHistory.canGoBack();
    tab.state.canGoForward = wc.navigationHistory.canGoForward();
  }

  private syncAttachedView(): void {
    if (this.mainWindow.isDestroyed() || this.isDestroyed) {
      return;
    }
    const activeTab = this.tabs.get(this.activeTabId);
    const targetView =
      activeTab &&
      activeTab.view &&
      !activeTab.view.webContents.isDestroyed() &&
      activeTab.state.internalPage === null &&
      !activeTab.state.errorMessage
        ? activeTab.view
        : null;

    if (this.attachedView && this.attachedView !== targetView) {
      this.mainWindow.contentView.removeChildView(this.attachedView);
      this.attachedView = null;
    }

    if (targetView && this.attachedView !== targetView) {
      this.mainWindow.contentView.addChildView(targetView);
      this.attachedView = targetView;
    }

    if (
      this.attachedView &&
      this.viewportBounds.width > 0 &&
      this.viewportBounds.height > 0
    ) {
      this.attachedView.setBounds(this.viewportBounds);
    }
  }

  private scheduleBlockedEmit(): void {
    if (this.blockedEmitTimer) {
      return;
    }
    this.blockedEmitTimer = setTimeout(() => {
      this.blockedEmitTimer = null;
      this.emitSnapshot();
    }, BLOCKED_EMIT_THROTTLE_MS);
  }

  private emitSnapshot(): void {
    if (this.isDestroyed || this.mainWindow.isDestroyed()) {
      return;
    }
    this.mainWindow.webContents.send(
      IPC_CHANNELS.TABS_STATE_CHANGED,
      this.getSnapshot(),
    );
  }
}
