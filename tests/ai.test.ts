import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { DatabaseManager } from '../src/main/database/Database.ts';
import {
  GeminiProvider,
  isAllowedAIEndpointUrl,
  OpenAICompatibleProvider,
} from '../src/main/services/ai/AIProvider.ts';
import { AIService, type SecretStore } from '../src/main/services/AIService.ts';

function createMockSecretStore(
  available: boolean,
  options?: { shouldReEncrypt?: boolean },
): SecretStore {
  return {
    isAsyncEncryptionAvailable: async () => available,
    encryptStringAsync: async (plain) => Buffer.from(`ENC:${plain}`, 'utf8'),
    decryptStringAsync: async (cipher) => {
      const str = cipher.toString('utf8');
      if (!str.startsWith('ENC:')) {
        throw new Error('Bad cipher');
      }
      return {
        result: str.slice(4),
        shouldReEncrypt: Boolean(options?.shouldReEncrypt),
      };
    },
  };
}

describe('isAllowedAIEndpointUrl', () => {
  it('allows https and local loopback http endpoints only', () => {
    assert.equal(isAllowedAIEndpointUrl('https://api.openai.com/v1'), true);
    assert.equal(isAllowedAIEndpointUrl('http://localhost:11434/v1'), true);
    assert.equal(isAllowedAIEndpointUrl('http://127.0.0.1:8000/v1'), true);
    assert.equal(isAllowedAIEndpointUrl('http://example.com/v1'), false);
    assert.equal(isAllowedAIEndpointUrl('file:///etc/passwd'), false);
    assert.equal(isAllowedAIEndpointUrl('javascript:alert(1)'), false);
  });
});

describe('AI providers', () => {
  it('OpenAICompatibleProvider sends Authorization Bearer header and parses reply + usage', async () => {
    const provider = new OpenAICompatibleProvider();
    let capturedUrl = '';
    let capturedAuth = '';
    let capturedBody = '';

    const mockFetch: typeof fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedAuth = String(
        (init?.headers as Record<string, string>)?.Authorization ?? '',
      );
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          model: 'gpt-4o-mini',
          choices: [{ message: { content: 'Summary ok.' } }],
          usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const result = await provider.complete({
      config: { model: 'gpt-4o-mini', baseUrl: 'https://api.example.com/v1/' },
      apiKey: 'sk-test-secret',
      request: {
        prompt: 'Summarize',
        attachedContext: {
          mode: 'page',
          title: 'Example',
          url: 'https://example.com/',
          text: 'Hello world',
        },
      },
      signal: new AbortController().signal,
      fetchImpl: mockFetch,
    });

    assert.equal(capturedUrl, 'https://api.example.com/v1/chat/completions');
    assert.equal(capturedAuth, 'Bearer sk-test-secret');
    assert.ok(capturedBody.includes('Hello world'));
    assert.equal(result.reply, 'Summary ok.');
    assert.equal(result.usage?.totalTokens, 16);
  });

  it('GeminiProvider sends key via x-goog-api-key header (never in URL) and redacts error keys', async () => {
    const provider = new GeminiProvider();
    let capturedUrl = '';
    let capturedKeyHeader = '';

    const mockFetchOk: typeof fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedKeyHeader = String(
        (init?.headers as Record<string, string>)?.['x-goog-api-key'] ?? '',
      );
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Gemini answer.' }] } }],
          usageMetadata: { totalTokenCount: 25 },
        }),
        { status: 200 },
      );
    };

    const ok = await provider.complete({
      config: {
        model: 'gemini-2.5-flash',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      },
      apiKey: 'gem-secret-key',
      request: { prompt: 'Hi' },
      signal: new AbortController().signal,
      fetchImpl: mockFetchOk,
    });

    assert.ok(!capturedUrl.includes('gem-secret-key'));
    assert.equal(capturedKeyHeader, 'gem-secret-key');
    assert.equal(ok.reply, 'Gemini answer.');
    assert.equal(ok.usage?.totalTokens, 25);

    const mockFetchErr: typeof fetch = async () =>
      new Response(
        JSON.stringify({ error: { message: 'Invalid key gem-secret-key' } }),
        { status: 401 },
      );

    await assert.rejects(
      () =>
        provider.complete({
          config: {
            model: 'gemini-2.5-flash',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          },
          apiKey: 'gem-secret-key',
          request: { prompt: 'Hi' },
          signal: new AbortController().signal,
          fetchImpl: mockFetchErr,
        }),
      (err: Error) => {
        assert.ok(!err.message.includes('gem-secret-key'));
        assert.ok(err.message.includes('[REDACTED]'));
        return true;
      },
    );
  });
});

describe('AIService', () => {
  it('refuses unconfigured ask, encrypts keys via async safeStorage, re-encrypts on rotation, and clears cleanly', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zentra-ai-test-'));
    const dbPath = path.join(tmpDir, 'zentra.db');

    try {
      const db1 = new DatabaseManager(dbPath);
      const service1 = new AIService({
        db: db1.connection,
        secretStore: createMockSecretStore(true),
      });

      const unconfigured = await service1.ask('win-1', { prompt: 'Hello' });
      assert.equal(unconfigured.ok, false);

      const saved = await service1.updateConfig({
        provider: 'gemini',
        apiKey: 'super-secret-token',
      });
      assert.equal(saved.ok, true);
      if (saved.ok) {
        assert.equal(saved.data.hasApiKey, true);
        assert.equal(saved.data.keyStorageMode, 'os-safe-storage');
        assert.ok(!JSON.stringify(saved.data).includes('super-secret-token'));
      }

      // Raw DB row must NOT contain plaintext API key
      const row = db1.connection
        .prepare("SELECT value FROM app_state WHERE key = 'ai.key.gemini'")
        .get() as { value: string };
      assert.ok(row.value.length > 0);
      assert.ok(!row.value.includes('super-secret-token'));
      db1.close();

      // Reopen DB with shouldReEncrypt=true and mock fetch to verify rotation path
      const db2 = new DatabaseManager(dbPath);
      let reEncryptedCount = 0;
      const rotatingStore: SecretStore = {
        isAsyncEncryptionAvailable: async () => true,
        encryptStringAsync: async (plain) => {
          reEncryptedCount += 1;
          return Buffer.from(`ENC:${plain}`, 'utf8');
        },
        decryptStringAsync: async (cipher) => ({
          result: cipher.toString('utf8').slice(4),
          shouldReEncrypt: true,
        }),
      };
      const service2 = new AIService({
        db: db2.connection,
        secretStore: rotatingStore,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Rotated OK' }] } }],
            }),
            { status: 200 },
          ),
      });
      assert.equal((await service2.getPublicConfig()).hasApiKey, true);

      const rotatedAsk = await service2.ask('win-2', { prompt: 'Ping' });
      assert.equal(rotatedAsk.ok, true);
      assert.equal(reEncryptedCount, 1);

      // Clear key
      const cleared = await service2.updateConfig({ clearApiKey: true });
      assert.equal(cleared.ok, true);
      assert.equal((await service2.getPublicConfig()).hasApiKey, false);
      db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('never writes plaintext API keys to SQLite when safeStorage is unavailable', async () => {
    const db = new DatabaseManager(':memory:');
    try {
      const service = new AIService({
        db: db.connection,
        secretStore: createMockSecretStore(false),
      });
      const res = await service.updateConfig({
        provider: 'openai-compatible',
        apiKey: 'mem-only-key',
      });
      assert.equal(res.ok, true);
      assert.equal(
        (await service.getPublicConfig()).keyStorageMode,
        'session-memory',
      );

      const row = db.connection
        .prepare(
          "SELECT value FROM app_state WHERE key = 'ai.key.openai-compatible'",
        )
        .get();
      assert.equal(row, undefined);
    } finally {
      db.close();
    }
  });
});
