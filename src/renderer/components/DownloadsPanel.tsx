import { Download, FolderOpen, Pause, Play, Trash2, X } from 'lucide-react';
import type { AppSettings, DownloadRecord } from '../../shared/types';

interface DownloadsPanelProps {
  downloads: DownloadRecord[];
  isPrivateWindow: boolean;
  settings: AppSettings | null;
  onChooseDownloadDir: () => void;
  onNotice: (message: string) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${unitIdx === 0 ? value : value.toFixed(1)} ${units[unitIdx]}`;
}

function getStateLabel(state: DownloadRecord['state']): string {
  switch (state) {
    case 'progressing':
      return 'Downloading';
    case 'paused':
      return 'Paused';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'interrupted':
      return 'Interrupted';
  }
}

export function DownloadsPanel({
  downloads,
  isPrivateWindow,
  settings,
  onChooseDownloadDir,
  onNotice,
}: DownloadsPanelProps) {
  const hasFinished = downloads.some(
    (item) => item.state !== 'progressing' && item.state !== 'paused',
  );

  const handleShowInFolder = async (id: string) => {
    const result = await window.zentraAPI?.downloads.showInFolder(id);
    if (result && !result.ok) {
      onNotice(result.error);
    }
  };

  return (
    <div className="panel-stack">
      {isPrivateWindow && (
        <div className="notice-box">
          Private Window — download history stays in memory and is cleared when
          this window closes. Saved files remain on disk where you chose to save
          them.
        </div>
      )}

      {settings && (
        <div className="drawer-card">
          <h3>Save Location</h3>
          <p className="download-dir-text" title={settings.downloadDir}>
            {settings.downloadDir}
          </p>
          <div className="panel-actions-row">
            <button
              type="button"
              className="panel-btn"
              onClick={onChooseDownloadDir}
            >
              <FolderOpen size={12} />
              Change folder
            </button>
            <button
              type="button"
              className="panel-btn"
              disabled={!hasFinished}
              onClick={() => void window.zentraAPI?.downloads.clearCompleted()}
            >
              <Trash2 size={12} />
              Clear finished
            </button>
          </div>
        </div>
      )}

      {downloads.length === 0 ? (
        <div className="panel-empty">
          <Download size={18} />
          <p>
            No downloads yet. Files are never opened automatically after
            downloading.
          </p>
        </div>
      ) : (
        <ul className="download-list">
          {downloads.map((item) => {
            const isActive =
              item.state === 'progressing' || item.state === 'paused';
            const percent =
              item.totalBytes > 0
                ? Math.min(
                    100,
                    Math.round((item.receivedBytes / item.totalBytes) * 100),
                  )
                : 0;

            return (
              <li key={item.id} className="download-item">
                <div className="download-item-head">
                  <span className="download-filename" title={item.filename}>
                    {item.filename}
                  </span>
                  <span className={`download-state state-${item.state}`}>
                    {getStateLabel(item.state)}
                  </span>
                </div>

                {isActive && (
                  <div className="download-progress-track">
                    <div
                      className={`download-progress-fill${item.totalBytes <= 0 ? ' indeterminate' : ''}`}
                      style={
                        item.totalBytes > 0
                          ? { width: `${percent}%` }
                          : undefined
                      }
                    />
                  </div>
                )}

                <div className="download-item-meta">
                  <span>
                    {item.totalBytes > 0
                      ? `${formatBytes(item.receivedBytes)} / ${formatBytes(item.totalBytes)}`
                      : formatBytes(item.receivedBytes)}
                  </span>

                  <div className="download-item-actions">
                    {item.state === 'progressing' && (
                      <button
                        type="button"
                        className="panel-item-btn"
                        title="Pause"
                        aria-label={`Pause ${item.filename}`}
                        onClick={() =>
                          void window.zentraAPI?.downloads.pause(item.id)
                        }
                      >
                        <Pause size={12} />
                      </button>
                    )}
                    {item.state === 'paused' && item.canResume && (
                      <button
                        type="button"
                        className="panel-item-btn"
                        title="Resume"
                        aria-label={`Resume ${item.filename}`}
                        onClick={() =>
                          void window.zentraAPI?.downloads.resume(item.id)
                        }
                      >
                        <Play size={12} />
                      </button>
                    )}
                    {isActive && (
                      <button
                        type="button"
                        className="panel-item-btn danger"
                        title="Cancel"
                        aria-label={`Cancel ${item.filename}`}
                        onClick={() =>
                          void window.zentraAPI?.downloads.cancel(item.id)
                        }
                      >
                        <X size={13} />
                      </button>
                    )}
                    {item.state === 'completed' && (
                      <button
                        type="button"
                        className="panel-item-btn"
                        title="Show in folder"
                        aria-label={`Show ${item.filename} in folder`}
                        onClick={() => void handleShowInFolder(item.id)}
                      >
                        <FolderOpen size={12} />
                      </button>
                    )}
                    {!isActive && (
                      <button
                        type="button"
                        className="panel-item-btn danger"
                        title="Remove from list"
                        aria-label={`Remove ${item.filename} from downloads list`}
                        onClick={() =>
                          void window.zentraAPI?.downloads.remove(item.id)
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
