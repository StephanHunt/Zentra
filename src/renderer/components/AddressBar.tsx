import { type FormEvent, type RefObject, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Globe,
  Home,
  Lock,
  RotateCw,
  Shield,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { TabState } from '../../shared/types';

interface AddressBarProps {
  activeTab: TabState | null;
  isAiPanelOpen: boolean;
  isBookmarked: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onNavigate: (input: string) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onGoHome: () => void;
  onResetZoom: () => void;
  onToggleBookmark: () => void;
  onToggleAiPanel: () => void;
}

export function AddressBar({
  activeTab,
  isAiPanelOpen,
  isBookmarked,
  inputRef,
  onNavigate,
  onGoBack,
  onGoForward,
  onReload,
  onStop,
  onGoHome,
  onResetZoom,
  onToggleBookmark,
  onToggleAiPanel,
}: AddressBarProps) {
  const [draftUrl, setDraftUrl] = useState(activeTab?.url ?? 'zentra://home');
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isEditing && activeTab) {
      setDraftUrl(activeTab.url);
    }
  }, [activeTab?.id, activeTab?.url, isEditing]);

  useEffect(() => {
    setIsEditing(false);
    if (activeTab) {
      setDraftUrl(activeTab.url);
    }
  }, [activeTab?.id]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draftUrl.trim();
    setIsEditing(false);
    inputRef.current?.blur();
    onNavigate(trimmed);
  };

  const url = activeTab?.url ?? 'zentra://home';
  const isInternal = activeTab ? activeTab.internalPage !== null : true;
  const isHttps = url.startsWith('https://');
  const isLoading = activeTab?.isLoading ?? false;
  const zoomFactor = activeTab?.zoomFactor ?? 1;
  const zoomPercent = Math.round(zoomFactor * 100);

  return (
    <nav className="toolbar" aria-label="Browser navigation">
      <div className="toolbar-group">
        <button
          type="button"
          className="icon-btn"
          disabled={!activeTab?.canGoBack}
          onClick={onGoBack}
          title="Back (Alt+Left)"
          aria-label="Go back"
        >
          <ArrowLeft size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={!activeTab?.canGoForward}
          onClick={onGoForward}
          title="Forward (Alt+Right)"
          aria-label="Go forward"
        >
          <ArrowRight size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={isInternal}
          onClick={isLoading ? onStop : onReload}
          title={isLoading ? 'Stop loading' : 'Reload (Ctrl+R)'}
          aria-label={isLoading ? 'Stop loading' : 'Reload page'}
        >
          {isLoading ? <X size={15} /> : <RotateCw size={15} />}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onGoHome}
          title="Zentra Home (zentra://home)"
          aria-label="Home"
        >
          <Home size={16} />
        </button>
      </div>

      <form className="address-form" onSubmit={handleSubmit}>
        <span
          className="address-prefix"
          title={
            isInternal
              ? 'Local Zentra page'
              : isHttps
                ? 'Secure HTTPS connection'
                : 'Unencrypted HTTP connection'
          }
        >
          {isInternal ? (
            <>
              <Lock size={13} />
              <Shield size={13} />
            </>
          ) : isHttps ? (
            <Lock size={13} />
          ) : (
            <Globe size={13} style={{ color: 'var(--text-muted)' }} />
          )}
        </span>
        <input
          ref={inputRef}
          type="text"
          className="address-input"
          value={draftUrl}
          onFocus={(event) => {
            setIsEditing(true);
            event.currentTarget.select();
          }}
          onBlur={() => {
            setIsEditing(false);
            if (activeTab) {
              setDraftUrl(activeTab.url);
            }
          }}
          onChange={(event) => setDraftUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setIsEditing(false);
              if (activeTab) {
                setDraftUrl(activeTab.url);
              }
              event.currentTarget.blur();
            }
          }}
          placeholder="Search with DuckDuckGo or enter URL..."
          aria-label="Address bar"
          spellCheck={false}
        />
        {!isInternal && zoomPercent !== 100 && (
          <button
            type="button"
            className="zoom-pill"
            onClick={onResetZoom}
            title="Reset zoom to 100% (Ctrl+0)"
            aria-label={`Zoom ${zoomPercent}%, click to reset`}
          >
            {zoomPercent}%
          </button>
        )}
        <button
          type="button"
          className="address-action"
          disabled={isInternal}
          onClick={isLoading ? onStop : onReload}
          title={isLoading ? 'Stop loading' : 'Reload page'}
          aria-label={
            isLoading ? 'Stop current address' : 'Reload current address'
          }
        >
          {isLoading ? <X size={13} /> : <RotateCw size={13} />}
        </button>
        <button
          type="button"
          className={`address-action${isBookmarked ? ' bookmarked' : ''}`}
          disabled={isInternal}
          onClick={onToggleBookmark}
          title={
            isInternal
              ? 'Cannot bookmark internal page'
              : isBookmarked
                ? 'Remove bookmark'
                : 'Add bookmark'
          }
          aria-label={
            isBookmarked ? 'Remove bookmark' : 'Bookmark current page'
          }
          aria-pressed={isBookmarked}
        >
          <Star size={13} fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>
      </form>

      <div className="toolbar-group">
        <button
          type="button"
          className={`icon-btn${isAiPanelOpen ? ' active' : ''}`}
          onClick={onToggleAiPanel}
          title={isAiPanelOpen ? 'Hide AI Assistant' : 'Show AI Assistant'}
          aria-label="Toggle AI Assistant panel"
        >
          <Sparkles size={16} />
        </button>
      </div>

      {isLoading && <div className="toolbar-progress" aria-hidden="true" />}
    </nav>
  );
}
