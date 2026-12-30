import {
  Clock,
  Compass,
  Download,
  EyeOff,
  Settings,
  Shield,
  Star,
  X,
} from 'lucide-react';
import type {
  AdBlockStatus,
  AppInfo,
  AppSettings,
  AppSettingsUpdate,
  DownloadRecord,
  DrawerSection,
  TabState,
} from '../../shared/types';
import { BookmarksPanel } from './BookmarksPanel';
import { DownloadsPanel } from './DownloadsPanel';
import { HistoryPanel } from './HistoryPanel';
import { SettingsPanel } from './SettingsPanel';
import { ShieldPanel } from './ShieldPanel';

interface SideDrawerProps {
  section: DrawerSection;
  settings: AppSettings | null;
  appInfo: AppInfo | null;
  activeTab: TabState | null;
  isPrivateWindow: boolean;
  adBlockStatus: AdBlockStatus | null;
  downloads: DownloadRecord[];
  bookmarksRefreshKey: number;
  historyRefreshKey: number;
  onUpdateSettings: (patch: AppSettingsUpdate) => Promise<boolean>;
  onChooseDownloadDir: () => void;
  onNavigate: (url: string) => void;
  onOpenNewTab: (url: string) => void;
  onOpenPrivateWindow: () => void;
  onAdBlockStatusChange: (status: AdBlockStatus) => void;
  onNotice: (message: string) => void;
  onBookmarksChanged: () => void;
  onClose: () => void;
}

const SECTION_META: Record<
  DrawerSection,
  { title: string; icon: typeof Star }
> = {
  bookmarks: { title: 'Bookmarks', icon: Star },
  history: { title: 'History', icon: Clock },
  downloads: { title: 'Downloads', icon: Download },
  private: { title: 'Private Mode', icon: EyeOff },
  shield: { title: 'Privacy Shield', icon: Shield },
  settings: { title: 'Settings', icon: Settings },
};

export function SideDrawer({
  section,
  settings,
  appInfo,
  activeTab,
  isPrivateWindow,
  adBlockStatus,
  downloads,
  bookmarksRefreshKey,
  historyRefreshKey,
  onUpdateSettings,
  onChooseDownloadDir,
  onNavigate,
  onOpenNewTab,
  onOpenPrivateWindow,
  onAdBlockStatusChange,
  onNotice,
  onBookmarksChanged,
  onClose,
}: SideDrawerProps) {
  const { title, icon: HeaderIcon } = SECTION_META[section];

  return (
    <aside className="side-drawer" aria-label={title}>
      <div className="drawer-header">
        <span className="drawer-title">
          <HeaderIcon size={14} style={{ color: 'var(--accent)' }} />
          {title}
        </span>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          title="Close panel"
          aria-label={`Close ${title} panel`}
        >
          <X size={15} />
        </button>
      </div>

      <div className="drawer-body">
        {section === 'settings' && (
          <SettingsPanel
            settings={settings}
            appInfo={appInfo}
            isPrivateWindow={isPrivateWindow}
            onUpdateSettings={onUpdateSettings}
            onChooseDownloadDir={onChooseDownloadDir}
            onNotice={onNotice}
          />
        )}

        {section === 'bookmarks' && (
          <BookmarksPanel
            activeTab={activeTab}
            refreshKey={bookmarksRefreshKey}
            onNavigate={onNavigate}
            onOpenNewTab={onOpenNewTab}
            onNotice={onNotice}
            onBookmarksChanged={onBookmarksChanged}
          />
        )}

        {section === 'history' && (
          <HistoryPanel
            isPrivateWindow={isPrivateWindow}
            refreshKey={historyRefreshKey}
            onNavigate={onNavigate}
            onOpenNewTab={onOpenNewTab}
            onNotice={onNotice}
          />
        )}

        {section === 'downloads' && (
          <DownloadsPanel
            downloads={downloads}
            isPrivateWindow={isPrivateWindow}
            settings={settings}
            onChooseDownloadDir={onChooseDownloadDir}
            onNotice={onNotice}
          />
        )}

        {section === 'shield' && (
          <ShieldPanel
            status={adBlockStatus}
            activeTab={activeTab}
            onStatusChange={onAdBlockStatusChange}
            onNotice={onNotice}
          />
        )}

        {section === 'private' && (
          <>
            <div className="drawer-card">
              {isPrivateWindow && (
                <span className="milestone-pill private-pill">
                  Active Private Window
                </span>
              )}
              <h3>Tor Travel — Private Session</h3>
              <p>
                Opens an isolated in-memory Electron Session separate from your
                normal cookies, cache, storage, and history. Closing a private
                window wipes its session data.
              </p>
              <button
                type="button"
                className="panel-btn primary"
                onClick={onOpenPrivateWindow}
              >
                <Compass size={14} />
                Open Private Window (Ctrl+Shift+N)
              </button>
            </div>
            <div className="notice-box">
              Private Browsing keeps browsing data out of your normal Zentra
              profile, but it does not hide your activity from websites, your
              ISP, local networks, or DNS providers, and does not guarantee
              anonymity.
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
