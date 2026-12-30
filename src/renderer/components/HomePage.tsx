import { type FormEvent, useState } from 'react';
import {
  Compass,
  EyeOff,
  Network,
  Orbit,
  Search,
  Shield,
  Sparkles,
} from 'lucide-react';
import type { AdBlockStatus, AppSettings } from '../../shared/types';
import {
  DEEP_ARCHIVE_URL,
  getDisplayHost,
  ORBITAL_LAB_URL,
  SEARCH_ENGINES,
} from '../../shared/urlUtils';
import zentraMarkUrl from '../assets/zentra-mark.png';
import { OrbitalBackground } from './OrbitalBackground';

interface HomePageProps {
  isPrivateWindow: boolean;
  adBlockStatus: AdBlockStatus | null;
  settings: AppSettings | null;
  onNavigate: (input: string) => void;
  onNotice: (message: string) => void;
  onOpenPrivateWindow: () => void;
  onOpenShieldDrawer: () => void;
  onOpenSettingsDrawer: () => void;
}

export function HomePage({
  isPrivateWindow,
  adBlockStatus,
  settings,
  onNavigate,
  onNotice,
  onOpenPrivateWindow,
  onOpenShieldDrawer,
  onOpenSettingsDrawer,
}: HomePageProps) {
  const [query, setQuery] = useState('');

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }
    onNavigate(trimmed);
    setQuery('');
  };

  const astroSlot = settings?.quickLinks.find(
    (link) => link.id === 'astro-research',
  ) ?? {
    id: 'astro-research' as const,
    title: 'Astro Research',
    url: '',
  };
  const hasAstroUrl = Boolean(astroSlot.url.trim());

  const searchEngineLabel =
    SEARCH_ENGINES[settings?.searchEngine ?? 'duckduckgo'].label;
  const shieldEnabled = adBlockStatus?.enabled ?? true;
  const totalBlocked = adBlockStatus?.totalBlocked ?? 0;
  const ruleCount = adBlockStatus?.ruleCount ?? 0;

  return (
    <div className="home-page">
      <OrbitalBackground />

      <main className="home-content">
        <div className="home-brand" aria-label="Zentra">
          <img
            src={zentraMarkUrl}
            alt=""
            width={54}
            height={54}
            className="home-brand-mark"
            draggable={false}
          />
          <span className="home-brand-name">Zentra</span>
        </div>

        {isPrivateWindow && (
          <div className="private-home-badge">
            <EyeOff size={13} />
            <span>PRIVATE SESSION • IN-MEMORY • NO HISTORY SAVED</span>
          </div>
        )}

        <form className="home-search-form" onSubmit={handleSearch}>
          <Search size={18} className="home-search-icon" aria-hidden="true" />
          <input
            type="text"
            className="home-search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={
              isPrivateWindow
                ? `Search with ${searchEngineLabel} in Private Window...`
                : `Search with ${searchEngineLabel} or enter URL...`
            }
            aria-label="Search privately or enter URL"
            spellCheck={false}
          />
          <button type="submit" className="home-search-enter">
            Enter
          </button>
        </form>

        <button
          type="button"
          className="shield-status-pill"
          onClick={onOpenShieldDrawer}
          title="Open Privacy Shield settings"
          aria-label="Privacy Shield status"
        >
          <span className="shield-status-accent">
            <Shield size={12} />
            {shieldEnabled ? 'SHIELD ACTIVE' : 'SHIELD PAUSED'}
          </span>
          <span className="shield-sep" aria-hidden="true">
            •
          </span>
          <span>{totalBlocked.toLocaleString()} TRACKERS BLOCKED</span>
          <span className="shield-sep" aria-hidden="true">
            •
          </span>
          <span>{ruleCount.toLocaleString()} RULES</span>
          <span className="shield-sep" aria-hidden="true">
            •
          </span>
          <span>LOCAL-FIRST</span>
        </button>

        <section className="quick-grid" aria-label="Quick access shortcuts">
          <button
            type="button"
            className="quick-card"
            onClick={() => onNavigate(ORBITAL_LAB_URL)}
            title="Orbital Lab — Extensions & Web Modules"
          >
            <Orbit size={24} strokeWidth={1.6} className="quick-card-icon" />
            <span className="quick-card-title">Orbital Lab</span>
            <span className="quick-card-meta">Extensions &amp; Tools</span>
          </button>

          <button
            type="button"
            className="quick-card"
            onClick={() => onNavigate(DEEP_ARCHIVE_URL)}
            title="Deep Archive — Favorites Grid"
          >
            <Network size={24} strokeWidth={1.6} className="quick-card-icon" />
            <span className="quick-card-title">Deep Archive</span>
            <span className="quick-card-meta">Favorites</span>
          </button>

          <button
            type="button"
            className="quick-card"
            onClick={() => {
              if (hasAstroUrl) {
                onNavigate(astroSlot.url);
                return;
              }
              onOpenSettingsDrawer();
              onNotice(
                `Set a URL for "${astroSlot.title}" under Home Speed Dial in Settings.`,
              );
            }}
            title={
              hasAstroUrl
                ? astroSlot.url
                : `Configure ${astroSlot.title} in Settings`
            }
          >
            <Sparkles size={24} strokeWidth={1.6} className="quick-card-icon" />
            <span className="quick-card-title">{astroSlot.title}</span>
            <span className="quick-card-meta">
              {hasAstroUrl
                ? getDisplayHost(astroSlot.url)
                : 'Set URL in Settings'}
            </span>
          </button>

          <button
            type="button"
            className="quick-card private-card"
            onClick={onOpenPrivateWindow}
            title="Tor Travel — Open Private Window (Ctrl+Shift+N)"
          >
            <Compass size={24} strokeWidth={1.6} className="quick-card-icon" />
            <span className="quick-card-title">Tor Travel</span>
            <span className="quick-card-meta">Private Window</span>
          </button>
        </section>

        {isPrivateWindow && (
          <p className="private-disclaimer">
            Private Browsing does not save history in Zentra, but does not hide
            traffic from websites, your ISP, local networks, or DNS providers.
          </p>
        )}
      </main>
    </div>
  );
}
