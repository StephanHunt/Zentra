import { type FormEvent, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AdBlockStatus, TabState } from '../../shared/types';
import { getDisplayHost } from '../../shared/urlUtils';

interface ShieldPanelProps {
  status: AdBlockStatus | null;
  activeTab: TabState | null;
  onStatusChange: (status: AdBlockStatus) => void;
  onNotice: (message: string) => void;
}

function isAllowlistedHost(host: string, allowlist: string[]): boolean {
  const lower = host.toLowerCase();
  return allowlist.some(
    (entry) => lower === entry || lower.endsWith(`.${entry}`),
  );
}

export function ShieldPanel({
  status,
  activeTab,
  onStatusChange,
  onNotice,
}: ShieldPanelProps) {
  const [hostInput, setHostInput] = useState('');
  const [allowError, setAllowError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  if (!status) {
    return (
      <div className="drawer-card">
        <p>Loading Privacy Shield status...</p>
      </div>
    );
  }

  const currentHost =
    activeTab && !activeTab.isHome && /^https?:\/\//i.test(activeTab.url)
      ? getDisplayHost(activeTab.url).toLowerCase()
      : null;
  const currentHostAllowlisted = currentHost
    ? isAllowlistedHost(currentHost, status.allowlist)
    : false;

  const handleToggleEnabled = async () => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const next = await api.adblock.setEnabled(!status.enabled);
    onStatusChange(next);
  };

  const handleToggleCurrentSite = async () => {
    const api = window.zentraAPI;
    if (!api || !currentHost) {
      return;
    }
    if (currentHostAllowlisted) {
      const next = await api.adblock.removeAllowlist(currentHost);
      onStatusChange(next);
      onNotice(`Shield resumed for ${currentHost}.`);
    } else {
      const result = await api.adblock.addAllowlist(currentHost);
      if (!result.ok) {
        onNotice(result.error);
        return;
      }
      onStatusChange(result.data);
      onNotice(`Added ${currentHost} to Shield allowlist.`);
    }
  };

  const handleAddAllowlist = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAllowError(null);
    const api = window.zentraAPI;
    if (!api || !hostInput.trim()) {
      return;
    }
    const result = await api.adblock.addAllowlist(hostInput.trim());
    if (!result.ok) {
      setAllowError(result.error);
      return;
    }
    setHostInput('');
    onStatusChange(result.data);
  };

  const handleRemoveAllowlist = async (host: string) => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const next = await api.adblock.removeAllowlist(host);
    onStatusChange(next);
  };

  const handleUpdateList = async () => {
    const api = window.zentraAPI;
    if (!api || isUpdating) {
      return;
    }
    setIsUpdating(true);
    try {
      const result = await api.adblock.updateFilterList();
      if (!result.ok) {
        onNotice(`Filter list update failed: ${result.error}`);
        return;
      }
      onStatusChange(result.data);
      onNotice("Updated Peter Lowe's Ad & Tracking Server List.");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="panel-stack">
      <div className="drawer-card">
        <div className="shield-toggle-row">
          <div className="shield-toggle-label">
            {status.enabled ? (
              <ShieldCheck size={18} style={{ color: 'var(--accent)' }} />
            ) : (
              <ShieldAlert size={18} style={{ color: 'var(--text-muted)' }} />
            )}
            <div>
              <div className="shield-toggle-title">
                {status.enabled ? 'Shield Active' : 'Shield Paused'}
              </div>
              <div className="shield-toggle-sub">
                {status.ruleCount.toLocaleString()} active rules
              </div>
            </div>
          </div>

          <button
            type="button"
            className={`panel-btn${status.enabled ? ' primary' : ''}`}
            onClick={() => void handleToggleEnabled()}
            aria-pressed={status.enabled}
          >
            {status.enabled ? 'Turn off' : 'Turn on'}
          </button>
        </div>

        <div className="shield-stats-grid">
          <div className="shield-stat">
            <span className="shield-stat-val">
              {(activeTab?.blockedCount ?? 0).toLocaleString()}
            </span>
            <span className="shield-stat-key">This tab</span>
          </div>
          <div className="shield-stat">
            <span className="shield-stat-val">
              {status.sessionBlocked.toLocaleString()}
            </span>
            <span className="shield-stat-key">Session</span>
          </div>
          <div className="shield-stat">
            <span className="shield-stat-val">
              {status.totalBlocked.toLocaleString()}
            </span>
            <span className="shield-stat-key">All time</span>
          </div>
        </div>
      </div>

      {currentHost && (
        <div className="drawer-card">
          <h3>Current Site</h3>
          <p className="shield-host-text">{currentHost}</p>
          <button
            type="button"
            className="panel-btn"
            onClick={() => void handleToggleCurrentSite()}
          >
            <Shield size={13} />
            {currentHostAllowlisted
              ? 'Resume blocking on this site'
              : 'Allowlist this site'}
          </button>
        </div>
      )}

      <div className="drawer-card">
        <h3>Site Allowlist</h3>
        <form
          className="panel-actions-row"
          onSubmit={(event) => void handleAddAllowlist(event)}
        >
          <input
            type="text"
            className="panel-input"
            style={{ flex: 1, minWidth: 0 }}
            value={hostInput}
            onChange={(event) => setHostInput(event.target.value)}
            placeholder="example.com"
            aria-label="Allowlist domain"
          />
          <button
            type="submit"
            className="panel-btn"
            aria-label="Add domain to allowlist"
          >
            <Plus size={13} />
          </button>
        </form>
        {allowError && <p className="panel-error">{allowError}</p>}

        {status.allowlist.length === 0 ? (
          <p style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            No allowlisted domains.
          </p>
        ) : (
          <ul className="allowlist-items">
            {status.allowlist.map((host) => (
              <li key={host} className="allowlist-item">
                <span>{host}</span>
                <button
                  type="button"
                  className="panel-item-btn danger"
                  onClick={() => void handleRemoveAllowlist(host)}
                  aria-label={`Remove ${host} from allowlist`}
                >
                  <X size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="drawer-card">
        <h3>Filter Lists</h3>
        <ul className="filter-list-items">
          {status.lists.map((list) => (
            <li key={list.id} className="filter-list-item">
              <div className="filter-list-head">
                {list.loaded ? (
                  <CheckCircle2
                    size={13}
                    style={{ color: 'var(--accent)', flexShrink: 0 }}
                  />
                ) : (
                  <AlertCircle
                    size={13}
                    style={{ color: 'var(--text-muted)', flexShrink: 0 }}
                  />
                )}
                <span className="filter-list-name">{list.name}</span>
              </div>
              <div className="filter-list-meta">
                {list.loaded
                  ? `${list.ruleCount.toLocaleString()} rules • ${list.license}`
                  : list.error || 'Not downloaded yet'}
                {list.updatedAt
                  ? ` • Updated ${new Date(list.updatedAt).toLocaleDateString()}`
                  : ''}
              </div>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className="panel-btn"
          disabled={isUpdating}
          onClick={() => void handleUpdateList()}
        >
          <RefreshCw
            size={12}
            className={isUpdating ? 'tab-spinner' : undefined}
          />
          {isUpdating ? 'Updating...' : "Update Peter Lowe's List"}
        </button>

        {status.lastError && <p className="panel-error">{status.lastError}</p>}
      </div>

      <div className="notice-box">
        Request-level filtering blocks known ad and tracker domains, but does
        not provide full feature parity with browser extensions such as uBlock
        Origin (e.g., cosmetic element hiding).
      </div>
    </div>
  );
}
