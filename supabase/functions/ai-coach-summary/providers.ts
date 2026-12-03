// DINO-028 — Adapter AI tự chứa cho ai-coach-summary (không import từ thư mục khác)
import {
  buildGeminiPayload,
  buildUserTurnText,
  SUMMARY_SYSTEM_INSTRUCTION,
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
      model: string;
      url: string;
      headers: Record<string, string>;
      body: Record<string, unknown>;
    }
  | {
      ok: false;
      error: 'ai_not_configured';
    };

export function buildProviderRequest(env: ProviderEnv, prompt: PromptInput): ProviderRequestSpec {
  const rawProvider = String(env.AI_PROVIDER || 'gemini').trim().toLowerCase() || 'gemini';
  const sys = prompt.systemInstruction || SUMMARY_SYSTEM_INSTRUCTION;
  const history = (prompt.history || []).slice(-4);

  if (rawProvider === 'gemini') {
    const apiKey = String(env.GEMINI_API_KEY || '').trim();
    const model = String(env.GEMINI_MODEL || '').trim();
    if (!apiKey || !model) return { ok: false, error: 'ai_not_configured' };
    return {
      ok: true,
      provider: 'gemini',
      model,
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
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
    if (!baseUrl || !apiKey || !model) return { ok: false, error: 'ai_not_configured' };
    const messages = [
      { role: 'system', content: sys },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: buildUserTurnText(prompt.contextText, prompt.userMessage) },
    ];
    const reasoningEffort = String(env.AI_REASONING_EFFORT || 'low').trim();
    const body: Record<string, unknown> = {
      model,
      messages,
      max_tokens: 450,
      temperature: 0.3,
    };
    if (reasoningEffort) body.reasoning_effort = reasoningEffort;
    return {
      ok: true,
      provider: 'openai_compat',
      model,
      url: `${baseUrl}/chat/completions`,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body,
    };
  }

  return { ok: false, error: 'ai_not_configured' };
}

export function stripThinkBlocks(text: string): string {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<think>[\s\S]*$/i, '')
    .trim();
}

export function extractProviderReply(provider: ProviderName, payload: unknown): string {
  const data = payload as Record<string, unknown> | null;
  if (!data) return '';
  if (provider === 'openai_compat') {
    const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
    return stripThinkBlocks(String(choices?.[0]?.message?.content || ''));
  }
  const candidates = data.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
  const raw = (candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  return stripThinkBlocks(raw);
}

export type ProviderCallResult =
  | { ok: true; reply: string; model: string }
  | { ok: false; status: 503 | 502; error: 'ai_not_configured' | 'ai_busy' | 'ai_unavailable'; reason?: string };

async function attemptProviderCall(
  spec: Extract<ProviderRequestSpec, { ok: true }>,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<{ ok: true; reply: string } | { ok: false; httpStatus: number; retryable: boolean; reason: string }> {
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
  if (!reply) return { ok: false, httpStatus: 200, retryable: false, reason: `${spec.provider}_empty_reply` };
  return { ok: true, reply };
}

export async function callAiProvider(
  env: ProviderEnv,
  prompt: PromptInput,
  fetchFn: typeof fetch = fetch,
  timeoutMs = 25_000,
): Promise<ProviderCallResult> {
  const spec = buildProviderRequest(env, prompt);
  if (!spec.ok) return { ok: false, status: 503, error: 'ai_not_configured' };

  const first = await attemptProviderCall(spec, fetchFn, timeoutMs);
  if (first.ok) return { ok: true, reply: first.reply, model: spec.model };

  const fallbackModel = String(env.AI_FALLBACK_MODEL || '').trim();
  if (first.retryable && fallbackModel && fallbackModel !== spec.model) {
    const fallbackReasoning = String(env.AI_FALLBACK_REASONING_EFFORT || 'low').trim();
    const fallbackEnv: ProviderEnv = spec.provider === 'openai_compat'
      ? { ...env, AI_MODEL: fallbackModel, AI_REASONING_EFFORT: fallbackReasoning }
      : { ...env, GEMINI_MODEL: fallbackModel, AI_REASONING_EFFORT: fallbackReasoning };
    const fallbackSpec = buildProviderRequest(fallbackEnv, prompt);
    if (fallbackSpec.ok) {
      const second = await attemptProviderCall(fallbackSpec, fetchFn, timeoutMs);
      if (second.ok) return { ok: true, reply: second.reply, model: fallbackSpec.model };
      return { ok: false, status: 503, error: 'ai_busy', reason: `${second.reason}_fallback` };
    }
  }

  return {
    ok: false,
    status: 502,
    error: 'ai_unavailable',
    reason: first.reason,
  };
}
