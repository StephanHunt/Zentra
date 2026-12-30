import type {
  AIAskRequest,
  AIAskResponse,
  AIAttachedContext,
  AIProviderId,
} from '../../../shared/types.ts';

export interface AIProviderDefaults {
  label: string;
  baseUrl: string;
  model: string;
}

export const AI_PROVIDER_DEFAULTS: Record<AIProviderId, AIProviderDefaults> = {
  'openai-compatible': {
    label: 'OpenAI-Compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
};

const SYSTEM_INSTRUCTION =
  'You are a concise, helpful assistant inside the Zentra desktop browser. Answer clearly and accurately. If page content is provided, ground your answer in it and say when something is not present in the provided text.';

export function isAllowedAIEndpointUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') {
      return true;
    }
    if (parsed.protocol === 'http:') {
      const host = parsed.hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    }
    return false;
  } catch {
    return false;
  }
}

export function buildUserPromptWithContext(
  prompt: string,
  attachedContext?: AIAttachedContext | null,
): string {
  if (!attachedContext || !attachedContext.text.trim()) {
    return prompt.trim();
  }
  const label =
    attachedContext.mode === 'selection'
      ? 'Selected text from webpage'
      : 'Webpage content';
  return [
    `${label}:`,
    `Title: ${attachedContext.title}`,
    `URL: ${attachedContext.url}`,
    '---',
    attachedContext.text.trim(),
    '---',
    '',
    `User request: ${prompt.trim()}`,
  ].join('\n');
}

function sanitizeErrorMessage(message: string, apiKey: string): string {
  if (!apiKey) {
    return message.slice(0, 400);
  }
  return message.replaceAll(apiKey, '[REDACTED]').slice(0, 400);
}

export interface AIProviderCompleteParams {
  config: { model: string; baseUrl: string };
  apiKey: string;
  request: AIAskRequest;
  signal: AbortSignal;
  fetchImpl: typeof fetch;
}

export interface AIProvider {
  readonly id: AIProviderId;
  complete(params: AIProviderCompleteParams): Promise<AIAskResponse>;
}

export class OpenAICompatibleProvider implements AIProvider {
  readonly id: AIProviderId = 'openai-compatible';

  async complete(params: AIProviderCompleteParams): Promise<AIAskResponse> {
    const baseUrl = params.config.baseUrl.replace(/\/+$/, '');
    const endpoint = `${baseUrl}/chat/completions`;

    const messages: Array<{
      role: 'system' | 'user' | 'assistant';
      content: string;
    }> = [{ role: 'system', content: SYSTEM_INSTRUCTION }];

    for (const item of params.request.history ?? []) {
      messages.push({ role: item.role, content: item.content });
    }

    messages.push({
      role: 'user',
      content: buildUserPromptWithContext(
        params.request.prompt,
        params.request.attachedContext,
      ),
    });

    const response = await params.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.config.model,
        messages,
      }),
      signal: params.signal,
    });

    if (!response.ok) {
      const rawBody = await response.text().catch(() => '');
      let detail = `HTTP ${response.status}`;
      try {
        const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
        if (parsed.error?.message) {
          detail = `HTTP ${response.status}: ${parsed.error.message}`;
        }
      } catch {
        if (rawBody.trim()) {
          detail = `HTTP ${response.status}: ${rawBody.trim()}`;
        }
      }
      throw new Error(sanitizeErrorMessage(detail, params.apiKey));
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
      model?: string;
    };

    const reply = data.choices?.[0]?.message?.content?.trim();
    if (!reply) {
      throw new Error('The AI provider returned an empty response.');
    }

    return {
      reply,
      provider: this.id,
      model: data.model ?? params.config.model,
      usage: data.usage
        ? {
            promptTokens: data.usage.prompt_tokens,
            completionTokens: data.usage.completion_tokens,
            totalTokens: data.usage.total_tokens,
          }
        : undefined,
    };
  }
}

export class GeminiProvider implements AIProvider {
  readonly id: AIProviderId = 'gemini';

  async complete(params: AIProviderCompleteParams): Promise<AIAskResponse> {
    const baseUrl = params.config.baseUrl.replace(/\/+$/, '');
    const endpoint = `${baseUrl}/models/${encodeURIComponent(params.config.model)}:generateContent`;

    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<{ text: string }>;
    }> = [];

    for (const item of params.request.history ?? []) {
      contents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.content }],
      });
    }

    contents.push({
      role: 'user',
      parts: [
        {
          text: buildUserPromptWithContext(
            params.request.prompt,
            params.request.attachedContext,
          ),
        },
      ],
    });

    // Security: pass API key in header rather than query string.
    const response = await params.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents,
      }),
      signal: params.signal,
    });

    if (!response.ok) {
      const rawBody = await response.text().catch(() => '');
      let detail = `HTTP ${response.status}`;
      try {
        const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
        if (parsed.error?.message) {
          detail = `HTTP ${response.status}: ${parsed.error.message}`;
        }
      } catch {
        if (rawBody.trim()) {
          detail = `HTTP ${response.status}: ${rawBody.trim()}`;
        }
      }
      throw new Error(sanitizeErrorMessage(detail, params.apiKey));
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    };

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const reply = parts
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('')
      .trim();

    if (!reply) {
      throw new Error('Gemini returned an empty response.');
    }

    return {
      reply,
      provider: this.id,
      model: params.config.model,
      usage: data.usageMetadata
        ? {
            promptTokens: data.usageMetadata.promptTokenCount,
            completionTokens: data.usageMetadata.candidatesTokenCount,
            totalTokens: data.usageMetadata.totalTokenCount,
          }
        : undefined,
    };
  }
}
