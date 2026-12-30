import { useCallback, useEffect, useState } from 'react';
import { Clock, ExternalLink, Globe, Search, Trash2, X } from 'lucide-react';
import type { HistoryClearRange, HistoryEntry } from '../../shared/types';
import { getDisplayHost } from '../../shared/urlUtils';

interface HistoryPanelProps {
  isPrivateWindow: boolean;
  refreshKey: number;
  onNavigate: (url: string) => void;
  onOpenNewTab: (url: string) => void;
  onNotice: (message: string) => void;
}

const CLEAR_RANGE_OPTIONS: Array<{ value: HistoryClearRange; label: string }> =
  [
    { value: 'hour', label: 'Last hour' },
    { value: 'day', label: 'Last 24 hours' },
    { value: 'week', label: 'Last 7 days' },
    { value: 'month', label: 'Last 30 days' },
    { value: 'all', label: 'All time' },
  ];

function formatVisitedAt(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function HistoryFavicon({ favicon }: { favicon: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (favicon && favicon !== failedSrc) {
    return (
      <img
        src={favicon}
        alt=""
        width={14}
        height={14}
        className="list-item-favicon"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(favicon)}
      />
    );
  }
  return <Globe size={13} className="list-item-globe" aria-hidden="true" />;
}

export function HistoryPanel({
  isPrivateWindow,
  refreshKey,
  onNavigate,
  onOpenNewTab,
  onNotice,
}: HistoryPanelProps) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [clearRange, setClearRange] = useState<HistoryClearRange>('day');
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);

  const loadHistory = useCallback(async () => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    try {
      const items = await api.history.list(searchQuery, 200);
      setEntries(items);
    } catch (error) {
      onNotice(
        error instanceof Error ? error.message : 'Failed to load history.',
      );
    }
  }, [searchQuery, onNotice]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, refreshKey]);

  const handleRemove = async (id: number) => {
    if (!window.zentraAPI) {
      return;
    }
    await window.zentraAPI.history.remove(id);
    await loadHistory();
  };

  const handleClearConfirm = async () => {
    if (!window.zentraAPI) {
      return;
    }
    const deletedCount = await window.zentraAPI.history.clear(clearRange);
    setIsConfirmingClear(false);
    onNotice(
      `Cleared ${deletedCount} history ${deletedCount === 1 ? 'entry' : 'entries'}.`,
    );
    await loadHistory();
  };

  return (
    <div className="panel-stack">
      {isPrivateWindow && (
        <div className="notice-box">
          Private Window — pages visited in this window are never recorded in
          normal history.
        </div>
      )}

      <div className="panel-search-wrap">
        <Search size={13} className="panel-search-icon" aria-hidden="true" />
        <input
          type="text"
          className="panel-search-input"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search history..."
          aria-label="Search history"
        />
        {searchQuery && (
          <button
            type="button"
            className="panel-search-clear"
            onClick={() => setSearchQuery('')}
            aria-label="Clear history search"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="history-clear-bar">
        <select
          className="panel-select"
          value={clearRange}
          onChange={(event) => {
            setClearRange(event.target.value as HistoryClearRange);
            setIsConfirmingClear(false);
          }}
          aria-label="Clear history time range"
        >
          {CLEAR_RANGE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {isConfirmingClear ? (
          <>
            <button
              type="button"
              className="panel-btn danger"
              onClick={() => void handleClearConfirm()}
            >
              Confirm
            </button>
            <button
              type="button"
              className="panel-btn"
              onClick={() => setIsConfirmingClear(false)}
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            className="panel-btn"
            disabled={entries.length === 0}
            onClick={() => setIsConfirmingClear(true)}
          >
            <Trash2 size={12} />
            Clear
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="panel-empty">
          <Clock size={18} />
          <p>
            {searchQuery
              ? 'No history entries match your search.'
              : 'No browsing history recorded yet. Private sessions are never saved here.'}
          </p>
        </div>
      ) : (
        <ul className="panel-list">
          {entries.map((entry) => (
            <li key={entry.id} className="panel-list-item">
              <button
                type="button"
                className="panel-item-main"
                onClick={() => onNavigate(entry.url)}
                title={`${entry.title}\n${entry.url}`}
              >
                <HistoryFavicon favicon={entry.favicon} />
                <span className="panel-item-text">
                  <span className="panel-item-title">{entry.title}</span>
                  <span className="panel-item-meta">
                    {getDisplayHost(entry.url)} •{' '}
                    {formatVisitedAt(entry.visitedAt)}
                  </span>
                </span>
              </button>
              <div className="panel-item-actions">
                <button
                  type="button"
                  className="panel-item-btn"
                  onClick={() => onOpenNewTab(entry.url)}
                  title="Open in new tab"
                  aria-label={`Open ${entry.title} in new tab`}
                >
                  <ExternalLink size={12} />
                </button>
                <button
                  type="button"
                  className="panel-item-btn danger"
                  onClick={() => void handleRemove(entry.id)}
                  title="Remove from history"
                  aria-label={`Remove ${entry.title} from history`}
                >
                  <X size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
