import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Folder,
  Globe,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { BookmarkItem, TabState } from '../../shared/types';
import { getDisplayHost } from '../../shared/urlUtils';

interface BookmarksPanelProps {
  activeTab: TabState | null;
  refreshKey: number;
  onNavigate: (url: string) => void;
  onOpenNewTab: (url: string) => void;
  onNotice: (message: string) => void;
  onBookmarksChanged: () => void;
}

function BookmarkFavicon({ favicon }: { favicon: string | null }) {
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

export function BookmarksPanel({
  activeTab,
  refreshKey,
  onNavigate,
  onOpenNewTab,
  onNotice,
  onBookmarksChanged,
}: BookmarksPanelProps) {
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [folders, setFolders] = useState<string[]>(['General']);
  const [selectedFolder, setSelectedFolder] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [addTitle, setAddTitle] = useState('');
  const [addUrl, setAddUrl] = useState('');
  const [addFolder, setAddFolder] = useState('General');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editFolder, setEditFolder] = useState('General');
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    try {
      const [items, folderList] = await Promise.all([
        api.bookmarks.list(searchQuery, selectedFolder),
        api.bookmarks.folders(),
      ]);
      setBookmarks(items);
      setFolders(folderList);
    } catch (error) {
      onNotice(
        error instanceof Error ? error.message : 'Failed to load bookmarks.',
      );
    }
  }, [searchQuery, selectedFolder, onNotice]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshKey]);

  const currentTabIsWeb = Boolean(activeTab && !activeTab.isHome);
  const isCurrentTabBookmarked = currentTabIsWeb
    ? bookmarks.some((item) => item.url === activeTab?.url)
    : false;

  const handleBookmarkCurrent = async () => {
    if (!activeTab || activeTab.isHome || !window.zentraAPI) {
      return;
    }
    const result = await window.zentraAPI.bookmarks.add({
      title: activeTab.title,
      url: activeTab.url,
      favicon: activeTab.favicon,
      folder: selectedFolder !== 'All' ? selectedFolder : 'General',
    });
    if (!result.ok) {
      onNotice(result.error);
      return;
    }
    onBookmarksChanged();
    await loadData();
  };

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
    setAddFolder('General');
    setIsAdding(false);
    onBookmarksChanged();
    await loadData();
  };

  const startEdit = (item: BookmarkItem) => {
    setFormError(null);
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditUrl(item.url);
    setEditFolder(item.folder);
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
    await loadData();
  };

  const handleRemove = async (id: number) => {
    if (!window.zentraAPI) {
      return;
    }
    await window.zentraAPI.bookmarks.remove(id);
    onBookmarksChanged();
    await loadData();
  };

  return (
    <div className="panel-stack">
      <div className="panel-search-wrap">
        <Search size={13} className="panel-search-icon" aria-hidden="true" />
        <input
          type="text"
          className="panel-search-input"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search bookmarks..."
          aria-label="Search bookmarks"
        />
        {searchQuery && (
          <button
            type="button"
            className="panel-search-clear"
            onClick={() => setSearchQuery('')}
            aria-label="Clear bookmark search"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="panel-actions-row">
        {currentTabIsWeb && !isCurrentTabBookmarked && (
          <button
            type="button"
            className="panel-btn primary"
            onClick={() => void handleBookmarkCurrent()}
          >
            <Star size={13} />
            Bookmark page
          </button>
        )}
        <button
          type="button"
          className="panel-btn"
          onClick={() => {
            setFormError(null);
            setIsAdding((open) => !open);
          }}
        >
          {isAdding ? <X size={13} /> : <Plus size={13} />}
          {isAdding ? 'Cancel' : 'Add'}
        </button>
      </div>

      {isAdding && (
        <form
          className="panel-form"
          onSubmit={(event) => void handleAddSubmit(event)}
        >
          <input
            type="text"
            className="panel-input"
            value={addTitle}
            onChange={(event) => setAddTitle(event.target.value)}
            placeholder="Title (optional)"
            aria-label="Bookmark title"
          />
          <input
            type="text"
            className="panel-input"
            value={addUrl}
            onChange={(event) => setAddUrl(event.target.value)}
            placeholder="https://example.com"
            aria-label="Bookmark URL"
            required
          />
          <input
            type="text"
            className="panel-input"
            value={addFolder}
            onChange={(event) => setAddFolder(event.target.value)}
            placeholder="Folder (e.g. General)"
            aria-label="Bookmark folder"
          />
          {formError && <p className="panel-error">{formError}</p>}
          <button type="submit" className="panel-btn primary">
            <Check size={13} />
            Save bookmark
          </button>
        </form>
      )}

      <div
        className="folder-chips"
        role="tablist"
        aria-label="Bookmark folders"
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

      {bookmarks.length === 0 ? (
        <div className="panel-empty">
          <Star size={18} />
          <p>
            {searchQuery || selectedFolder !== 'All'
              ? 'No bookmarks match your filter.'
              : 'No bookmarks saved yet. Click the star in the address bar or "Add" to save one locally.'}
          </p>
        </div>
      ) : (
        <ul className="panel-list">
          {bookmarks.map((item) =>
            editingId === item.id ? (
              <li key={item.id} className="panel-list-edit">
                <form
                  className="panel-form"
                  onSubmit={(event) => void handleEditSubmit(event, item.id)}
                >
                  <input
                    type="text"
                    className="panel-input"
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                    aria-label="Edit bookmark title"
                  />
                  <input
                    type="text"
                    className="panel-input"
                    value={editUrl}
                    onChange={(event) => setEditUrl(event.target.value)}
                    aria-label="Edit bookmark URL"
                    required
                  />
                  <input
                    type="text"
                    className="panel-input"
                    value={editFolder}
                    onChange={(event) => setEditFolder(event.target.value)}
                    aria-label="Edit bookmark folder"
                  />
                  {formError && <p className="panel-error">{formError}</p>}
                  <div className="panel-actions-row">
                    <button type="submit" className="panel-btn primary">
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
              </li>
            ) : (
              <li key={item.id} className="panel-list-item">
                <button
                  type="button"
                  className="panel-item-main"
                  onClick={() => onNavigate(item.url)}
                  title={`${item.title}\n${item.url}`}
                >
                  <BookmarkFavicon favicon={item.favicon} />
                  <span className="panel-item-text">
                    <span className="panel-item-title">{item.title}</span>
                    <span className="panel-item-meta">
                      {getDisplayHost(item.url)} • {item.folder}
                    </span>
                  </span>
                </button>
                <div className="panel-item-actions">
                  <button
                    type="button"
                    className="panel-item-btn"
                    onClick={() => onOpenNewTab(item.url)}
                    title="Open in new tab"
                    aria-label={`Open ${item.title} in new tab`}
                  >
                    <ExternalLink size={12} />
                  </button>
                  <button
                    type="button"
                    className="panel-item-btn"
                    onClick={() => startEdit(item)}
                    title="Edit bookmark"
                    aria-label={`Edit ${item.title}`}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    className="panel-item-btn danger"
                    onClick={() => void handleRemove(item.id)}
                    title="Delete bookmark"
                    aria-label={`Delete ${item.title}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
