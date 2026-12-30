import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Folder,
  Network,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BookmarkItem } from '../../shared/types';
import { getDisplayHost } from '../../shared/urlUtils';
import { OrbitalBackground } from './OrbitalBackground';

interface DeepArchivePageProps {
  refreshKey: number;
  onNavigate: (url: string) => void;
  onOpenNewTab: (url: string) => void;
  onGoHome: () => void;
  onBookmarksChanged: () => void;
}

function TileBadge({ item }: { item: BookmarkItem }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (item.favicon && item.favicon !== failedSrc) {
    return (
      <img
        src={item.favicon}
        alt=""
        width={26}
        height={26}
        className="archive-tile-favicon"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(item.favicon)}
      />
    );
  }
  const host = getDisplayHost(item.url);
  const initial = (item.title.trim()[0] || host[0] || '?').toUpperCase();
  return <span className="archive-tile-monogram">{initial}</span>;
}

export function DeepArchivePage({
  refreshKey,
  onNavigate,
  onOpenNewTab,
  onGoHome,
  onBookmarksChanged,
}: DeepArchivePageProps) {
  const [items, setItems] = useState<BookmarkItem[]>([]);
  const [folders, setFolders] = useState<string[]>(['General']);
  const [selectedFolder, setSelectedFolder] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [isAdding, setIsAdding] = useState(false);
  const [addTitle, setAddTitle] = useState('');
  const [addUrl, setAddUrl] = useState('');
  const [addFolder, setAddFolder] = useState('General');
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editFolder, setEditFolder] = useState('General');

  const loadArchive = useCallback(async () => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const [list, folderList] = await Promise.all([
      api.bookmarks.list(searchQuery, selectedFolder),
      api.bookmarks.folders(),
    ]);
    setItems(list);
    setFolders(folderList);
  }, [searchQuery, selectedFolder]);

  useEffect(() => {
    void loadArchive();
  }, [loadArchive, refreshKey]);

  const handleAddSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!window.zentraAPI) {
      return;
    }
    const result = await window.zentraAPI.bookmarks.add({
      title: addTitle,
      url: addUrl,
      folder: addFolder,
    });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setAddTitle('');
    setAddUrl('');
    setAddFolder(selectedFolder !== 'All' ? selectedFolder : 'General');
    setIsAdding(false);
    onBookmarksChanged();
    await loadArchive();
  };

  const handleEditSubmit = async (
    event: FormEvent<HTMLFormElement>,
    id: number,
  ) => {
    event.preventDefault();
    setFormError(null);
    if (!window.zentraAPI) {
      return;
    }
    const result = await window.zentraAPI.bookmarks.update(id, {
      title: editTitle,
      url: editUrl,
      folder: editFolder,
    });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setEditingId(null);
    onBookmarksChanged();
    await loadArchive();
  };

  const handleRemove = async (id: number) => {
    if (!window.zentraAPI) {
      return;
    }
    await window.zentraAPI.bookmarks.remove(id);
    onBookmarksChanged();
    await loadArchive();
  };

  return (
    <div className="internal-page">
      <OrbitalBackground />

      <div className="internal-container">
        <header className="internal-header">
          <div className="internal-title-group">
            <div className="internal-title-icon">
              <Network size={22} />
            </div>
            <div>
              <h1>Deep Archive</h1>
              <p>Favorite Websites Grid • Synced with Local Bookmarks</p>
            </div>
          </div>
          <button type="button" className="panel-btn" onClick={onGoHome}>
            <ArrowLeft size={14} />
            Back to Home
          </button>
        </header>

        <div className="archive-toolbar">
          <div
            className="panel-search-wrap"
            style={{ flex: 1, maxWidth: '380px' }}
          >
            <Search
              size={13}
              className="panel-search-icon"
              aria-hidden="true"
            />
            <input
              type="text"
              className="panel-search-input"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search favorites..."
              aria-label="Search favorites"
            />
            {searchQuery && (
              <button
                type="button"
                className="panel-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div
            className="folder-chips"
            role="tablist"
            aria-label="Favorite folders"
          >
            {['All', ...folders].map((folderName) => (
              <button
                key={folderName}
                type="button"
                role="tab"
                aria-selected={selectedFolder === folderName}
                className={`folder-chip${selectedFolder === folderName ? ' active' : ''}`}
                onClick={() => setSelectedFolder(folderName)}
              >
                {folderName !== 'All' && <Folder size={10} />}
                {folderName}
              </button>
            ))}
          </div>
        </div>

        <section className="archive-grid" aria-label="Favorite websites">
          {items.map((item) =>
            editingId === item.id ? (
              <form
                key={item.id}
                className="archive-tile archive-tile-form"
                onSubmit={(event) => void handleEditSubmit(event, item.id)}
              >
                <input
                  type="text"
                  className="panel-input"
                  value={editTitle}
                  onChange={(event) => setEditTitle(event.target.value)}
                  placeholder="Title"
                  aria-label="Edit favorite title"
                />
                <input
                  type="text"
                  className="panel-input"
                  value={editUrl}
                  onChange={(event) => setEditUrl(event.target.value)}
                  placeholder="https://example.com"
                  aria-label="Edit favorite URL"
                  required
                />
                <input
                  type="text"
                  className="panel-input"
                  value={editFolder}
                  onChange={(event) => setEditFolder(event.target.value)}
                  placeholder="Folder"
                  aria-label="Edit favorite folder"
                />
                {formError && <p className="panel-error">{formError}</p>}
                <div className="panel-actions-row">
                  <button type="submit" className="panel-btn primary">
                    <Check size={12} />
                    Save
                  </button>
                  <button
                    type="button"
                    className="panel-btn"
                    onClick={() => {
                      setEditingId(null);
                      setFormError(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div key={item.id} className="archive-tile">
                <button
                  type="button"
                  className="archive-tile-main"
                  onClick={() => onNavigate(item.url)}
                  title={`${item.title}\n${item.url}`}
                >
                  <div className="archive-tile-badge">
                    <TileBadge item={item} />
                  </div>
                  <span className="archive-tile-title">{item.title}</span>
                  <span className="archive-tile-meta">
                    {getDisplayHost(item.url)} • {item.folder}
                  </span>
                </button>
                <div className="archive-tile-actions">
                  <button
                    type="button"
                    className="panel-item-btn"
                    title="Open in new tab"
                    aria-label={`Open ${item.title} in new tab`}
                    onClick={() => onOpenNewTab(item.url)}
                  >
                    <ExternalLink size={12} />
                  </button>
                  <button
                    type="button"
                    className="panel-item-btn"
                    title="Edit favorite"
                    aria-label={`Edit ${item.title}`}
                    onClick={() => {
                      setFormError(null);
                      setIsAdding(false);
                      setEditingId(item.id);
                      setEditTitle(item.title);
                      setEditUrl(item.url);
                      setEditFolder(item.folder);
                    }}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    className="panel-item-btn danger"
                    title="Remove favorite"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => void handleRemove(item.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ),
          )}

          {isAdding ? (
            <form
              className="archive-tile archive-tile-form"
              onSubmit={(event) => void handleAddSubmit(event)}
            >
              <input
                type="text"
                className="panel-input"
                value={addTitle}
                onChange={(event) => setAddTitle(event.target.value)}
                placeholder="Site name (optional)"
                aria-label="New favorite title"
              />
              <input
                type="text"
                className="panel-input"
                value={addUrl}
                onChange={(event) => setAddUrl(event.target.value)}
                placeholder="https://example.com"
                aria-label="New favorite URL"
                required
                autoFocus
              />
              <input
                type="text"
                className="panel-input"
                value={addFolder}
                onChange={(event) => setAddFolder(event.target.value)}
                placeholder="Folder (e.g. General)"
                aria-label="New favorite folder"
              />
              {formError && <p className="panel-error">{formError}</p>}
              <div className="panel-actions-row">
                <button type="submit" className="panel-btn primary">
                  <Check size={12} />
                  Add
                </button>
                <button
                  type="button"
                  className="panel-btn"
                  onClick={() => {
                    setIsAdding(false);
                    setFormError(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="archive-tile archive-tile-add"
              onClick={() => {
                setFormError(null);
                setEditingId(null);
                setAddFolder(
                  selectedFolder !== 'All' ? selectedFolder : 'General',
                );
                setIsAdding(true);
              }}
              aria-label="Add favorite website"
            >
              <div className="archive-add-circle">
                <Plus size={22} />
              </div>
              <span className="archive-tile-title">Add Favorite</span>
              <span className="archive-tile-meta">Save to Bookmarks</span>
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
