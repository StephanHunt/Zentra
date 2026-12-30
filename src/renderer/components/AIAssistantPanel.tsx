import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileText,
  Info,
  KeyRound,
  Loader2,
  Send,
  Settings,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AIAttachedContext,
  AIChatMessage,
  AIConfigPublic,
  AIPrefillSelectionPayload,
  AIProviderId,
  TabState,
} from '../../shared/types';

interface AIAssistantPanelProps {
  activeTab: TabState | null;
  isPrivateWindow: boolean;
  prefillSelection: AIPrefillSelectionPayload | null;
  onClearPrefillSelection: () => void;
  onNotice: (message: string) => void;
  onClose: () => void;
}

interface DisplayMessage extends AIChatMessage {
  id: string;
  contextLabel?: string;
  usageText?: string;
}

interface PendingConfirmation {
  context: AIAttachedContext;
  truncated: boolean;
  prompt: string;
}

const PROVIDER_META: Record<
  AIProviderId,
  { label: string; defaultBaseUrl: string; defaultModel: string }
> = {
  'openai-compatible': {
    label: 'OpenAI-Compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  gemini: {
    label: 'Google Gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
  },
};

export function AIAssistantPanel({
  activeTab,
  isPrivateWindow,
  prefillSelection,
  onClearPrefillSelection,
  onNotice,
  onClose,
}: AIAssistantPanelProps) {
  const [config, setConfig] = useState<AIConfigPublic | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const [draftProvider, setDraftProvider] =
    useState<AIProviderId>('openai-compatible');
  const [draftModel, setDraftModel] = useState('gpt-4o-mini');
  const [draftBaseUrl, setDraftBaseUrl] = useState('https://api.openai.com/v1');
  const [draftApiKey, setDraftApiKey] = useState('');
  const [configError, setConfigError] = useState<string | null>(null);

  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const loaded = await api.ai.getConfig();
    setConfig(loaded);
    setDraftProvider(loaded.provider);
    setDraftModel(loaded.model);
    setDraftBaseUrl(loaded.baseUrl);
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const isConfigured = Boolean(config?.hasApiKey);
  const activeTabIsWeb = Boolean(activeTab && activeTab.internalPage === null);

  useEffect(() => {
    if (!prefillSelection) {
      return;
    }
    setChatError(null);
    setPending({
      context: {
        mode: 'selection',
        title: prefillSelection.title,
        url: prefillSelection.url,
        text: prefillSelection.selectedText,
      },
      truncated: prefillSelection.selectedText.length >= 8_000,
      prompt: 'Explain this selected text clearly.',
    });
    if (config && !config.hasApiKey) {
      setShowSettings(true);
    }
    onClearPrefillSelection();
  }, [prefillSelection, config, onClearPrefillSelection]);

  const handleProviderChange = (nextProvider: AIProviderId) => {
    setDraftProvider(nextProvider);
    setDraftModel(PROVIDER_META[nextProvider].defaultModel);
    setDraftBaseUrl(PROVIDER_META[nextProvider].defaultBaseUrl);
    setConfigError(null);
  };

  const handleSaveConfig = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setConfigError(null);
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const result = await api.ai.updateConfig({
      provider: draftProvider,
      model: draftModel,
      baseUrl: draftBaseUrl,
      ...(draftApiKey.trim() ? { apiKey: draftApiKey.trim() } : {}),
    });
    if (!result.ok) {
      setConfigError(result.error);
      return;
    }
    setConfig(result.data);
    setDraftApiKey('');
    setShowSettings(false);
    onNotice(
      `Saved AI settings (${PROVIDER_META[result.data.provider].label}).`,
    );
  };

  const handleClearKey = async () => {
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    const result = await api.ai.updateConfig({
      provider: draftProvider,
      clearApiKey: true,
    });
    if (!result.ok) {
      setConfigError(result.error);
      return;
    }
    setConfig(result.data);
    setDraftApiKey('');
    onNotice('Removed saved API key.');
  };

  const prepareContextConfirmation = async (mode: 'page' | 'selection') => {
    setChatError(null);
    const api = window.zentraAPI;
    if (!api) {
      return;
    }
    if (!isConfigured) {
      setShowSettings(true);
      onNotice('Configure an AI provider API key first.');
      return;
    }
    const extracted = await api.ai.extractPageContext();
    if (!extracted.ok) {
      setChatError(extracted.error);
      return;
    }

    const text =
      mode === 'selection'
        ? extracted.data.selectedText
        : extracted.data.pageText;

    if (!text.trim()) {
      setChatError(
        mode === 'selection'
          ? 'No text is currently selected on this page.'
          : 'Could not extract readable text from this page.',
      );
      return;
    }

    setPending({
      context: {
        mode,
        title: extracted.data.title,
        url: extracted.data.url,
        text,
      },
      truncated: extracted.data.truncated,
      prompt:
        mode === 'selection'
          ? 'Explain this selected text clearly.'
          : 'Summarize this page clearly in concise bullet points.',
    });
  };

  const sendToAI = async (
    prompt: string,
    attachedContext?: AIAttachedContext | null,
  ) => {
    const api = window.zentraAPI;
    if (!api || isLoading) {
      return;
    }

    setChatError(null);
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      return;
    }

    const historyForApi: AIChatMessage[] = messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMsg: DisplayMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmedPrompt,
      contextLabel: attachedContext
        ? `${attachedContext.mode === 'selection' ? 'Selection' : 'Page'} context (${attachedContext.text.length.toLocaleString()} chars)`
        : undefined,
    };
    setMessages((prev) => [...prev, userMsg]);
    setPending(null);
    setPromptInput('');
    setIsLoading(true);

    try {
      const result = await api.ai.ask({
        prompt: trimmedPrompt,
        attachedContext: attachedContext ?? null,
        history: historyForApi,
      });
      if (!result.ok) {
        setChatError(result.error);
        return;
      }

      const usage = result.data.usage;
      const usageText =
        usage && typeof usage.totalTokens === 'number'
          ? `${usage.totalTokens.toLocaleString()} tokens`
          : undefined;

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: result.data.reply,
          usageText,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePromptSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isConfigured) {
      setShowSettings(true);
      return;
    }
    void sendToAI(promptInput, null);
  };

  const providerLabel = config ? PROVIDER_META[config.provider].label : 'AI';

  return (
    <aside className="ai-panel" aria-label="AI Assistant">
      <div className="ai-header">
        <span className="ai-title">
          <Sparkles size={16} className="ai-title-icon" />
          AI ASSISTANT
        </span>
        <div className="toolbar-group">
          {messages.length > 0 && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setMessages([]);
                setChatError(null);
              }}
              title="Clear conversation"
              aria-label="Clear AI conversation"
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            className={`icon-btn${showSettings ? ' active' : ''}`}
            onClick={() => setShowSettings((open) => !open)}
            title="Configure AI provider"
            aria-label="Configure AI provider"
          >
            <Settings size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Close AI Assistant"
            aria-label="Close AI Assistant panel"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="ai-body">
        <button
          type="button"
          className="ai-cta"
          disabled={!isConfigured || !activeTabIsWeb || isLoading}
          onClick={() => void prepareContextConfirmation('page')}
          title={
            !isConfigured
              ? 'Configure an AI provider API key first'
              : !activeTabIsWeb
                ? 'Open a web page to summarize'
                : 'Preview page text before sending to AI'
          }
        >
          <FileText size={16} />
          Summarize Page
        </button>

        <div className="ai-privacy-badge">
          <Check size={12} style={{ color: 'var(--accent)' }} />
          <span>
            Manual Send Only • {isConfigured ? providerLabel : 'Not Configured'}
          </span>
        </div>

        {isPrivateWindow && (
          <div className="ai-warning-box">
            <AlertTriangle size={12} />
            <span>
              Private Window: confirming an AI request sends that text to your
              external AI provider.
            </span>
          </div>
        )}

        {showSettings && (
          <form
            className="panel-form ai-config-form"
            onSubmit={(event) => void handleSaveConfig(event)}
          >
            <div className="ai-status-heading">
              <KeyRound size={12} />
              Provider Setup
            </div>

            <select
              className="panel-select"
              value={draftProvider}
              onChange={(event) =>
                handleProviderChange(event.target.value as AIProviderId)
              }
              aria-label="AI provider"
            >
              <option value="openai-compatible">OpenAI-Compatible</option>
              <option value="gemini">Google Gemini</option>
            </select>

            <input
              type="text"
              className="panel-input"
              value={draftModel}
              onChange={(event) => setDraftModel(event.target.value)}
              placeholder="Model name"
              aria-label="AI model name"
            />

            <input
              type="text"
              className="panel-input"
              value={draftBaseUrl}
              onChange={(event) => setDraftBaseUrl(event.target.value)}
              placeholder="https://api.openai.com/v1"
              aria-label="AI endpoint base URL"
            />

            <input
              type="password"
              className="panel-input"
              value={draftApiKey}
              onChange={(event) => setDraftApiKey(event.target.value)}
              placeholder={
                config?.hasApiKey
                  ? 'API key saved (enter to replace)'
                  : 'Enter API key'
              }
              aria-label="AI API key"
            />

            {config && (
              <div className="ai-storage-note">
                {config.keyStorageMode === 'os-safe-storage'
                  ? 'Key storage: Encrypted with OS safeStorage.'
                  : config.keyStorageMode === 'session-memory'
                    ? 'Key storage: Session memory only (cleared on exit).'
                    : config.safeStorageAvailable
                      ? 'New keys are encrypted with OS safeStorage.'
                      : 'OS encryption unavailable — keys stay in memory only.'}
              </div>
            )}

            <div className="ai-storage-note">
              External AI providers receive only the prompts and excerpts you
              explicitly confirm.
            </div>

            {configError && <p className="panel-error">{configError}</p>}

            <div className="panel-actions-row">
              <button type="submit" className="panel-btn primary">
                Save
              </button>
              {config?.hasApiKey && (
                <button
                  type="button"
                  className="panel-btn danger"
                  onClick={() => void handleClearKey()}
                >
                  Clear key
                </button>
              )}
              <button
                type="button"
                className="panel-btn"
                onClick={() => {
                  setShowSettings(false);
                  setConfigError(null);
                }}
              >
                Close
              </button>
            </div>
          </form>
        )}

        {pending && (
          <div className="ai-confirm-card">
            <div className="ai-status-heading">
              <Info size={12} />
              Confirm Data To Send
            </div>
            <div className="ai-confirm-meta">
              <div>
                <strong>To:</strong> {providerLabel} ({config?.model})
              </div>
              <div className="ai-confirm-url" title={pending.context.url}>
                <strong>From:</strong> {pending.context.url}
              </div>
              <div>
                <strong>Size:</strong>{' '}
                {pending.context.text.length.toLocaleString()} chars
                {pending.truncated ? ' (truncated)' : ''}
              </div>
            </div>
            <pre className="ai-confirm-preview">{pending.context.text}</pre>
            <input
              type="text"
              className="panel-input"
              value={pending.prompt}
              onChange={(event) =>
                setPending({ ...pending, prompt: event.target.value })
              }
              aria-label="Prompt to send with page content"
            />
            <div className="panel-actions-row">
              <button
                type="button"
                className="panel-btn primary"
                disabled={isLoading}
                onClick={() => void sendToAI(pending.prompt, pending.context)}
              >
                <Send size={12} />
                Confirm &amp; Send
              </button>
              <button
                type="button"
                className="panel-btn"
                onClick={() => setPending(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="ai-divider" />

        {!isConfigured && messages.length === 0 && !showSettings && (
          <div className="ai-message-card">
            <div className="ai-status-heading">
              <Info size={13} />
              Not Configured
            </div>
            <div>
              AI Assistant is optional and has no API key set. Configure
              OpenAI-Compatible or Gemini to enable summaries and Q&amp;A.
            </div>
            <div className="ai-message-muted">
              Zentra never sends page content or browsing history automatically.
              No mock answers are generated.
            </div>
            <button
              type="button"
              className="panel-btn primary"
              style={{ marginTop: '10px' }}
              onClick={() => setShowSettings(true)}
            >
              <KeyRound size={13} />
              Configure AI Provider
            </button>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`ai-chat-bubble role-${msg.role}`}>
            {msg.contextLabel && (
              <div className="ai-bubble-tag">{msg.contextLabel}</div>
            )}
            <div className="ai-bubble-text">{msg.content}</div>
            {msg.usageText && (
              <div className="ai-bubble-usage">{msg.usageText}</div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="ai-loading-card">
            <Loader2 size={14} className="tab-spinner" />
            <span>Waiting for {providerLabel}...</span>
            <button
              type="button"
              className="panel-btn"
              style={{ marginLeft: 'auto', padding: '3px 8px' }}
              onClick={() => void window.zentraAPI?.ai.cancel()}
            >
              Cancel
            </button>
          </div>
        )}

        {chatError && <div className="ai-error-box">{chatError}</div>}

        <div className="ai-chip-row">
          <button
            type="button"
            className="ai-chip"
            disabled={!isConfigured || !activeTabIsWeb || isLoading}
            onClick={() => void prepareContextConfirmation('page')}
          >
            <Zap size={12} />
            Summarize this site
          </button>
          <button
            type="button"
            className="ai-chip"
            disabled={!isConfigured || !activeTabIsWeb || isLoading}
            onClick={() => void prepareContextConfirmation('selection')}
          >
            <Sparkles size={12} />
            Ask about selection
          </button>
        </div>
      </div>

      <div className="ai-footer">
        <form className="ai-input-wrap" onSubmit={handlePromptSubmit}>
          <input
            type="text"
            className="ai-input"
            disabled={!isConfigured || isLoading}
            value={promptInput}
            onChange={(event) => setPromptInput(event.target.value)}
            placeholder={
              isConfigured
                ? 'Ask AI (no page text auto-sent)...'
                : 'Configure API key to chat...'
            }
            aria-label="AI Assistant message input"
          />
          <button
            type="submit"
            className="ai-send-btn"
            disabled={!isConfigured || !promptInput.trim() || isLoading}
            title={
              isConfigured
                ? 'Send message to external AI provider'
                : 'AI provider not configured'
            }
            aria-label="Send message to AI Assistant"
          >
            <Send size={13} />
          </button>
        </form>
      </div>
    </aside>
  );
}
