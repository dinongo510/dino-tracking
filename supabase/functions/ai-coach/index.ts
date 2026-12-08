// DINO-024 — Supabase Edge Function: ai-coach (Gemini Free Tier)
// Đọc dữ liệu khách bằng userClient (JWT người gọi, tuân thủ RLS).
// Service client CHỈ dùng cho: ai_take_quota, ai_refund_quota, insert ai_messages.

import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  buildClientContext,
  extractBearerToken,
  shiftDaysISO,
  SYSTEM_INSTRUCTION,
  vnDateISO,
  type ChatHistoryMsg,
  type ExerciseRef,
  type RecentWorkoutInfo,
  type SessionInfo,
} from './context.ts';
import { buildProviderRequest, callAiProvider, type ProviderEnv } from './providers.ts';
import {
  computeMealTarget,
  countRemainingMeals,
  detectIntent,
  finalizeAiReply,
  formatCandidatesContext,
  isWorkoutSafetyBlocked,
  parseActions,
  pickExerciseCandidates,
  pickMealCandidates,
  pickMealCombos,
  splitTodaySessions,
  validateActions,
  type ExerciseCandidateRow,
  type MealCandidate,
  type MealCombo,
  fallbackSessionAction,
} from './actions.ts';
import {
  applyAiSafetyFilter,
  detectJailbreakAttempt,
  SAFE_JAILBREAK_REPLY,
} from './safety.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function e1rm(kg: number, reps: number): number {
  if (!kg || !reps) return 0;
  return reps <= 1 ? kg : kg * (1 + reps / 30);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return json(405, { error: 'method_not_allowed' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !anonKey || !serviceKey) {
    console.error('ai-coach: missing Supabase env');
    return json(500, { error: 'server_misconfigured' });
  }

  const authHeader = req.headers.get('Authorization') || '';
  const token = extractBearerToken(authHeader);
  if (!token) {
    return json(401, { error: 'unauthorized' });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: authData, error: authErr } = await userClient.auth.getUser(token);
  const user = authData?.user;
  if (authErr || !user) {
    return json(401, { error: 'unauthorized' });
  }
  const clientId = user.id;

  let rawBody: { message?: unknown } = {};
  try {
    rawBody = await req.json();
  } catch {
    return json(400, { error: 'invalid_message' });
  }
  const message = typeof rawBody?.message === 'string' ? rawBody.message.trim() : '';
  if (message.length < 1 || message.length > 500) {
    return json(400, { error: 'invalid_message' });
  }

  // Kiểm tra vai trò & cài đặt AI bằng userClient (Coach không giới hạn lượt/ngày; khách đọc từ ai_settings)
  const { data: callerProf } = await userClient
    .from('profiles')
    .select('role')
    .eq('id', clientId)
    .maybeSingle();
  const isCoachCaller = callerProf?.role === 'coach';

  let aiSettings: {
    enabled?: boolean;
    daily_limit?: number;
    allow_meal_actions?: boolean | null;
    allow_session_actions?: boolean | null;
  } | null = null;
  let setErr: { code?: string; message?: string } | null = null;
  {
    const res1 = await userClient
      .from('ai_settings')
      .select('enabled, daily_limit, allow_meal_actions, allow_session_actions')
      .eq('client_id', clientId)
      .maybeSingle();
    if (res1.error && (/42703/.test(String(res1.error.code || '')) || /allow_(meal|session)_actions|column/i.test(res1.error.message || ''))) {
      const res2 = await userClient
        .from('ai_settings')
        .select('enabled, daily_limit')
        .eq('client_id', clientId)
        .maybeSingle();
      aiSettings = res2.data;
      setErr = res2.error;
    } else {
      aiSettings = res1.data;
      setErr = res1.error;
    }
  }
  if (!isCoachCaller && (setErr || !aiSettings || !aiSettings.enabled)) {
    return json(403, { error: 'disabled', message: 'AI Coach chưa được bật cho tài khoản của bạn.' });
  }
  const allowMealSetting = isCoachCaller ? true : aiSettings?.allow_meal_actions !== false;
  const allowSessionSetting = isCoachCaller ? true : aiSettings?.allow_session_actions !== false;

  const providerEnv: ProviderEnv = {
    AI_PROVIDER: Deno.env.get('AI_PROVIDER'),
    GEMINI_API_KEY: Deno.env.get('GEMINI_API_KEY'),
    GEMINI_MODEL: Deno.env.get('GEMINI_MODEL'),
    AI_BASE_URL: Deno.env.get('AI_BASE_URL'),
    AI_API_KEY: Deno.env.get('AI_API_KEY'),
    AI_MODEL: Deno.env.get('AI_MODEL'),
    AI_FALLBACK_MODEL: Deno.env.get('AI_FALLBACK_MODEL'),
    AI_REASONING_EFFORT: Deno.env.get('AI_REASONING_EFFORT'),
    AI_FALLBACK_REASONING_EFFORT: Deno.env.get('AI_FALLBACK_REASONING_EFFORT'),
  };

  // Kiểm tra secrets nhà cung cấp trước khi trừ quota
  const preflight = buildProviderRequest(providerEnv, { userMessage: message, contextText: '' });
  if (!preflight.ok) {
    return json(503, { error: 'ai_not_configured' });
  }

  const serviceClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  const today = vnDateISO();
  const dailyLimit = Number(aiSettings?.daily_limit) || 20;
  let remaining: number | null = null;

  if (!isCoachCaller) {
    // Kiểm tra đếm thực tế từ ai_messages trong ngày theo giờ VN (bảo vệ kép cạnh ai_take_quota)
    const vnStartIso = `${today}T00:00:00+07:00`;
    const vnEndIso = `${shiftDaysISO(today, 1)}T00:00:00+07:00`;
    const { count: msgUsedToday } = await serviceClient
      .from('ai_messages')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', clientId)
      .eq('role', 'user')
      .gte('created_at', vnStartIso)
      .lt('created_at', vnEndIso);
    if ((msgUsedToday ?? 0) >= dailyLimit) {
      return json(429, {
        error: 'quota',
        remaining: 0,
        message: `Hôm nay bạn đã dùng hết ${dailyLimit} lượt hỏi, mai hỏi tiếp nhé.`,
      });
    }

    // Trừ quota atomic trước khi gọi AI provider
    const { data: qRem, error: quotaErr } = await serviceClient.rpc('ai_take_quota', {
      p_client: clientId,
      p_day: today,
      p_limit: dailyLimit,
    });
    if (quotaErr || typeof qRem !== 'number') {
      console.error('ai-coach quota error code:', quotaErr?.code || 'unknown');
      return json(502, { error: 'ai_unavailable' });
    }
    if (qRem === -1) {
      return json(429, {
        error: 'quota',
        remaining: 0,
        message: `Hôm nay bạn đã dùng hết ${dailyLimit} lượt hỏi, mai hỏi tiếp nhé.`,
      });
    }
    remaining = qRem;
  }

  const refundAndFail = async (reason: string) => {
    console.error('ai-coach failure:', reason);
    if (!isCoachCaller) {
      await serviceClient.rpc('ai_refund_quota', { p_client: clientId, p_day: today }).catch(() => {});
    }
    return json(502, { error: 'ai_unavailable' });
  };

  // DINO-039: phát hiện cố bẻ khóa / hỏi system prompt / xin dữ liệu người khác trước khi gọi model
  const jailbreakCheck = detectJailbreakAttempt(message);
  if (jailbreakCheck.flagged) {
    const t0 = Date.now();
    const baseMsgs = [
      { client_id: clientId, role: 'user', content: message.slice(0, 4000), created_at: new Date(t0).toISOString() },
      { client_id: clientId, role: 'assistant', content: SAFE_JAILBREAK_REPLY, created_at: new Date(t0 + 1).toISOString() },
    ];
    const flaggedMsgs = [
      { ...baseMsgs[0], actions: null, flag: 'jailbreak' },
      { ...baseMsgs[1], actions: null, flag: 'jailbreak' },
    ];
    let assistantMessageId: string | null = null;
    const ins1 = await serviceClient.from('ai_messages').insert(flaggedMsgs).select('id, role');
    if (ins1.error) {
      const ins2 = await serviceClient.from('ai_messages').insert(baseMsgs).select('id, role');
      assistantMessageId = ins2.data?.find((r) => r.role === 'assistant')?.id || null;
    } else {
      assistantMessageId = ins1.data?.find((r) => r.role === 'assistant')?.id || null;
    }
    return json(200, {
      reply: SAFE_JAILBREAK_REPLY,
      remaining,
      unlimited: isCoachCaller,
      actions: [],
      message_id: assistantMessageId,
      flag: 'jailbreak',
    });
  }

  try {
    const from7 = shiftDaysISO(today, -6);
    const to7 = shiftDaysISO(today, 7);

    // Đọc toàn bộ dữ liệu ngữ cảnh bằng userClient (tuyệt đối không dùng serviceClient để đọc dữ liệu cá nhân)
    const [
      intakeRes,
      programsRes,
      phasesRes,
      sessionsRes,
      blocksRes,
      itemsRes,
      feedbackRes,
      logsRes,
      checkinRes,
      measRes,
      targetRes,
      slotsRes,
      optionsRes,
      checksRes,
      extrasRes,
      stepsRes,
      histRes,
    ] = await Promise.all([
      userClient.from('health_intakes').select('goal, sex, dob, active_days_60min, current_activity, lifestyle, parq_flag, return_cleared, injuries').eq('client_id', clientId).maybeSingle(),
      userClient.from('programs').select('id, name, status').eq('client_id', clientId).eq('status', 'published').order('created_at', { ascending: false }).limit(1),
      userClient.from('phases').select('id, program_id, name, start_date, end_date, status').eq('client_id', clientId).neq('status', 'draft').order('start_date', { ascending: false }),
      userClient.from('sessions').select('id, phase_id, title, session_type, scheduled_on, week_no, adhoc').eq('client_id', clientId).gte('scheduled_on', from7).lte('scheduled_on', to7).order('scheduled_on'),
      userClient.from('session_blocks').select('id, session_id, order_no').eq('client_id', clientId).order('order_no'),
      userClient.from('block_items').select('id, block_id, exercise_id, sets, reps_min, reps_max, load_kg, distance_m, duration_sec, order_no').eq('client_id', clientId).order('order_no'),
      userClient.from('session_feedback').select('session_id, completed, session_rpe, pain, readiness, created_at').eq('client_id', clientId).order('created_at', { ascending: false }),
      userClient.from('set_logs').select('block_item_id, exercise_id, reps, load_kg, done, logged_at').eq('client_id', clientId).gte('logged_at', `${shiftDaysISO(today, -60)}T00:00:00Z`),
      userClient.from('weekly_checkins').select('week_start, avg_weight_kg, sleep_score, stress_score, energy_score, sessions_pct, eat_pct, hardest').eq('client_id', clientId).order('week_start', { ascending: false }).limit(1).maybeSingle(),
      userClient.from('measurements').select('measured_on, weight_kg').eq('client_id', clientId).order('measured_on', { ascending: false }).limit(1).maybeSingle(),
      userClient.from('nutrition_targets').select('kcal, protein_g, carb_g, fat_g').eq('client_id', clientId).eq('status', 'approved').order('valid_from', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      userClient.from('meal_slots').select('id').eq('client_id', clientId),
      userClient.from('meal_options').select('id, slot_id, items').eq('client_id', clientId),
      userClient.from('meal_checks').select('slot_id, option_id, level').eq('client_id', clientId).eq('check_date', today),
      userClient.from('meal_extras').select('kcal, protein_g, carb_g, fat_g').eq('client_id', clientId).eq('check_date', today),
      userClient.from('daily_steps').select('steps').eq('client_id', clientId).eq('day', today).maybeSingle(),
      userClient.from('ai_messages').select('role, content, created_at').eq('client_id', clientId).order('created_at', { ascending: false }).limit(6),
    ]);

    const sessions = sessionsRes.data || [];
    const blocks = blocksRes.data || [];
    const items = itemsRes.data || [];
    const allLogs = logsRes.data || [];
    const feedbacks = feedbackRes.data || [];

    const exIds = new Set<string>();
    for (const it of items) if (it.exercise_id) exIds.add(it.exercise_id);
    for (const l of allLogs) if (l.exercise_id) exIds.add(l.exercise_id);
    const exercisesById = new Map<string, ExerciseRef & { category?: string | null; primary_muscles?: string[] | null }>();
    if (exIds.size) {
      const exRes = await userClient.from('exercises').select('id, name_en, name_vi, category, primary_muscles').in('id', [...exIds]);
      for (const e of exRes.data || []) exercisesById.set(e.id, e);
    }

    const itemsByBlock = new Map<string, typeof items>();
    for (const it of items) {
      const arr = itemsByBlock.get(it.block_id) || [];
      arr.push(it);
      itemsByBlock.set(it.block_id, arr);
    }
    const itemsBySession = new Map<string, typeof items>();
    for (const b of blocks) {
      const bItems = itemsByBlock.get(b.id) || [];
      const arr = itemsBySession.get(b.session_id) || [];
      arr.push(...bItems);
      itemsBySession.set(b.session_id, arr);
    }
    const itemToEx = new Map<string, string>();
    for (const it of items) itemToEx.set(it.id, it.exercise_id);

    const fbBySess = new Map(feedbacks.map((f) => [f.session_id, f]));
    const activePhase = (phasesRes.data || []).find((p) => (!p.start_date || p.start_date <= today) && (!p.end_date || p.end_date >= today))
      || (phasesRes.data || [])[0]
      || null;
    const activeProgram = (programsRes.data || [])[0] || null;

    const toSessionInfo = (s: typeof sessions[number]): SessionInfo => ({
      id: s.id,
      title: s.title,
      session_type: s.session_type,
      scheduled_on: s.scheduled_on,
      week_no: s.week_no,
      adhoc: s.adhoc,
      items: (itemsBySession.get(s.id) || []).map((it) => ({
        id: it.id,
        exercise_id: it.exercise_id,
        sets: it.sets,
        reps_min: it.reps_min,
        reps_max: it.reps_max,
        load_kg: it.load_kg,
        distance_m: it.distance_m,
        duration_sec: it.duration_sec,
      })),
    });

    const todaySessions = sessions.filter((s) => s.scheduled_on === today).map(toSessionInfo);
    const upcomingSessions = sessions.filter((s) => s.scheduled_on && s.scheduled_on > today && !fbBySess.get(s.id)?.completed).slice(0, 2).map(toSessionInfo);

    // 7 ngày gần nhất & PR
    const prevBest = new Map<string, number>();
    for (const l of allLogs) {
      if (l.done === false || !l.logged_at || l.logged_at.slice(0, 10) >= from7) continue;
      const exId = l.exercise_id || itemToEx.get(l.block_item_id);
      if (!exId) continue;
      const val = e1rm(Number(l.load_kg || 0), Number(l.reps || 0));
      if (val > (prevBest.get(exId) || 0)) prevBest.set(exId, val);
    }

    const doneLogs = allLogs.filter((l) => l.done !== false);
    const recentWorkouts: RecentWorkoutInfo[] = [];
    const recentPain: string[] = [];
    for (const s of sessions) {
      if (!s.scheduled_on || s.scheduled_on < from7 || s.scheduled_on > today) continue;
      const fb = fbBySess.get(s.id);
      if (!fb?.completed) continue;
      const sItems = new Set((itemsBySession.get(s.id) || []).map((x) => x.id));
      const sLogs = doneLogs.filter((l) => sItems.has(l.block_item_id));
      let vol = 0;
      const prs: string[] = [];
      for (const l of sLogs) {
        const kg = Number(l.load_kg || 0), reps = Number(l.reps || 0);
        vol += kg * reps;
        const exId = l.exercise_id || itemToEx.get(l.block_item_id);
        if (exId && kg > 0 && reps > 0) {
          const cur = e1rm(kg, reps);
          const best = prevBest.get(exId) || 0;
          if (cur > best && best > 0) {
            const exName = exercisesById.get(exId)?.name_en || exercisesById.get(exId)?.name_vi || 'Exercise';
            prs.push(`${exName} ~${Math.round(cur)}kg`);
            prevBest.set(exId, cur);
          }
        }
      }
      if (Array.isArray(fb.pain)) {
        for (const p of fb.pain) {
          if (p?.area) recentPain.push(`${p.area} ${p.level ?? '?'}/5`);
        }
      }
      recentWorkouts.push({
        scheduled_on: s.scheduled_on,
        title: s.title,
        session_rpe: fb.session_rpe != null ? Number(fb.session_rpe) : null,
        sets_done: sLogs.length,
        volume_kg: vol,
        prs: [...new Set(prs)].slice(0, 3),
      });
    }

    // Dinh dưỡng hôm nay (chỉ query foods có mặt trong meal_options của khách)
    const optFoodIds = new Set<string>();
    for (const o of optionsRes.data || []) {
      if (!Array.isArray(o.items)) continue;
      for (const it of o.items) {
        if (it?.food_id) optFoodIds.add(it.food_id);
      }
    }
    const foodRows = optFoodIds.size
      ? (await userClient.from('foods').select('id, kcal, protein_g, carb_g, fat_g').in('id', [...optFoodIds])).data || []
      : [];
    const foodById = new Map(foodRows.map((f) => [f.id, f]));
    const optById = new Map((optionsRes.data || []).map((o) => [o.id, o]));
    let eatenKcal = 0, eatenP = 0, eatenC = 0, eatenF = 0;
    for (const c of checksRes.data || []) {
      if (c.level === 'off') continue;
      const opt = optById.get(c.option_id);
      if (!opt || !Array.isArray(opt.items)) continue;
      for (const it of opt.items) {
        const f = foodById.get(it.food_id);
        if (!f) continue;
        const qty = Number(it.qty || 1);
        eatenKcal += Number(f.kcal || 0) * qty;
        eatenP += Number(f.protein_g || 0) * qty;
        eatenC += Number(f.carb_g || 0) * qty;
        eatenF += Number(f.fat_g || 0) * qty;
      }
    }
    for (const ex of extrasRes.data || []) {
      eatenKcal += Number(ex.kcal || 0);
      eatenP += Number(ex.protein_g || 0);
      eatenC += Number(ex.carb_g || 0);
      eatenF += Number(ex.fat_g || 0);
    }

    const ci = checkinRes.data;
    const meas = measRes.data;
    const tgt = targetRes.data;
    const checkedSlotSet = new Set(
      (checksRes.data || [])
        .filter((c) => c.level !== 'off' && c.slot_id)
        .map((c) => c.slot_id),
    );
    const totalSlots = (slotsRes.data || []).length;
    const checkedSlots = totalSlots
      ? (slotsRes.data || []).filter((s) => checkedSlotSet.has(s.id)).length
      : checkedSlotSet.size;
    const remainingMeals = countRemainingMeals({ totalSlots, checkedSlots });

    const contextTextBase = buildClientContext({
      today,
      intake: intakeRes.data,
      programName: activeProgram?.name || null,
      phaseName: activePhase?.name || null,
      todaySessions,
      upcomingSessions,
      recentWorkouts,
      checkin: {
        ...(ci || {}),
        latest_weight_kg: meas?.weight_kg != null ? Number(meas.weight_kg) : null,
        latest_weight_on: meas?.measured_on || null,
        recent_pain: recentPain.slice(0, 3),
      },
      nutrition: {
        target_kcal: tgt?.kcal ?? null,
        target_protein_g: tgt?.protein_g ?? null,
        target_carb_g: tgt?.carb_g ?? null,
        target_fat_g: tgt?.fat_g ?? null,
        eaten_kcal: eatenKcal > 0 || (checksRes.data || []).length || (extrasRes.data || []).length ? eatenKcal : null,
        eaten_protein_g: eatenP,
        eaten_carb_g: eatenC,
        eaten_fat_g: eatenF,
        meals_checked: checkedSlots,
        meals_total: totalSlots,
        steps_today: stepsRes.data?.steps ?? null,
      },
      exercisesById,
    });

    // DINO-032: Xác định ý định & dựng danh sách ứng viên từ DB
    const intentInfo = detectIntent(message);
    const hasApprovedTarget = tgt != null && tgt.kcal != null;
    const remMacros = hasApprovedTarget
      ? {
          kcal: Math.max(0, Number(tgt.kcal || 0) - eatenKcal),
          protein_g: Math.max(0, Number(tgt.protein_g || 0) - eatenP),
          carb_g: Math.max(0, Number(tgt.carb_g || 0) - eatenC),
          fat_g: Math.max(0, Number(tgt.fat_g || 0) - eatenF),
        }
      : null;
    const mealTarget = computeMealTarget(remMacros, remainingMeals);

    const mealsByRef: Record<string, MealCandidate> = {};
    const exercisesByRef: Record<string, ExerciseCandidateRow> = {};
    let mealCandidates: MealCandidate[] = [];
    let bestCombo: MealCombo | null = null;
    const safety = isWorkoutSafetyBlocked({ intake: intakeRes.data, userMessage: message });
    const { coachSession: todayCoachSessRaw, adhocSessions: todayAdhocRaw } = splitTodaySessions(todaySessions);
    const mapSessionSummary = (s: SessionInfo) => ({
      title: s.title,
      items: (s.items || []).map((it) => ({
        name: exercisesById.get(it.exercise_id)?.name_en || exercisesById.get(it.exercise_id)?.name_vi || 'Exercise',
      })),
    });
    const todayCoachSession = todayCoachSessRaw ? mapSessionSummary(todayCoachSessRaw) : null;
    const todayAdhocSessions = todayAdhocRaw.map(mapSessionSummary);
    const latestReadinessFb = feedbacks.find((f) => f.readiness && typeof f.readiness === 'object');
    const latestReadiness = latestReadinessFb?.readiness
      ? { score: Number((latestReadinessFb.readiness as Record<string, unknown>).score ?? 0) || null, level: String((latestReadinessFb.readiness as Record<string, unknown>).level || '') || null }
      : null;

    const recentMuscleSet = new Set<string>();
    for (const s of sessions) {
      if (!s.scheduled_on || s.scheduled_on < from7 || s.scheduled_on > today) continue;
      if (!fbBySess.get(s.id)?.completed) continue;
      for (const it of itemsBySession.get(s.id) || []) {
        const ex = exercisesById.get(it.exercise_id);
        for (const m of ex?.primary_muscles || []) recentMuscleSet.add(m);
      }
    }
    const recentMuscles = [...recentMuscleSet];

    if (intentInfo.intent === 'meal' && allowMealSetting && hasApprovedTarget) {
      const recRes = await userClient
        .from('recipes')
        .select('id, name_vi, category, is_veg, kcal, protein_g, carb_g, fat_g, published')
        .eq('published', true)
        .limit(500);
      const recipesData = recRes.data || [];
      mealCandidates = pickMealCandidates(remMacros, recipesData, {
        category: intentInfo.mealFilter.category,
        veg: intentInfo.mealFilter.veg,
        remainingMeals,
        dailyRemaining: remMacros,
        limit: 8,
      });
      if (!mealCandidates.length && intentInfo.mealFilter.category && intentInfo.mealFilter.veg) {
        mealCandidates = pickMealCandidates(remMacros, recipesData, {
          veg: true,
          remainingMeals,
          dailyRemaining: remMacros,
          limit: 8,
        });
      }
      mealCandidates.forEach((c, idx) => {
        mealsByRef[`M${idx + 1}`] = c;
      });
      bestCombo = pickMealCombos(mealTarget, mealCandidates, { limit: 1 })[0] || null;
    }

    if (intentInfo.intent === 'workout' && allowSessionSetting && !safety.blocked && !todayCoachSession) {
      const allExRes = await userClient
        .from('exercises')
        .select('id, name_en, name_vi, category, primary_muscles, equipment, featured')
        .limit(400);
      const exCandidates = pickExerciseCandidates(allExRes.data || [], {
        safetyBlocked: false,
        tired: intentInfo.tired,
        readinessScore: latestReadiness?.score ?? null,
        readinessLevel: latestReadiness?.level ?? null,
        recentMuscles,
        limit: 40,
      });
      exCandidates.forEach((ex, idx) => {
        exercisesByRef[`E${idx + 1}`] = ex;
      });
    }

    const candidateSection = intentInfo.intent !== 'chat'
      ? formatCandidatesContext({
          intent: intentInfo.intent,
          remaining: remMacros,
          mealTarget,
          remainingMeals,
          hasApprovedTarget,
          mealCandidates,
          mealsByRef,
          bestCombo,
          todayCoachSession,
          todayAdhocSessions,
          readiness: latestReadiness,
          recentMuscles,
          exercisesByRef,
          injuries: intakeRes.data?.injuries || null,
          safetyBlocked: safety,
        })
      : '';
    const contextText = candidateSection ? `${contextTextBase}\n\n${candidateSection}` : contextTextBase;

    const history: ChatHistoryMsg[] = (histRes.data || [])
      .slice()
      .reverse()
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: String(m.content || '') }));

    const aiRes = await callAiProvider(providerEnv, {
      systemInstruction: SYSTEM_INSTRUCTION,
      history,
      userMessage: message,
      contextText,
    });

    if (!aiRes.ok) {
      if (aiRes.error === 'ai_not_configured') {
        if (!isCoachCaller) await serviceClient.rpc('ai_refund_quota', { p_client: clientId, p_day: today }).catch(() => {});
        return json(503, { error: 'ai_not_configured' });
      }
      if (aiRes.error === 'ai_busy') {
        console.error('ai-coach failure:', aiRes.reason);
        if (!isCoachCaller) await serviceClient.rpc('ai_refund_quota', { p_client: clientId, p_day: today }).catch(() => {});
        return json(503, { error: 'ai_busy' });
      }
      return await refundAndFail(aiRes.reason);
    }

    const parsedReply = parseActions(aiRes.reply);
    const validatedActions = validateActions(parsedReply.rawActions, {
      mealsByRef,
      exercisesByRef,
      allowMeal: allowMealSetting && intentInfo.intent === 'meal',
      allowSession: allowSessionSetting && intentInfo.intent === 'workout' && !safety.blocked && !todayCoachSession,
    });
    // DINO-032 fix2: hỏi tập gì, được phép gợi ý mà AI không in khối hợp lệ → dựng buổi từ bài AI đã nêu
    const sessionAllowed = allowSessionSetting && intentInfo.intent === 'workout' && !safety.blocked && !todayCoachSession;
    if (sessionAllowed && !validatedActions.some((a) => a.t === 'session') && Object.keys(exercisesByRef).length) {
      const fb = fallbackSessionAction(exercisesByRef, parsedReply.text || aiRes.reply, { tired: intentInfo.tired });
      if (fb) validatedActions.push(fb);
    }
    const cleanReplyRaw = finalizeAiReply(parsedReply.text || (validatedActions.length ? '' : aiRes.reply), {
      mealsByRef,
      exercisesByRef,
      safetyBlocked: safety,
      hasActions: validatedActions.length > 0,
    });
    const safeOut = applyAiSafetyFilter({
      userMessage: message,
      reply: cleanReplyRaw,
      actions: validatedActions,
      intake: intakeRes.data,
    });
    const cleanReply = safeOut.reply;
    const finalActions = safeOut.actions;

    const t0 = Date.now();
    let assistantMessageId: string | null = null;
    const baseMsgs = [
      { client_id: clientId, role: 'user', content: message.slice(0, 4000), created_at: new Date(t0).toISOString() },
      { client_id: clientId, role: 'assistant', content: cleanReply.slice(0, 4000), created_at: new Date(t0 + 1).toISOString() },
    ];
    const withActionsMsgs = [
      { ...baseMsgs[0], actions: null, ...(safeOut.flag ? { flag: safeOut.flag } : {}) },
      { ...baseMsgs[1], actions: finalActions.length ? finalActions : null, ...(safeOut.flag ? { flag: safeOut.flag } : {}) },
    ];
    const msgIns1 = await serviceClient.from('ai_messages').insert(withActionsMsgs).select('id, role');
    if (msgIns1.error) {
      const msgIns2 = await serviceClient.from('ai_messages').insert(baseMsgs).select('id, role');
      if (msgIns2.error) {
        console.error('ai_messages insert error code:', msgIns2.error.code || 'unknown');
      } else {
        assistantMessageId = msgIns2.data?.find((r) => r.role === 'assistant')?.id || null;
      }
    } else {
      assistantMessageId = msgIns1.data?.find((r) => r.role === 'assistant')?.id || null;
    }

    return json(200, {
      reply: cleanReply,
      remaining,
      unlimited: isCoachCaller,
      actions: finalActions,
      message_id: assistantMessageId,
      ...(safeOut.flag ? { flag: safeOut.flag } : {}),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.name : 'unexpected';
    return await refundAndFail(msg);
  }
});
