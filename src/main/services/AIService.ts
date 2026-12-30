import type { DatabaseSync } from 'node:sqlite';
import type {
  AIAskRequest,
  AIAskResponse,
  AIConfigPublic,
  AIConfigUpdateInput,
  AIKeyStorageMode,
  AIProviderId,
  ServiceResult,
} from '../../shared/types.ts';
import {
  AI_PROVIDER_DEFAULTS,
  type AIProvider,
  GeminiProvider,
  isAllowedAIEndpointUrl,
  OpenAICompatibleProvider,
} from './ai/AIProvider.ts';

const AI_CONFIG_KEY = 'ai.config';
const AI_KEY_PREFIX = 'ai.key.';
const REQUEST_TIMEOUT_MS = 45_000;

export interface SecretStore {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(plainText: string): Promise<Buffer>;
  decryptStringAsync(
    encrypted: Buffer,
  ): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

interface StoredAIConfig {
  provider: AIProviderId;
  model: string;
  baseUrl: string;
}

export class AIService {
  private readonly db: DatabaseSync;
  private readonly secretStore: SecretStore;
  private readonly fetchImpl: typeof fetch;
  private readonly providers: Record<AIProviderId, AIProvider>;
  private readonly sessionKeys = new Map<AIProviderId, string>();
  private readonly activeRequests = new Map<string, AbortController>();
  private config: StoredAIConfig;

  constructor(options: {
    db: DatabaseSync;
    secretStore: SecretStore;
    fetchImpl?: typeof fetch;
  }) {
    this.db = options.db;
    this.secretStore = options.secretStore;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.providers = {
      'openai-compatible': new OpenAICompatibleProvider(),
      gemini: new GeminiProvider(),
    };
    this.config = this.loadConfig();
  }

  async getPublicConfig(): Promise<AIConfigPublic> {
    const safeStorageAvailable = await this.isEncryptionAvailable();
    const keyInfo = this.getStoredKeyInfo(
      this.config.provider,
      safeStorageAvailable,
    );
    return {
      provider: this.config.provider,
      model: this.config.model,
      baseUrl: this.config.baseUrl,
      hasApiKey: keyInfo.exists,
      keyStorageMode: keyInfo.mode,
      safeStorageAvailable,
    };
  }

  async updateConfig(
    input: AIConfigUpdateInput,
  ): Promise<ServiceResult<AIConfigPublic>> {
    const nextProvider = input.provider ?? this.config.provider;
    const providerChanged = nextProvider !== this.config.provider;
    const defaults = AI_PROVIDER_DEFAULTS[nextProvider];

    const nextModel =
      input.model !== undefined
        ? input.model.trim() || defaults.model
        : providerChanged
          ? defaults.model
          : this.config.model;

    const rawBaseUrl =
      input.baseUrl !== undefined
        ? input.baseUrl.trim() || defaults.baseUrl
        : providerChanged
          ? defaults.baseUrl
          : this.config.baseUrl;

    if (!isAllowedAIEndpointUrl(rawBaseUrl)) {
      return {
        ok: false,
        error:
          'Endpoint URL must use https:// (or http://localhost / http://127.0.0.1 for local servers).',
      };
    }

    if (input.clearApiKey) {
      this.clearKey(nextProvider);
    } else if (input.apiKey !== undefined) {
      const trimmedKey = input.apiKey.trim();
      if (trimmedKey.length > 0) {
        await this.saveKey(nextProvider, trimmedKey);
      }
    }

    this.config = {
      provider: nextProvider,
      model: nextModel,
      baseUrl: rawBaseUrl.replace(/\/+$/, ''),
    };
    this.writeStateValue(AI_CONFIG_KEY, JSON.stringify(this.config));
    return { ok: true, data: await this.getPublicConfig() };
  }

  async ask(
    windowId: string,
    request: AIAskRequest,
  ): Promise<ServiceResult<AIAskResponse>> {
    const apiKey = await this.loadDecryptedKey(this.config.provider);
    if (!apiKey) {
      return {
        ok: false,
        error:
          'AI provider is not configured. Add an API key in AI Settings first.',
      };
    }

    this.cancel(windowId);
    const controller = new AbortController();
    this.activeRequests.set(windowId, controller);

    const timeoutId = setTimeout(() => {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const provider = this.providers[this.config.provider];
      const response = await provider.complete({
        config: {
          model: this.config.model,
          baseUrl: this.config.baseUrl,
        },
        apiKey,
        request,
        signal: controller.signal,
        fetchImpl: this.fetchImpl,
      });
      return { ok: true, data: response };
    } catch (error) {
      if (controller.signal.aborted) {
        return { ok: false, error: 'AI request was cancelled or timed out.' };
      }
      const message =
        error instanceof Error ? error.message : 'AI request failed.';
      return {
        ok: false,
        error: message.replaceAll(apiKey, '[REDACTED]'),
      };
    } finally {
      clearTimeout(timeoutId);
      if (this.activeRequests.get(windowId) === controller) {
        this.activeRequests.delete(windowId);
      }
    }
  }

  cancel(windowId: string): void {
    const active = this.activeRequests.get(windowId);
    if (active) {
      active.abort();
      this.activeRequests.delete(windowId);
    }
  }

  cancelAll(): void {
    for (const controller of this.activeRequests.values()) {
      controller.abort();
    }
    this.activeRequests.clear();
  }

  private async isEncryptionAvailable(): Promise<boolean> {
    try {
      return await this.secretStore.isAsyncEncryptionAvailable();
    } catch {
      return false;
    }
  }

  private async saveKey(provider: AIProviderId, apiKey: string): Promise<void> {
    if (await this.isEncryptionAvailable()) {
      const cipher = await this.secretStore.encryptStringAsync(apiKey);
      this.writeStateValue(
        `${AI_KEY_PREFIX}${provider}`,
        cipher.toString('base64'),
      );
      this.sessionKeys.delete(provider);
      return;
    }
    // Security invariant: never write plaintext API keys to SQLite when OS encryption is unavailable.
    this.deleteStateValue(`${AI_KEY_PREFIX}${provider}`);
    this.sessionKeys.set(provider, apiKey);
  }

  private clearKey(provider: AIProviderId): void {
    this.sessionKeys.delete(provider);
    this.deleteStateValue(`${AI_KEY_PREFIX}${provider}`);
  }

  private getStoredKeyInfo(
    provider: AIProviderId,
    safeStorageAvailable: boolean,
  ): {
    exists: boolean;
    mode: AIKeyStorageMode;
  } {
    if (this.sessionKeys.has(provider)) {
      return { exists: true, mode: 'session-memory' };
    }
    const encryptedBase64 = this.readStateValue(`${AI_KEY_PREFIX}${provider}`);
    if (encryptedBase64 && safeStorageAvailable) {
      return { exists: true, mode: 'os-safe-storage' };
    }
    return { exists: false, mode: 'none' };
  }

  private async loadDecryptedKey(
    provider: AIProviderId,
  ): Promise<string | null> {
    const sessionKey = this.sessionKeys.get(provider);
    if (sessionKey) {
      return sessionKey;
    }
    const encryptedBase64 = this.readStateValue(`${AI_KEY_PREFIX}${provider}`);
    if (!encryptedBase64 || !(await this.isEncryptionAvailable())) {
      return null;
    }
    try {
      const buffer = Buffer.from(encryptedBase64, 'base64');
      const { result, shouldReEncrypt } =
        await this.secretStore.decryptStringAsync(buffer);
      const decrypted = result.trim();
      if (!decrypted) {
        return null;
      }
      if (shouldReEncrypt) {
        const rotated = await this.secretStore.encryptStringAsync(decrypted);
        this.writeStateValue(
          `${AI_KEY_PREFIX}${provider}`,
          rotated.toString('base64'),
        );
      }
      return decrypted;
    } catch {
      return null;
    }
  }

  private loadConfig(): StoredAIConfig {
    const defaults: StoredAIConfig = {
      provider: 'openai-compatible',
      model: AI_PROVIDER_DEFAULTS['openai-compatible'].model,
      baseUrl: AI_PROVIDER_DEFAULTS['openai-compatible'].baseUrl,
    };

    const raw = this.readStateValue(AI_CONFIG_KEY);
    if (!raw) {
      return defaults;
    }

    try {
      const parsed = JSON.parse(raw) as Partial<StoredAIConfig>;
      const provider: AIProviderId =
        parsed.provider === 'gemini' ? 'gemini' : 'openai-compatible';
      const providerDefaults = AI_PROVIDER_DEFAULTS[provider];
      const model =
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : providerDefaults.model;
      const baseUrl =
        typeof parsed.baseUrl === 'string' &&
        isAllowedAIEndpointUrl(parsed.baseUrl)
          ? parsed.baseUrl.trim().replace(/\/+$/, '')
          : providerDefaults.baseUrl;
      return { provider, model, baseUrl };
    } catch {
      return defaults;
    }
  }

  private readStateValue(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM app_state WHERE key = ?')
      .get(key) as { value: string } | undefined;
    return row ? String(row.value) : null;
  }

  private writeStateValue(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO app_state (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, value, Date.now());
  }

  private deleteStateValue(key: string): void {
    this.db.prepare('DELETE FROM app_state WHERE key = ?').run(key);
  }
}
