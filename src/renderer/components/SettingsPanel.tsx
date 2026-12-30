import { type FormEvent, useEffect, useState } from 'react';
import {
  Check,
  Database,
  FolderOpen,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  AccentPresetId,
  AppInfo,
  AppSettings,
  AppSettingsUpdate,
  QuickLinkConfig,
  SearchEngineId,
  ShortcutStatus,
  ShortcutTarget,
  UiDensity,
} from '../../shared/types';
import { SEARCH_ENGINES } from '../../shared/urlUtils';

interface SettingsPanelProps {
  settings: AppSettings | null;
  appInfo: AppInfo | null;
  isPrivateWindow: boolean;
  onUpdateSettings: (patch: AppSettingsUpdate) => Promise<boolean>;
  onChooseDownloadDir: () => void;
  onNotice: (message: string) => void;
}

const ACCENT_PRESETS: Array<{
  id: AccentPresetId;
  label: string;
  hex: string;
}> = [
  { id: 'orbital-blue', label: 'Orbital Blue', hex: '#1a8cff' },
  { id: 'cyan', label: 'Cyan', hex: '#06b6d4' },
  { id: 'emerald', label: 'Emerald', hex: '#10b981' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'rose', label: 'Rose', hex: '#f43f5e' },
  { id: 'violet', label: 'Violet', hex: '#8b5cf6' },
];

const DENSITY_OPTIONS: Array<{ id: UiDensity; label: string }> = [
  { id: 'compact', label: 'Compact' },
  { id: 'comfortable', label: 'Default' },
  { id: 'spacious', label: 'Spacious' },
];

export function SettingsPanel({
  settings,
  appInfo,
  isPrivateWindow,
  onUpdateSettings,
  onChooseDownloadDir,
  onNotice,
}: SettingsPanelProps) {
  const [draftLinks, setDraftLinks] = useState<QuickLinkConfig[]>([]);
  const [linksSaved, setLinksSaved] = useState(false);
  const [shortcutStatus, setShortcutStatus] = useState<ShortcutStatus | null>(
    null,
  );

  useEffect(() => {
    if (settings) {
      setDraftLinks(settings.quickLinks.map((item) => ({ ...item })));
    }
  }, [settings]);

  useEffect(() => {
    let isMounted = true;
    window.zentraAPI?.settings
      .getShortcutStatus()
      .then((status) => {
        if (isMounted) {
          setShortcutStatus(status);
        }
      })
      .catch(() => {
        // Ignore transient startup IPC errors
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleCreateShortcut = async (target: ShortcutTarget) => {
    const result = await window.zentraAPI?.settings.createShortcut(target);
    if (!result) {
      return;
    }
    if (!result.ok) {
      onNotice(result.error);
      return;
    }
    setShortcutStatus(result.data);
    onNotice(
      target === 'desktop'
        ? 'Created Desktop shortcut for Zentra.'
        : 'Created Start Menu / App Menu shortcut for Zentra.',
    );
  };

  const handleRemoveShortcut = async (target: ShortcutTarget) => {
    const result = await window.zentraAPI?.settings.removeShortcut(target);
    if (!result) {
      return;
    }
    if (!result.ok) {
      onNotice(result.error);
      return;
    }
    setShortcutStatus(result.data);
    onNotice(
      target === 'desktop'
        ? 'Removed Desktop shortcut.'
        : 'Removed Start Menu / App Menu shortcut.',
    );
  };

  const handleSaveLinks = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ok = await onUpdateSettings({ quickLinks: draftLinks });
    if (ok) {
      setLinksSaved(true);
      onNotice('Saved Speed Dial shortcuts.');
      window.setTimeout(() => setLinksSaved(false), 1800);
    }
  };

  const handleBackupDatabase = async () => {
    const result = await window.zentraAPI?.settings.backupDatabase();
    if (!result) {
      return;
    }
    if (!result.ok) {
      onNotice(result.error);
      return;
    }
    if (result.data) {
      onNotice(`Database backed up to ${result.data.path}`);
    }
  };

  if (!settings) {
    return (
      <div className="drawer-card">
        <p>Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="panel-stack">
      <div className="drawer-card">
        <h3>Appearance</h3>
        <div className="theme-selector" role="group" aria-label="Theme">
          <button
            type="button"
            className={`theme-option${settings.theme === 'dark' ? ' active' : ''}`}
            onClick={() => void onUpdateSettings({ theme: 'dark' })}
            aria-pressed={settings.theme === 'dark'}
          >
            <Moon size={14} />
            Dark Orbital
          </button>
          <button
            type="button"
            className={`theme-option${settings.theme === 'light' ? ' active' : ''}`}
            onClick={() => void onUpdateSettings({ theme: 'light' })}
            aria-pressed={settings.theme === 'light'}
          >
            <Sun size={14} />
            Light
          </button>
        </div>

        <div className="setting-label">Accent Color</div>
        <div className="accent-swatches" role="group" aria-label="Accent color">
          {ACCENT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`accent-swatch${settings.accent === preset.id ? ' active' : ''}`}
              style={{ backgroundColor: preset.hex }}
              title={preset.label}
              aria-label={preset.label}
              aria-pressed={settings.accent === preset.id}
              onClick={() => void onUpdateSettings({ accent: preset.id })}
            >
              {settings.accent === preset.id && (
                <Check size={12} color="#fff" />
              )}
            </button>
          ))}
        </div>
        {isPrivateWindow && (
          <p style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
            Private windows always keep a violet indicator accent.
          </p>
        )}

        <div className="setting-label">UI Density</div>
        <div className="density-selector" role="group" aria-label="UI density">
          {DENSITY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`density-option${settings.density === opt.id ? ' active' : ''}`}
              aria-pressed={settings.density === opt.id}
              onClick={() => void onUpdateSettings({ density: opt.id })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="drawer-card">
        <h3>Search Engine</h3>
        <select
          className="panel-select"
          value={settings.searchEngine}
          onChange={(event) =>
            void onUpdateSettings({
              searchEngine: event.target.value as SearchEngineId,
            })
          }
          aria-label="Default search engine"
        >
          {Object.values(SEARCH_ENGINES).map((engine) => (
            <option key={engine.id} value={engine.id}>
              {engine.label}
            </option>
          ))}
        </select>
      </div>

      <div className="drawer-card">
        <h3>Downloads</h3>
        <p className="download-dir-text" title={settings.downloadDir}>
          {settings.downloadDir}
        </p>
        <button
          type="button"
          className="panel-btn"
          onClick={onChooseDownloadDir}
        >
          <FolderOpen size={12} />
          Choose folder
        </button>
        <label className="setting-checkbox">
          <input
            type="checkbox"
            checked={settings.askBeforeDownload}
            onChange={(event) =>
              void onUpdateSettings({ askBeforeDownload: event.target.checked })
            }
          />
          <span>Ask where to save each file</span>
        </label>
      </div>

      <div className="drawer-card">
        <h3>Home Speed Dial</h3>
        <form
          className="speed-dial-form"
          onSubmit={(event) => void handleSaveLinks(event)}
        >
          {draftLinks
            .filter((link) => link.id === 'astro-research')
            .map((link) => (
              <div key={link.id} className="speed-dial-slot">
                <input
                  type="text"
                  className="panel-input"
                  value={link.title}
                  onChange={(event) => {
                    setDraftLinks(
                      draftLinks.map((item) =>
                        item.id === link.id
                          ? { ...item, title: event.target.value }
                          : item,
                      ),
                    );
                  }}
                  placeholder="Shortcut title"
                  aria-label="Astro Research shortcut title"
                />
                <input
                  type="text"
                  className="panel-input"
                  value={link.url}
                  onChange={(event) => {
                    setDraftLinks(
                      draftLinks.map((item) =>
                        item.id === link.id
                          ? { ...item, url: event.target.value }
                          : item,
                      ),
                    );
                  }}
                  placeholder="https://example.com"
                  aria-label="Astro Research shortcut URL"
                />
              </div>
            ))}
          <button type="submit" className="panel-btn primary">
            <Check size={13} />
            {linksSaved ? 'Saved' : 'Save shortcut'}
          </button>
        </form>
        <p style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
          Orbital Lab opens Extensions, Deep Archive opens Favorites, and Tor
          Travel opens Private Mode.
        </p>
      </div>

      <div className="drawer-card">
        <h3>App Shortcuts</h3>
        <p>Create or remove Zentra launcher icons on your system.</p>
        {!shortcutStatus ? (
          <p style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Checking shortcut status...
          </p>
        ) : !shortcutStatus.supported ? (
          <p style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Shortcuts are not supported on {shortcutStatus.platform}.
          </p>
        ) : (
          <div className="shortcut-list">
            <div className="shortcut-row">
              <div className="shortcut-info">
                <span className="shortcut-name">
                  <Monitor size={12} />
                  Desktop Icon
                </span>
                <span className="shortcut-state">
                  {shortcutStatus.desktopExists ? 'Created' : 'Not created'}
                </span>
              </div>
              <div className="panel-actions-row">
                <button
                  type="button"
                  className={`panel-btn${shortcutStatus.desktopExists ? '' : ' primary'}`}
                  onClick={() => void handleCreateShortcut('desktop')}
                >
                  {shortcutStatus.desktopExists ? 'Update' : 'Create'}
                </button>
                {shortcutStatus.desktopExists && (
                  <button
                    type="button"
                    className="panel-item-btn danger"
                    title="Remove Desktop shortcut"
                    aria-label="Remove Desktop shortcut"
                    onClick={() => void handleRemoveShortcut('desktop')}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>

            <div className="shortcut-row">
              <div className="shortcut-info">
                <span className="shortcut-name">
                  <Monitor size={12} />
                  {shortcutStatus.platform === 'win32'
                    ? 'Start Menu'
                    : 'Application Menu'}
                </span>
                <span className="shortcut-state">
                  {shortcutStatus.startMenuExists ? 'Created' : 'Not created'}
                </span>
              </div>
              <div className="panel-actions-row">
                <button
                  type="button"
                  className={`panel-btn${shortcutStatus.startMenuExists ? '' : ' primary'}`}
                  onClick={() => void handleCreateShortcut('start-menu')}
                >
                  {shortcutStatus.startMenuExists ? 'Update' : 'Create'}
                </button>
                {shortcutStatus.startMenuExists && (
                  <button
                    type="button"
                    className="panel-item-btn danger"
                    title="Remove Start Menu shortcut"
                    aria-label="Remove Start Menu shortcut"
                    onClick={() => void handleRemoveShortcut('start-menu')}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>

            {!shortcutStatus.isPackaged && (
              <p style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                Running in dev mode — create shortcuts from the installed Zentra
                app for a standalone launcher icon.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="drawer-card">
        <h3>Data &amp; Backup</h3>
        <p>
          Create a standalone copy of your local SQLite database (Bookmarks,
          History, Settings).
        </p>
        <button
          type="button"
          className="panel-btn"
          onClick={() => void handleBackupDatabase()}
        >
          <Database size={13} />
          Backup Database...
        </button>
      </div>

      <div className="drawer-card">
        <h3>About Zentra</h3>
        {appInfo ? (
          <div className="info-grid">
            <span className="info-label">Version</span>
            <span className="info-value">v{appInfo.version}</span>
            <span className="info-label">Electron</span>
            <span className="info-value">{appInfo.electron}</span>
            <span className="info-label">Chromium</span>
            <span className="info-value">{appInfo.chromium}</span>
            <span className="info-label">Node.js</span>
            <span className="info-value">{appInfo.node}</span>
            <span className="info-label">Platform</span>
            <span className="info-value">
              {appInfo.platform} ({appInfo.arch})
            </span>
            <span className="info-label">node:sqlite</span>
            <span className="info-value">
              {appInfo.hasNodeSqlite ? 'Available' : 'Unavailable'}
            </span>
          </div>
        ) : (
          <p>Loading runtime details...</p>
        )}
      </div>
    </div>
  );
}
