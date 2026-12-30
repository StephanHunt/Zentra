import { useState } from 'react';
import {
  Copy,
  EyeOff,
  Globe,
  Loader2,
  Minus,
  PanelLeft,
  Plus,
  Square,
  X,
} from 'lucide-react';
import type { TabState } from '../../shared/types';
import { ZentraLogo } from './ZentraLogo';

interface TabBarProps {
  tabs: TabState[];
  activeTabId: string;
  isPrivateWindow: boolean;
  isMaximized: boolean;
  isDrawerOpen: boolean;
  onToggleDrawer: () => void;
  onActivateTab: (tabId: string) => void;
  onCreateTab: () => void;
  onCloseTab: (tabId: string) => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

function TabIcon({ tab }: { tab: TabState }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (tab.isLoading) {
    return <Loader2 size={13} className="tab-spinner" aria-hidden="true" />;
  }
  if (tab.isHome) {
    return <span className="tab-dot" aria-hidden="true" />;
  }
  if (tab.favicon && tab.favicon !== failedSrc) {
    return (
      <img
        src={tab.favicon}
        alt=""
        width={14}
        height={14}
        className="tab-favicon"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(tab.favicon)}
      />
    );
  }
  return <Globe size={13} className="tab-globe" aria-hidden="true" />;
}

export function TabBar({
  tabs,
  activeTabId,
  isPrivateWindow,
  isMaximized,
  isDrawerOpen,
  onToggleDrawer,
  onActivateTab,
  onCreateTab,
  onCloseTab,
  onMinimize,
  onToggleMaximize,
  onClose,
}: TabBarProps) {
  return (
    <header className="tabbar">
      <div className="tabbar-left">
        <button
          type="button"
          className={`icon-btn${isDrawerOpen ? ' active' : ''}`}
          onClick={onToggleDrawer}
          title={isDrawerOpen ? 'Hide side panel' : 'Show side panel'}
          aria-label="Toggle side panel"
        >
          <PanelLeft size={16} />
        </button>
        <div
          className="icon-btn"
          aria-hidden="true"
          title={isPrivateWindow ? 'Zentra Private' : 'Zentra'}
          style={{ cursor: 'default' }}
        >
          <ZentraLogo size={19} />
        </div>
        {isPrivateWindow && (
          <span
            className="private-badge"
            title="Isolated in-memory Private Window"
          >
            <EyeOff size={11} />
            PRIVATE
          </span>
        )}
      </div>

      <div className="tabbar-tabs" role="tablist" aria-label="Browser tabs">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              className={`tab-item${isActive ? ' active' : ''}`}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              title={`${tab.title} (${tab.url})`}
              onClick={() => onActivateTab(tab.id)}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onActivateTab(tab.id);
                }
              }}
            >
              <TabIcon tab={tab} />
              <span className="tab-title">{tab.title}</span>
              <button
                type="button"
                className="tab-close"
                aria-label={`Close ${tab.title}`}
                title="Close tab (Ctrl+W)"
                onClick={(event) => {
                  event.stopPropagation();
                  onCloseTab(tab.id);
                }}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          className="tab-add-btn"
          onClick={onCreateTab}
          title="New tab (Ctrl+T)"
          aria-label="New tab"
        >
          <Plus size={15} />
        </button>
      </div>

      <div className="window-controls" aria-label="Window controls">
        <button
          type="button"
          className="window-btn"
          onClick={onMinimize}
          title="Minimize"
          aria-label="Minimize window"
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          className="window-btn"
          onClick={onToggleMaximize}
          title={isMaximized ? 'Restore' : 'Maximize'}
          aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
        >
          {isMaximized ? <Copy size={13} /> : <Square size={12.5} />}
        </button>
        <button
          type="button"
          className="window-btn close"
          onClick={onClose}
          title="Close"
          aria-label="Close window"
        >
          <X size={15} />
        </button>
      </div>
    </header>
  );
}
