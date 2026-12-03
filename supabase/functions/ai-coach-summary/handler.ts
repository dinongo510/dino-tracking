// DINO-028 — Logic xử lý ai-coach-summary tách khỏi Deno runtime để test trực tiếp bằng Node
import {
  buildSummaryContext,
  defaultSummaryWeekStart,
  shiftDaysISO,
  SUMMARY_SYSTEM_INSTRUCTION,
  vnDateISO,
  type WeeklySummaryContextInput,
} from './context.ts';
import { buildProviderRequest, callAiProvider, type ProviderEnv, type ProviderCallResult } from './providers.ts';

export const SUMMARY_DAILY_LIMIT = 30;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface SummaryDeps {
  getCallerProfile: (callerId: string) => Promise<{ role?: string | null } | null>;
  canAccessClient: (clientId: string) => Promise<boolean>;
  getCachedSummary: (clientId: string, weekStart: string) => Promise<{
    content: string;
    week_start: string;
    model?: string | null;
    created_at?: string;
  } | null>;
  takeQuota: (coachId: string, day: string, limit: number) => Promise<number>;
  refundQuota: (coachId: string, day: string) => Promise<void>;
  loadContextInput: (clientId: string, weekStart: string, weekEnd: string) => Promise<WeeklySummaryContextInput>;
  upsertSummary: (row: { client_id: string; week_start: string; content: string; model: string }) => Promise<{
    content: string;
    week_start: string;
    model: string;
    created_at: string;
  }>;
  callProvider?: (env: ProviderEnv, prompt: { systemInstruction: string; userMessage: string; contextText: string }) => Promise<ProviderCallResult>;
  now?: () => Date;
}

export interface HandlerOutput {
  status: number;
  body: Record<string, unknown>;
}

export async function handleSummaryRequest(
  {
    callerId,
    body,
    providerEnv,
  }: {
    callerId: string;
    body: { client_id?: unknown; week_start?: unknown; force?: unknown };
    providerEnv: ProviderEnv;
  },
  deps: SummaryDeps,
): Promise<HandlerOutput> {
  const clientId = typeof body?.client_id === 'string' ? body.client_id.trim() : '';
  if (!clientId) return { status: 400, body: { error: 'invalid_client_id' } };

  const profile = await deps.getCallerProfile(callerId);
  if (!profile || profile.role !== 'coach') {
    return { status: 403, body: { error: 'forbidden_coach_only' } };
  }

  const allowed = await deps.canAccessClient(clientId);
  if (!allowed) {
    return { status: 403, body: { error: 'forbidden_client' } };
  }

  const now = deps.now ? deps.now() : new Date();
  const rawWeek = typeof body?.week_start === 'string' ? body.week_start.trim() : '';
  if (rawWeek && !DATE_RE.test(rawWeek)) {
    return { status: 400, body: { error: 'invalid_week_start' } };
  }
  const weekStart = rawWeek || defaultSummaryWeekStart(now);
  const weekEnd = shiftDaysISO(weekStart, 6);
  const force = Boolean(body?.force);

  if (!force) {
    const cached = await deps.getCachedSummary(clientId, weekStart);
    if (cached?.content) {
      return {
        status: 200,
        body: {
          content: cached.content,
          week_start: cached.week_start || weekStart,
          model: cached.model || null,
          created_at: cached.created_at || null,
          cached: true,
        },
      };
    }
  }

  const preflight = buildProviderRequest(providerEnv, {
    systemInstruction: SUMMARY_SYSTEM_INSTRUCTION,
    userMessage: 'Tóm tắt tuần này.',
    contextText: '',
  });
  if (!preflight.ok) {
    return { status: 503, body: { error: 'ai_not_configured' } };
  }

  const todayVn = vnDateISO(now);
  const remaining = await deps.takeQuota(callerId, todayVn, SUMMARY_DAILY_LIMIT);
  if (remaining < 0) {
    return { status: 429, body: { error: 'quota_exceeded', remaining: 0 } };
  }

  try {
    const ctxInput = await deps.loadContextInput(clientId, weekStart, weekEnd);
    const contextText = buildSummaryContext(ctxInput);
    const invoke = deps.callProvider || ((e, p) => callAiProvider(e, p));
    const aiRes = await invoke(providerEnv, {
      systemInstruction: SUMMARY_SYSTEM_INSTRUCTION,
      userMessage: 'Tạo tóm tắt tuần 4 dòng cho Coach dựa trên dữ liệu trên.',
      contextText,
    });
    if (!aiRes.ok) {
      await deps.refundQuota(callerId, todayVn).catch(() => {});
      return {
        status: aiRes.status === 503 && aiRes.error === 'ai_not_configured' ? 503 : 502,
        body: { error: aiRes.error, reason: aiRes.reason || 'provider_failed' },
      };
    }

    const saved = await deps.upsertSummary({
      client_id: clientId,
      week_start: weekStart,
      content: aiRes.reply.slice(0, 4000),
      model: aiRes.model,
    });

    return {
      status: 200,
      body: {
        content: saved.content,
        week_start: saved.week_start,
        model: saved.model,
        created_at: saved.created_at,
        cached: false,
      },
    };
  } catch (err) {
    await deps.refundQuota(callerId, todayVn).catch(() => {});
    return {
      status: 502,
      body: { error: 'provider_failed', reason: err instanceof Error ? err.message : 'unknown' },
    };
  }
}
