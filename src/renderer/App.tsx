import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Home,
  Info,
  RotateCw,
  Search,
  X,
} from 'lucide-react';
import type {
  AdBlockStatus,
  AIPrefillSelectionPayload,
  AppInfo,
  AppSettings,
  AppSettingsUpdate,
  BookmarkItem,
  DownloadRecord,
  DrawerSection,
  ExtensionsSnapshot,
  FindInPageResult,
  TabsSnapshot,
} from '../shared/types';
import { AddressBar } from './components/AddressBar';
import { AIAssistantPanel } from './components/AIAssistantPanel';
import { DeepArchivePage } from './components/DeepArchivePage';
import { HomePage } from './components/HomePage';
import { LeftRail } from './components/LeftRail';
import { OrbitalLabPage } from './components/OrbitalLabPage';
import { SideDrawer } from './components/SideDrawer';
import { TabBar } from './components/TabBar';

export function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activeDrawer, setActiveDrawer] = useState<DrawerSection | null>(null);
  const [isAiPanelOpen, setIsAiPanelOpen] = useState(true);
  const [isMaximized, setIsMaximized] = useState(false);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [tabsSnapshot, setTabsSnapshot] = useState<TabsSnapshot | null>(null);
  const [isPrivateWindow, setIsPrivateWindow] = useState(false);
  const [adBlockStatus, setAdBlockStatus] = useState<AdBlockStatus | null>(
    null,
  );
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [extensions, setExtensions] = useState<ExtensionsSnapshot | null>(null);
  const [prefillSelection, setPrefillSelection] =
    useState<AIPrefillSelectionPayload | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [currentBookmark, setCurrentBookmark] = useState<BookmarkItem | null>(
    null,
  );
  const [bookmarksRevision, setBookmarksRevision] = useState(0);
  const [historyRevision, setHistoryRevision] = useState(0);

  const [isFindOpen, setIsFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findResult, setFindResult] = useState<FindInPageResult | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);

  const activeTab = useMemo(() => {
    if (!tabsSnapshot) {
      return null;
    }
    return (
      tabsSnapshot.tabs.find((tab) => tab.id === tabsSnapshot.activeTabId) ??
      tabsSnapshot.tabs[0] ??
      null
    );
  }, [tabsSnapshot]);

  const activeDownloadCount = useMemo(
    () =>
      downloads.filter(
        (item) => item.state === 'progressing' || item.state === 'paused',
      ).length,
    [downloads],
  );

  useEffect(() => {
    const theme = settings?.theme ?? 'dark';
    const accent = settings?.accent ?? 'orbital-blue';
    const density = settings?.density ?? 'comfortable';
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-accent', accent);
    document.documentElement.setAttribute('data-density', density);
  }, [settings?.theme, settings?.accent, settings?.density]);

  useEffect(() => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }

    let isMounted = true;

    api.window
      .isMaximized()
      .then((value) => {
        if (isMounted) setIsMaximized(value);
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });

    api.app
      .getInfo()
      .then((info) => {
        if (isMounted) setAppInfo(info);
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });

    api.tabs
      .getState()
      .then((snapshot) => {
        if (isMounted) setTabsSnapshot(snapshot);
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });

    api.window
      .getContext()
      .then((ctx) => {
        if (isMounted) setIsPrivateWindow(ctx.isPrivate);
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });

    api.adblock
      .getStatus()
      .then((status) => {
        if (isMounted) setAdBlockStatus(status);
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });

    api.settings
      .get()
      .then((loaded) => {
        if (isMounted) setSettings(loaded);
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });

    api.downloads
      .list()
      .then((list) => {
        if (isMounted) setDownloads(list);
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });

    api.extensions
      .getState()
      .then((state) => {
        if (isMounted) setExtensions(state);
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });

    const unsubMaximized = api.window.onMaximizedChange((value) => {
      setIsMaximized(value);
    });

    const unsubTabs = api.tabs.onStateChange((snapshot) => {
      setTabsSnapshot(snapshot);
    });

    const unsubAdBlock = api.adblock.onStatusChange((status) => {
      setAdBlockStatus(status);
    });

    const unsubSettings = api.settings.onChange((nextSettings) => {
      setSettings(nextSettings);
    });

    const unsubDownloads = api.downloads.onChange((records) => {
      setDownloads(records);
    });

    const unsubExtensions = api.extensions.onChange((snapshot) => {
      setExtensions(snapshot);
    });

    const unsubFind = api.tabs.onFindResult((result) => {
      setFindResult(result);
    });

    const unsubPrefill = api.ai.onPrefillSelection((payload) => {
      setIsAiPanelOpen(true);
      setPrefillSelection(payload);
    });

    return () => {
      isMounted = false;
      unsubMaximized();
      unsubTabs();
      unsubAdBlock();
      unsubSettings();
      unsubDownloads();
      unsubExtensions();
      unsubFind();
      unsubPrefill();
    };
  }, []);

  const reportViewportBounds = useCallback(() => {
    const element = viewportRef.current;
    const api = window.zentraAPI;
    if (!element || !api) {
      return;
    }
    const rect = element.getBoundingClientRect();
    void api.tabs.setViewportBounds({
      x: Math.max(0, Math.round(rect.left)),
      y: Math.max(0, Math.round(rect.top)),
      width: Math.max(0, Math.round(rect.width)),
      height: Math.max(0, Math.round(rect.height)),
    });
  }, []);

  // Keep native WebContentsView bounds synced with #browser-viewport on resize,
  // drawer/panel toggles, density changes, find bar, and notice bar appearance.
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) {
      return;
    }
    reportViewportBounds();
    const rafId = window.requestAnimationFrame(reportViewportBounds);
    const observer = new ResizeObserver(() => {
      reportViewportBounds();
    });
    observer.observe(element);
    window.addEventListener('resize', reportViewportBounds);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', reportViewportBounds);
    };
  }, [
    activeDrawer,
    isAiPanelOpen,
    isFindOpen,
    notice,
    settings?.density,
    reportViewportBounds,
  ]);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = window.setTimeout(() => {
      setNotice(null);
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleCloseFind = useCallback(() => {
    setIsFindOpen(false);
    setFindResult(null);
    if (activeTab) {
      void window.zentraAPI?.tabs.stopFindInPage(activeTab.id);
    }
  }, [activeTab]);

  const handleRunFind = useCallback(
    (query: string, options?: { forward?: boolean; findNext?: boolean }) => {
      if (!activeTab || activeTab.internalPage !== null) {
        return;
      }
      if (!query.trim()) {
        setFindResult(null);
        void window.zentraAPI?.tabs.stopFindInPage(activeTab.id);
        return;
      }
      void window.zentraAPI?.tabs.findInPage(activeTab.id, query, options);
    },
    [activeTab],
  );

  const handleNavigate = useCallback(
    (input: string) => {
      const api = window.zentraAPI;
      if (!api || !activeTab) {
        return;
      }
      void api.tabs.navigate(activeTab.id, input).then((result) => {
        if (!result.ok && result.error) {
          setNotice(result.error);
        }
      });
    },
    [activeTab],
  );

  useEffect(() => {
    const api = window.zentraAPI;
    if (!api || !activeTab || activeTab.internalPage !== null) {
      setCurrentBookmark(null);
      return;
    }
    let isMounted = true;
    api.bookmarks
      .findByUrl(activeTab.url)
      .then((item) => {
        if (isMounted) {
          setCurrentBookmark(item);
        }
      })
      .catch(() => {
        if (isMounted) {
          setCurrentBookmark(null);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [activeTab?.url, activeTab?.internalPage, bookmarksRevision]);

  useEffect(() => {
    if (activeTab && activeTab.internalPage === null) {
      setHistoryRevision((rev) => rev + 1);
    }
  }, [activeTab?.url, activeTab?.title, activeTab?.internalPage]);

  const handleUpdateSettings = useCallback(
    async (patch: AppSettingsUpdate): Promise<boolean> => {
      const api = window.zentraAPI;
      if (!api) {
        return false;
      }
      const result = await api.settings.update(patch);
      if (!result.ok) {
        setNotice(result.error);
        return false;
      }
      setSettings(result.data);
      return true;
    },
    [],
  );

  const handleChooseDownloadDir = useCallback(() => {
    void window.zentraAPI?.settings.chooseDownloadDir().then((result) => {
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      if (result.data) {
        setSettings(result.data);
        setNotice(`Download folder updated to ${result.data.downloadDir}`);
      }
    });
  }, []);

  const handleToggleBookmark = useCallback(() => {
    const api = window.zentraAPI;
    if (!api || !activeTab || activeTab.internalPage !== null) {
      return;
    }
    if (currentBookmark) {
      void api.bookmarks.remove(currentBookmark.id).then(() => {
        setCurrentBookmark(null);
        setBookmarksRevision((rev) => rev + 1);
        setNotice(`Removed "${currentBookmark.title}" from Bookmarks.`);
      });
      return;
    }
    void api.bookmarks
      .add({
        title: activeTab.title,
        url: activeTab.url,
        favicon: activeTab.favicon,
        folder: 'General',
      })
      .then((result) => {
        if (!result.ok) {
          setNotice(result.error);
          return;
        }
        setCurrentBookmark(result.data);
        setBookmarksRevision((rev) => rev + 1);
        setNotice(`Saved "${result.data.title}" to Bookmarks.`);
      });
  }, [activeTab, currentBookmark]);

  const handleOpenPrivateWindow = useCallback(() => {
    void window.zentraAPI?.window.openPrivate();
  }, []);

  const handleOpenNewTabUrl = useCallback((url: string) => {
    void window.zentraAPI?.tabs.create(url).then((result) => {
      if (!result.ok && result.error) {
        setNotice(result.error);
      }
    });
  }, []);

  const handleBookmarksChanged = useCallback(() => {
    setBookmarksRevision((rev) => rev + 1);
  }, []);

  const handleCreateTab = useCallback(() => {
    void window.zentraAPI?.tabs.create();
  }, []);

  const handleCloseTab = useCallback((tabId: string) => {
    void window.zentraAPI?.tabs.close(tabId);
  }, []);

  const handleActivateTab = useCallback((tabId: string) => {
    void window.zentraAPI?.tabs.activate(tabId);
  }, []);

  const handleGoBack = useCallback(() => {
    if (activeTab) {
      void window.zentraAPI?.tabs.goBack(activeTab.id);
    }
  }, [activeTab]);

  const handleGoForward = useCallback(() => {
    if (activeTab) {
      void window.zentraAPI?.tabs.goForward(activeTab.id);
    }
  }, [activeTab]);

  const handleReload = useCallback(() => {
    if (activeTab) {
      void window.zentraAPI?.tabs.reload(activeTab.id);
    }
  }, [activeTab]);

  const handleStop = useCallback(() => {
    if (activeTab) {
      void window.zentraAPI?.tabs.stop(activeTab.id);
    }
  }, [activeTab]);

  const handleGoHome = useCallback(() => {
    if (activeTab) {
      void window.zentraAPI?.tabs.goHome(activeTab.id);
    }
  }, [activeTab]);

  const handleResetZoom = useCallback(() => {
    if (activeTab) {
      void window.zentraAPI?.tabs.setZoom(activeTab.id, 'reset');
    }
  }, [activeTab]);

  const handleClearPrefillSelection = useCallback(() => {
    setPrefillSelection(null);
  }, []);

  // Standard keyboard shortcuts for browser UI shell.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (event.ctrlKey && event.shiftKey && !event.altKey && key === 'n') {
        event.preventDefault();
        handleOpenPrivateWindow();
      } else if (
        event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        key === 't'
      ) {
        event.preventDefault();
        handleCreateTab();
      } else if (
        event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        key === 'w' &&
        activeTab
      ) {
        event.preventDefault();
        handleCloseTab(activeTab.id);
      } else if (event.ctrlKey && !event.altKey && key === 'l') {
        event.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
      } else if (
        event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        key === 'f'
      ) {
        if (activeTab && activeTab.internalPage === null) {
          event.preventDefault();
          setIsFindOpen(true);
          window.setTimeout(() => {
            findInputRef.current?.focus();
            findInputRef.current?.select();
          }, 0);
        }
      } else if (
        event.ctrlKey &&
        !event.altKey &&
        (key === '=' || key === '+')
      ) {
        if (activeTab && activeTab.internalPage === null) {
          event.preventDefault();
          void window.zentraAPI?.tabs.setZoom(activeTab.id, 'in');
        }
      } else if (event.ctrlKey && !event.altKey && key === '-') {
        if (activeTab && activeTab.internalPage === null) {
          event.preventDefault();
          void window.zentraAPI?.tabs.setZoom(activeTab.id, 'out');
        }
      } else if (event.ctrlKey && !event.altKey && key === '0') {
        if (activeTab && activeTab.internalPage === null) {
          event.preventDefault();
          handleResetZoom();
        }
      } else if (
        (event.ctrlKey && !event.altKey && key === 'r') ||
        event.key === 'F5'
      ) {
        event.preventDefault();
        handleReload();
      } else if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault();
        handleGoBack();
      } else if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault();
        handleGoForward();
      } else if (
        event.ctrlKey &&
        event.key === 'Tab' &&
        tabsSnapshot &&
        tabsSnapshot.tabs.length > 1
      ) {
        event.preventDefault();
        const idx = tabsSnapshot.tabs.findIndex(
          (tab) => tab.id === tabsSnapshot.activeTabId,
        );
        const delta = event.shiftKey ? -1 : 1;
        const nextIdx =
          (idx + delta + tabsSnapshot.tabs.length) % tabsSnapshot.tabs.length;
        handleActivateTab(tabsSnapshot.tabs[nextIdx].id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    tabsSnapshot,
    handleCreateTab,
    handleOpenPrivateWindow,
    handleCloseTab,
    handleReload,
    handleGoBack,
    handleGoForward,
    handleActivateTab,
    handleResetZoom,
  ]);

  const handleSelectDrawer = useCallback((section: DrawerSection) => {
    setActiveDrawer((current) => (current === section ? null : section));
  }, []);

  const handleToggleDrawerFromTabbar = useCallback(() => {
    setActiveDrawer((current) => (current ? null : 'settings'));
  }, []);

  const handleMinimize = useCallback(() => {
    void window.zentraAPI?.window.minimize();
  }, []);

  const handleToggleMaximize = useCallback(() => {
    void window.zentraAPI?.window.toggleMaximize().then((value) => {
      setIsMaximized(value);
    });
  }, []);

  const handleClose = useCallback(() => {
    void window.zentraAPI?.window.close();
  }, []);

  const currentInternalPage = activeTab ? activeTab.internalPage : 'home';
  const findMatchesText =
    findQuery.trim() && findResult && findResult.tabId === activeTab?.id
      ? findResult.matches > 0
        ? `${findResult.activeMatchOrdinal} / ${findResult.matches}`
        : '0 / 0'
      : '';

  return (
    <div
      className="app-shell"
      data-private={isPrivateWindow ? 'true' : undefined}
    >
      <TabBar
        tabs={tabsSnapshot?.tabs ?? []}
        activeTabId={tabsSnapshot?.activeTabId ?? ''}
        isPrivateWindow={isPrivateWindow}
        isMaximized={isMaximized}
        isDrawerOpen={activeDrawer !== null}
        onToggleDrawer={handleToggleDrawerFromTabbar}
        onActivateTab={handleActivateTab}
        onCreateTab={handleCreateTab}
        onCloseTab={handleCloseTab}
        onMinimize={handleMinimize}
        onToggleMaximize={handleToggleMaximize}
        onClose={handleClose}
      />

      <AddressBar
        activeTab={activeTab}
        isAiPanelOpen={isAiPanelOpen}
        isBookmarked={currentBookmark !== null}
        inputRef={addressInputRef}
        onNavigate={handleNavigate}
        onGoBack={handleGoBack}
        onGoForward={handleGoForward}
        onReload={handleReload}
        onStop={handleStop}
        onGoHome={handleGoHome}
        onResetZoom={handleResetZoom}
        onToggleBookmark={handleToggleBookmark}
        onToggleAiPanel={() => setIsAiPanelOpen((open) => !open)}
      />

      {isFindOpen && activeTab && activeTab.internalPage === null && (
        <div className="find-banner" role="search" aria-label="Find in page">
          <Search size={13} className="panel-search-icon" aria-hidden="true" />
          <input
            ref={findInputRef}
            type="text"
            className="find-input"
            value={findQuery}
            onChange={(event) => {
              const next = event.target.value;
              setFindQuery(next);
              handleRunFind(next, { forward: true, findNext: false });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleRunFind(findQuery, {
                  forward: !event.shiftKey,
                  findNext: true,
                });
              } else if (event.key === 'Escape') {
                event.preventDefault();
                handleCloseFind();
              }
            }}
            placeholder="Find in page..."
            aria-label="Find in page"
          />
          {findMatchesText && (
            <span className="find-count">{findMatchesText}</span>
          )}
          <button
            type="button"
            className="panel-item-btn"
            aria-label="Previous match"
            onClick={() =>
              handleRunFind(findQuery, { forward: false, findNext: true })
            }
          >
            <ChevronUp size={14} />
          </button>
          <button
            type="button"
            className="panel-item-btn"
            aria-label="Next match"
            onClick={() =>
              handleRunFind(findQuery, { forward: true, findNext: true })
            }
          >
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            className="panel-item-btn"
            aria-label="Close find bar"
            onClick={handleCloseFind}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {notice && (
        <div className="notice-banner" role="status" aria-live="polite">
          <Info size={14} className="status-toast-icon" />
          <span className="notice-banner-text">{notice}</span>
          <button
            type="button"
            className="status-toast-close"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <div className="workspace">
        <LeftRail
          activeDrawer={activeDrawer}
          activeDownloadCount={activeDownloadCount}
          onSelectDrawer={handleSelectDrawer}
        />

        {activeDrawer && (
          <SideDrawer
            section={activeDrawer}
            settings={settings}
            appInfo={appInfo}
            activeTab={activeTab}
            isPrivateWindow={isPrivateWindow}
            adBlockStatus={adBlockStatus}
            downloads={downloads}
            bookmarksRefreshKey={bookmarksRevision}
            historyRefreshKey={historyRevision}
            onUpdateSettings={handleUpdateSettings}
            onChooseDownloadDir={handleChooseDownloadDir}
            onNavigate={handleNavigate}
            onOpenNewTab={handleOpenNewTabUrl}
            onOpenPrivateWindow={handleOpenPrivateWindow}
            onAdBlockStatusChange={setAdBlockStatus}
            onNotice={setNotice}
            onBookmarksChanged={handleBookmarksChanged}
            onClose={() => setActiveDrawer(null)}
          />
        )}

        <div
          id="browser-viewport"
          ref={viewportRef}
          className="browser-viewport"
        >
          {currentInternalPage === 'home' && (
            <HomePage
              isPrivateWindow={isPrivateWindow}
              adBlockStatus={adBlockStatus}
              settings={settings}
              onNavigate={handleNavigate}
              onNotice={setNotice}
              onOpenPrivateWindow={handleOpenPrivateWindow}
              onOpenShieldDrawer={() => setActiveDrawer('shield')}
              onOpenSettingsDrawer={() => setActiveDrawer('settings')}
            />
          )}

          {currentInternalPage === 'orbital-lab' && (
            <OrbitalLabPage
              extensions={extensions}
              adBlockStatus={adBlockStatus}
              onGoHome={handleGoHome}
              onOpenShieldDrawer={() => setActiveDrawer('shield')}
              onExtensionsChange={setExtensions}
              onNotice={setNotice}
            />
          )}

          {currentInternalPage === 'deep-archive' && (
            <DeepArchivePage
              refreshKey={bookmarksRevision}
              onNavigate={handleNavigate}
              onOpenNewTab={handleOpenNewTabUrl}
              onGoHome={handleGoHome}
              onBookmarksChanged={handleBookmarksChanged}
            />
          )}

          {activeTab &&
            activeTab.internalPage === null &&
            activeTab.errorMessage && (
              <div className="page-error-view">
                <div className="page-error-card">
                  <AlertTriangle size={28} className="page-error-icon" />
                  <h2>Could not load page</h2>
                  <p className="page-error-url">{activeTab.url}</p>
                  <p className="page-error-detail">{activeTab.errorMessage}</p>
                  <div className="page-error-actions">
                    <button
                      type="button"
                      className="page-error-btn primary"
                      onClick={handleReload}
                    >
                      <RotateCw size={14} />
                      Try again
                    </button>
                    <button
                      type="button"
                      className="page-error-btn"
                      onClick={handleGoHome}
                    >
                      <Home size={14} />
                      Back to Zentra Home
                    </button>
                  </div>
                </div>
              </div>
            )}
        </div>

        {isAiPanelOpen && (
          <AIAssistantPanel
            activeTab={activeTab}
            isPrivateWindow={isPrivateWindow}
            prefillSelection={prefillSelection}
            onClearPrefillSelection={handleClearPrefillSelection}
            onNotice={setNotice}
            onClose={() => setIsAiPanelOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
