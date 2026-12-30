import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Code2,
  FolderPlus,
  Moon,
  Orbit,
  Puzzle,
  Shield,
  Sparkles,
  Trash2,
  Wind,
} from 'lucide-react';
import type {
  AdBlockStatus,
  BuiltInToolId,
  ExtensionsSnapshot,
} from '../../shared/types';
import { OrbitalBackground } from './OrbitalBackground';

interface OrbitalLabPageProps {
  extensions: ExtensionsSnapshot | null;
  adBlockStatus: AdBlockStatus | null;
  onGoHome: () => void;
  onOpenShieldDrawer: () => void;
  onExtensionsChange: (snapshot: ExtensionsSnapshot) => void;
  onNotice: (message: string) => void;
}

const TOOL_ICONS: Record<BuiltInToolId, typeof Moon> = {
  'force-dark': Moon,
  'reader-view': Sparkles,
  'reduce-motion': Wind,
  'custom-css': Code2,
};

export function OrbitalLabPage({
  extensions,
  adBlockStatus,
  onGoHome,
  onOpenShieldDrawer,
  onExtensionsChange,
  onNotice,
}: OrbitalLabPageProps) {
  const [cssDraft, setCssDraft] = useState(extensions?.customCss ?? '');
  const [cssSaved, setCssSaved] = useState(false);

  useEffect(() => {
    if (extensions) {
      setCssDraft(extensions.customCss);
    }
  }, [extensions?.customCss]);

  const handleToggleBuiltIn = async (id: BuiltInToolId, enabled: boolean) => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const next = await api.extensions.setBuiltInTool(id, enabled);
    onExtensionsChange(next);
  };

  const handleSaveCss = async () => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const next = await api.extensions.setCustomCss(cssDraft);
    onExtensionsChange(next);
    setCssSaved(true);
    onNotice('Saved Custom User CSS.');
    window.setTimeout(() => setCssSaved(false), 1800);
  };

  const handleLoadLocal = async () => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const result = await api.extensions.loadLocalExtension();
    if (!result.ok) {
      onNotice(result.error);
      return;
    }
    if (result.data) {
      onExtensionsChange(result.data);
      onNotice('Loaded local unpacked extension.');
    }
  };

  const handleToggleLocal = async (id: string, enabled: boolean) => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const result = await api.extensions.toggleLocalExtension(id, enabled);
    if (!result.ok) {
      onNotice(result.error);
      return;
    }
    onExtensionsChange(result.data);
  };

  const handleRemoveLocal = async (id: string) => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const next = await api.extensions.removeLocalExtension(id);
    onExtensionsChange(next);
    onNotice('Removed local extension.');
  };

  const customCssEnabled =
    extensions?.builtInTools.find((tool) => tool.id === 'custom-css')
      ?.enabled ?? false;

  return (
    <div className="internal-page">
      <OrbitalBackground />

      <div className="internal-container">
        <header className="internal-header">
          <div className="internal-title-group">
            <div className="internal-title-icon">
              <Orbit size={22} />
            </div>
            <div>
              <h1>Orbital Lab</h1>
              <p>Extensions &amp; Built-in Web Modules Library</p>
            </div>
          </div>
          <button type="button" className="panel-btn" onClick={onGoHome}>
            <ArrowLeft size={14} />
            Back to Home
          </button>
        </header>

        <section className="internal-section">
          <h2 className="internal-section-title">Built-in Web Modules</h2>
          <div className="lab-grid">
            {(extensions?.builtInTools ?? []).map((tool) => {
              const Icon = TOOL_ICONS[tool.id];
              return (
                <div
                  key={tool.id}
                  className={`lab-card${tool.enabled ? ' enabled' : ''}`}
                >
                  <div className="lab-card-head">
                    <div className="lab-card-icon">
                      <Icon size={18} />
                    </div>
                    <button
                      type="button"
                      className={`lab-toggle${tool.enabled ? ' active' : ''}`}
                      role="switch"
                      aria-checked={tool.enabled}
                      onClick={() =>
                        void handleToggleBuiltIn(tool.id, !tool.enabled)
                      }
                    >
                      {tool.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <h3>{tool.name}</h3>
                  <p>{tool.description}</p>
                </div>
              );
            })}

            <div className="lab-card enabled">
              <div className="lab-card-head">
                <div className="lab-card-icon">
                  <Shield size={18} />
                </div>
                <button
                  type="button"
                  className="panel-btn"
                  onClick={onOpenShieldDrawer}
                >
                  Configure
                </button>
              </div>
              <h3>Privacy Shield</h3>
              <p>
                {adBlockStatus
                  ? `${adBlockStatus.enabled ? 'Active' : 'Paused'} • ${adBlockStatus.ruleCount.toLocaleString()} rules • ${adBlockStatus.totalBlocked.toLocaleString()} blocked.`
                  : 'Built-in request-level ad and tracker blocking.'}
              </p>
            </div>
          </div>

          {customCssEnabled && (
            <div className="lab-css-editor">
              <div className="lab-css-head">
                <span>Custom User CSS (applied to http/https pages)</span>
                <button
                  type="button"
                  className="panel-btn primary"
                  onClick={() => void handleSaveCss()}
                >
                  {cssSaved ? 'Saved' : 'Save & Apply'}
                </button>
              </div>
              <textarea
                className="lab-css-textarea"
                value={cssDraft}
                onChange={(event) => setCssDraft(event.target.value)}
                placeholder={
                  '/* Example: increase font smoothing */\nbody { font-feature-settings: "kern" 1; }'
                }
                spellCheck={false}
                aria-label="Custom User CSS"
              />
            </div>
          )}
        </section>

        <section className="internal-section">
          <div className="internal-section-head">
            <h2 className="internal-section-title">
              Local Unpacked Extensions (Chromium)
            </h2>
            <button
              type="button"
              className="panel-btn primary"
              onClick={() => void handleLoadLocal()}
            >
              <FolderPlus size={14} />
              Load Unpacked Extension
            </button>
          </div>

          <div className="notice-box">
            Only load trusted unpacked extension folders containing a valid
            <code> manifest.json</code> (v2 or v3). Electron supports a subset
            of Chrome Extension APIs, and local extensions run in the normal
            browsing session only (kept out of Private Windows).
          </div>

          {!extensions || extensions.localExtensions.length === 0 ? (
            <div className="internal-empty">
              <Puzzle size={22} />
              <p>No local unpacked extensions loaded yet.</p>
            </div>
          ) : (
            <div className="ext-list">
              {extensions.localExtensions.map((ext) => (
                <div key={ext.id} className="ext-row">
                  <div className="ext-row-info">
                    <div className="ext-row-title">
                      {ext.loaded ? (
                        <CheckCircle2
                          size={14}
                          style={{ color: 'var(--accent)' }}
                        />
                      ) : (
                        <AlertCircle
                          size={14}
                          style={{ color: 'var(--text-muted)' }}
                        />
                      )}
                      <span>{ext.name}</span>
                      <span className="ext-version">v{ext.version}</span>
                    </div>
                    {ext.description && (
                      <div className="ext-desc">{ext.description}</div>
                    )}
                    <div className="ext-path" title={ext.path}>
                      {ext.path}
                    </div>
                    {ext.error && (
                      <div className="panel-error">{ext.error}</div>
                    )}
                  </div>

                  <div className="ext-row-actions">
                    <button
                      type="button"
                      className={`lab-toggle${ext.enabled ? ' active' : ''}`}
                      role="switch"
                      aria-checked={ext.enabled}
                      onClick={() =>
                        void handleToggleLocal(ext.id, !ext.enabled)
                      }
                    >
                      {ext.enabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      className="panel-item-btn danger"
                      title="Remove extension"
                      aria-label={`Remove ${ext.name}`}
                      onClick={() => void handleRemoveLocal(ext.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
