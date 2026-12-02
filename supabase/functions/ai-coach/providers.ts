// DINO-024 — Adapter nhà cung cấp AI qua Supabase secrets (gemini | openai_compat)
import {
  buildGeminiPayload,
  buildUserTurnText,
  SYSTEM_INSTRUCTION,
  type ChatHistoryMsg,
} from './context.ts';

export interface ProviderEnv {
  AI_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  AI_BASE_URL?: string;
  AI_API_KEY?: string;
  AI_MODEL?: string;
  AI_FALLBACK_MODEL?: string;
  AI_REASONING_EFFORT?: string;
  AI_FALLBACK_REASONING_EFFORT?: string;
}

export interface PromptInput {
  systemInstruction?: string;
  history?: ChatHistoryMsg[];
  userMessage: string;
  contextText: string;
}

export type ProviderName = 'gemini' | 'openai_compat';

export type ProviderRequestSpec =
  | {
      ok: true;
      provider: ProviderName;
      url: string;
      headers: Record<string, string>;
      body: Record<string, unknown>;
    }
  | {
      ok: false;
      error: 'ai_not_configured';
    };

/** Dựng request chuẩn cho từng nhà cung cấp từ env secrets; trả lỗi ai_not_configured nếu thiếu secret. */
export function buildProviderRequest(env: ProviderEnv, prompt: PromptInput): ProviderRequestSpec {
  const rawProvider = String(env.AI_PROVIDER || 'gemini').trim().toLowerCase() || 'gemini';
  const sys = prompt.systemInstruction || SYSTEM_INSTRUCTION;
  const history = (prompt.history || []).slice(-6);

  if (rawProvider === 'gemini') {
    const apiKey = String(env.GEMINI_API_KEY || '').trim();
    const model = String(env.GEMINI_MODEL || '').trim();
    if (!apiKey || !model) {
      return { ok: false, error: 'ai_not_configured' };
    }
    return {
      ok: true,
      provider: 'gemini',
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: buildGeminiPayload({
        systemInstruction: sys,
        history,
        userMessage: prompt.userMessage,
        contextText: prompt.contextText,
      }),
    };
  }

  if (rawProvider === 'openai_compat') {
    const baseUrl = String(env.AI_BASE_URL || '').trim().replace(/\/+$/, '');
    const apiKey = String(env.AI_API_KEY || '').trim();
    const model = String(env.AI_MODEL || '').trim();
    if (!baseUrl || !apiKey || !model) {
      return { ok: false, error: 'ai_not_configured' };
    }
    const messages = [
      { role: 'system', content: sys },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: buildUserTurnText(prompt.contextText, prompt.userMessage) },
    ];
    const reasoningEffort = String(env.AI_REASONING_EFFORT || '').trim();
    const body: Record<string, unknown> = {
      model,
      messages,
      max_tokens: 1000,
      temperature: 0.4,
    };
    if (reasoningEffort) {
      body.reasoning_effort = reasoningEffort;
    }
    return {
      ok: true,
      provider: 'openai_compat',
      url: `${baseUrl}/chat/completions`,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body,
    };
  }

  return { ok: false, error: 'ai_not_configured' };
}

/** Xóa các khối <think>...</think> (kể cả khối mở không đóng ở đầu) rồi trim. */
export function stripThinkBlocks(text: string): string {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<think>[\s\S]*$/i, '')
    .trim();
}

/** Rút gọn trích text trả lời từ JSON của từng provider. */
export function extractProviderReply(provider: ProviderName, payload: unknown): string {
  const data = payload as Record<string, unknown> | null;
  if (!data) return '';
  if (provider === 'openai_compat') {
    const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
    return stripThinkBlocks(String(choices?.[0]?.message?.content || ''));
  }
  const candidates = data.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
  const raw = (candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('');
  return stripThinkBlocks(raw);
}

export type ProviderCallResult =
  | { ok: true; reply: string }
  | { ok: false; status: 503; error: 'ai_not_configured' }
  | { ok: false; status: 503; error: 'ai_busy'; reason: string }
  | { ok: false; status: 502; error: 'ai_unavailable'; reason: string };

type ActiveRequestSpec = Extract<ProviderRequestSpec, { ok: true }>;

type AttemptResult =
  | { ok: true; reply: string }
  | { ok: false; httpStatus: number; retryable: boolean; reason: string };

async function attemptProviderCall(
  spec: ActiveRequestSpec,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<AttemptResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetchFn(spec.url, {
      method: 'POST',
      headers: spec.headers,
      body: JSON.stringify(spec.body),
      signal: ctrl.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const name = err instanceof Error ? err.name : 'fetch_error';
    return { ok: false, httpStatus: 0, retryable: false, reason: `${spec.provider}_${name}` };
  }
  clearTimeout(timer);

  if (!res.ok) {
    const retryable = res.status === 429 || (res.status >= 500 && res.status <= 599);
    return { ok: false, httpStatus: res.status, retryable, reason: `${spec.provider}_http_${res.status}` };
  }

  const jsonBody = await res.json().catch(() => null);
  const reply = extractProviderReply(spec.provider, jsonBody);
  if (!reply) {
    return { ok: false, httpStatus: 200, retryable: false, reason: `${spec.provider}_empty_reply` };
  }
  return { ok: true, reply };
}

/** Gọi provider với timeout 25s; thử lại tối đa 1 lần với AI_FALLBACK_MODEL nếu gặp 429 hoặc 5xx. */
export async function callAiProvider(
  env: ProviderEnv,
  prompt: PromptInput,
  fetchFn: typeof fetch = fetch,
  timeoutMs = 25_000,
): Promise<ProviderCallResult> {
  const spec = buildProviderRequest(env, prompt);
  if (!spec.ok) {
    return { ok: false, status: 503, error: 'ai_not_configured' };
  }

  const first = await attemptProviderCall(spec, fetchFn, timeoutMs);
  if (first.ok) {
    return { ok: true, reply: first.reply };
  }

  const fallbackModel = String(env.AI_FALLBACK_MODEL || '').trim();
  const primaryModel = spec.provider === 'openai_compat'
    ? String(env.AI_MODEL || '').trim()
    : String(env.GEMINI_MODEL || '').trim();

  if (first.retryable && fallbackModel && fallbackModel !== primaryModel) {
    const fallbackReasoning = String(env.AI_FALLBACK_REASONING_EFFORT || '').trim();
    const fallbackEnv: ProviderEnv = spec.provider === 'openai_compat'
      ? { ...env, AI_MODEL: fallbackModel, AI_REASONING_EFFORT: fallbackReasoning }
      : { ...env, GEMINI_MODEL: fallbackModel, AI_REASONING_EFFORT: fallbackReasoning };
    const fallbackSpec = buildProviderRequest(fallbackEnv, prompt);
    if (fallbackSpec.ok) {
      const second = await attemptProviderCall(fallbackSpec, fetchFn, timeoutMs);
      if (second.ok) {
        return { ok: true, reply: second.reply };
      }
      return { ok: false, status: 503, error: 'ai_busy', reason: `${second.reason}_fallback` };
    }
  }

  if (first.httpStatus === 429) {
    return { ok: false, status: 503, error: 'ai_busy', reason: first.reason };
  }
  return { ok: false, status: 502, error: 'ai_unavailable', reason: first.reason };
}
