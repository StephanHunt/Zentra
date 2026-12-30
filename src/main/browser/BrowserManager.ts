import type { BrowserWindow } from 'electron';
import type {
  ExtractedPageContext,
  FindInPageOptions,
  NavigateResult,
  ServiceResult,
  TabsSnapshot,
  ViewportBounds,
  ZoomAction,
} from '../../shared/types';
import { TabManager, type TabManagerOptions } from './TabManager';

export class BrowserManager {
  readonly tabs: TabManager;

  constructor(mainWindow: BrowserWindow, options: TabManagerOptions) {
    this.tabs = new TabManager(mainWindow, options);
  }

  getTabsSnapshot(): TabsSnapshot {
    return this.tabs.getSnapshot();
  }

  createTab(initialInput?: string): NavigateResult {
    return this.tabs.createTab(initialInput, true);
  }

  closeTab(tabId: string): void {
    this.tabs.closeTab(tabId);
  }

  activateTab(tabId: string): void {
    this.tabs.activateTab(tabId);
  }

  navigateTab(tabId: string, input: string): NavigateResult {
    return this.tabs.navigateTab(tabId, input);
  }

  goBack(tabId: string): void {
    this.tabs.goBack(tabId);
  }

  goForward(tabId: string): void {
    this.tabs.goForward(tabId);
  }

  reload(tabId: string): void {
    this.tabs.reload(tabId);
  }

  stop(tabId: string): void {
    this.tabs.stop(tabId);
  }

  goHome(tabId: string): void {
    this.tabs.goHome(tabId);
  }

  setZoom(tabId: string, action: ZoomAction): void {
    this.tabs.setZoom(tabId, action);
  }

  findInPage(tabId: string, query: string, options?: FindInPageOptions): void {
    this.tabs.findInPage(tabId, query, options);
  }

  stopFindInPage(tabId: string): void {
    this.tabs.stopFindInPage(tabId);
  }

  syncBuiltInCss(cssText: string): void {
    this.tabs.syncBuiltInCss(cssText);
  }

  setViewportBounds(bounds: ViewportBounds): void {
    this.tabs.setViewportBounds(bounds);
  }

  recordBlockedRequest(webContentsId: number): boolean {
    return this.tabs.recordBlockedRequest(webContentsId);
  }

  extractActivePageContext(): Promise<ServiceResult<ExtractedPageContext>> {
    return this.tabs.extractActivePageContext();
  }

  getActiveWebContents(): Electron.WebContents | null {
    return this.tabs.getActiveWebContents();
  }

  getDebugStats(): {
    tabCount: number;
    liveViewCount: number;
    isPrivate: boolean;
  } {
    return this.tabs.getDebugStats();
  }

  destroyAll(): void {
    this.tabs.destroyAll();
  }
}
