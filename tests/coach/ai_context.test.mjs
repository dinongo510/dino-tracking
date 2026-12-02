import test from 'node:test';
import assert from 'node:assert/strict';
import {
  vnDateISO,
  shiftDaysISO,
  extractBearerToken,
  buildClientContext,
  buildGeminiPayload,
  SYSTEM_INSTRUCTION,
} from '../../supabase/functions/ai-coach/context.ts';
import {
  buildProviderRequest,
  extractProviderReply,
  stripThinkBlocks,
  callAiProvider,
} from '../../supabase/functions/ai-coach/providers.ts';
import { vnTodayISO, mapAiError } from '../../coach/js/lib/aiCoach.js';

test('vnDateISO tính đúng ngày theo giờ Việt Nam UTC+7', () => {
  // 2026-12-01 16:59 UTC = 23:59 VN cùng ngày 01/12
  assert.equal(vnDateISO(new Date('2026-12-01T16:59:00Z')), '2026-12-01');
  // 2026-12-01 17:00 UTC = 00:00 VN ngày hôm sau 02/12
  assert.equal(vnDateISO(new Date('2026-12-01T17:00:00Z')), '2026-12-02');
  assert.equal(vnTodayISO(new Date('2026-12-01T17:00:00Z')), '2026-12-02');
  assert.equal(shiftDaysISO('2026-12-01', -6), '2026-11-25');
});

test('buildClientContext không làm lộ tên, SĐT, email, ảnh, ghi chú coach', () => {
  const input = {
    today: '2026-12-01',
    // Cố tình chèn các trường nhạy cảm vào object để kiểm tra lọc bỏ
    full_name: 'Nguyễn Văn Bí Mật',
    phone: '0987654321',
    email: 'secret@example.com',
    avatar_path: 'avatars/a1.webp',
    coach_notes: 'Ghi chú nội bộ siêu mật của coach',
    intake: {
      goal: 'fat_loss',
      sex: 'male',
      dob: '1995-05-10',
      active_days_60min: 4,
      emergency_contact: 'Mẹ 0911222333',
      doctor_contact: 'BS Hùng 0909888777',
      lifestyle: { experience: 'trung bình' },
    },
    programName: 'Hybrid 8 tuần',
    phaseName: 'Nền tảng',
    todaySessions: [
      {
        id: 's1',
        title: 'Upper Strength',
        session_type: 'strength',
        scheduled_on: '2026-12-01',
        items: [{ id: 'i1', exercise_id: 'ex1', sets: 4, reps_min: 6, reps_max: 8, load_kg: 80 }],
      },
    ],
    exercisesById: {
      ex1: { id: 'ex1', name_en: 'Barbell Bench Press', name_vi: 'Đẩy ngực tạ đòn' },
    },
    recentWorkouts: [
      { scheduled_on: '2026-11-29', title: 'Lower A', sets_done: 12, volume_kg: 2400, session_rpe: 8, prs: ['Barbell Back Squat ~120kg'] },
    ],
    checkin: {
      week_start: '2026-11-24',
      avg_weight_kg: 72.5,
      sleep_score: 4,
      energy_score: 4,
      stress_score: 2,
      sessions_pct: 100,
      eat_pct: 85,
      recent_pain: ['Gối trái 2/5'],
    },
    nutrition: {
      target_kcal: 2200,
      target_protein_g: 165,
      target_carb_g: 220,
      target_fat_g: 70,
      eaten_kcal: 1450,
      eaten_protein_g: 110,
      eaten_carb_g: 140,
      eaten_fat_g: 45,
      meals_checked: 2,
      meals_total: 4,
      steps_today: 8500,
    },
  };

  const ctx = buildClientContext(input);
  for (const forbidden of [
    'Nguyễn Văn Bí Mật',
    '0987654321',
    'secret@example.com',
    'avatars/a1.webp',
    'Ghi chú nội bộ siêu mật',
    '0911222333',
    'BS Hùng',
    'Đẩy ngực tạ đòn', // ưu tiên name_en
  ]) {
    assert.equal(ctx.includes(forbidden), false, `Không được chứa "${forbidden}"`);
  }

  assert.match(ctx, /Barbell Bench Press \(4x6-8 80kg\)/);
  assert.match(ctx, /Giảm mỡ/);
  assert.match(ctx, /năm sinh=1995/);
  assert.match(ctx, /1450 kcal/);
  assert.match(ctx, /8500 bước/);
});

test('buildClientContext xử lý thiếu dữ liệu với "chưa có" và cắt gọn theo maxLen', () => {
  const emptyCtx = buildClientContext({ today: '2026-12-01' });
  assert.match(emptyCtx, /mục tiêu=chưa có/);
  assert.match(emptyCtx, /Giáo án hiện tại: chưa có/);
  assert.match(emptyCtx, /7 ngày gần nhất: chưa có buổi hoàn thành/);
  assert.match(emptyCtx, /Check-in gần nhất: chưa có/);
  assert.match(emptyCtx, /Dinh dưỡng hôm nay: chưa có/);

  const longItems = Array.from({ length: 6 }, (_, i) => ({
    id: `i${i}`,
    exercise_id: `e${i}`,
    sets: 4,
    reps_min: 10,
    load_kg: 100,
  }));
  const exMap = Object.fromEntries(
    longItems.map((it) => [it.exercise_id, { id: it.exercise_id, name_en: `Very Long Exercise Title Number ${it.id} With Extra Detail` }]),
  );
  const bigCtx = buildClientContext(
    {
      today: '2026-12-01',
      programName: 'Long Program Name '.repeat(10),
      todaySessions: [{ id: 's1', title: 'Session A', scheduled_on: '2026-12-01', items: longItems }],
      upcomingSessions: [{ id: 's2', title: 'Session B', scheduled_on: '2026-12-02', items: longItems }],
      exercisesById: exMap,
    },
    320,
  );
  assert.ok(bigCtx.length <= 320);
  assert.ok(bigCtx.endsWith('...'));
});

test('buildGeminiPayload đóng gói tối đa 6 tin lịch sử và map role chuẩn Gemini', () => {
  const history = Array.from({ length: 8 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `tin-${i}`,
  }));
  const payload = buildGeminiPayload({
    history,
    userMessage: 'Hôm nay tập gì?',
    contextText: 'Ngày hôm nay (VN): 2026-12-01',
  });
  assert.equal(payload.systemInstruction.parts[0].text, SYSTEM_INSTRUCTION);
  assert.equal(payload.contents.length, 7); // 6 lịch sử + 1 câu mới
  assert.equal(payload.contents[0].parts[0].text, 'tin-2');
  assert.equal(payload.contents[1].role, 'model');
  assert.equal(payload.generationConfig.maxOutputTokens, 600);
  assert.equal(payload.generationConfig.temperature, 0.4);
});

test('mapAiError trả đúng thông báo tiếng Việt thân thiện', () => {
  assert.match(mapAiError('disabled'), /chưa được bật/);
  assert.equal(mapAiError('ai_not_configured'), 'AI Coach chưa được cấu hình.');
  assert.equal(mapAiError('ai_busy'), 'AI Coach đang bận, bạn thử lại sau ít phút nhé.');
  assert.equal(mapAiError('quota', 15), 'Hôm nay bạn đã dùng hết 15 câu hỏi, mai hỏi tiếp nhé.');
  assert.match(mapAiError('ai_unavailable'), /thử lại sau/);
});

test('buildProviderRequest dựng request chuẩn cho gemini (mặc định & tường minh)', () => {
  const reqSpec = buildProviderRequest(
    { GEMINI_API_KEY: 'gem-secret', GEMINI_MODEL: 'gemini-2.5-flash' },
    {
      history: [{ role: 'user', content: 'Chào' }, { role: 'assistant', content: 'Chào bạn!' }],
      userMessage: 'Hôm nay tập gì?',
      contextText: 'Ngày hôm nay (VN): 2026-12-01',
    },
  );
  assert.equal(reqSpec.ok, true);
  assert.equal(reqSpec.provider, 'gemini');
  assert.equal(
    reqSpec.url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
  );
  assert.equal(reqSpec.url.includes('gem-secret'), false);
  assert.equal(reqSpec.headers['x-goog-api-key'], 'gem-secret');
  assert.equal(reqSpec.body.systemInstruction.parts[0].text, SYSTEM_INSTRUCTION);
  assert.equal(reqSpec.body.contents.length, 3);
  assert.equal(reqSpec.body.contents[1].role, 'model');
  assert.equal(reqSpec.body.generationConfig.maxOutputTokens, 600);
  assert.equal(reqSpec.body.generationConfig.temperature, 0.4);
});

test('buildProviderRequest dựng request chuẩn cho openai_compat', () => {
  const reqSpec = buildProviderRequest(
    {
      AI_PROVIDER: 'openai_compat',
      AI_BASE_URL: 'https://api.groq.com/openai/v1/',
      AI_API_KEY: 'gsk-secret',
      AI_MODEL: 'llama-3.3-70b-versatile',
    },
    {
      history: [{ role: 'user', content: 'Tin 1' }, { role: 'assistant', content: 'Trả lời 1' }],
      userMessage: 'Thiếu bao nhiêu protein?',
      contextText: 'Dinh dưỡng: P 90/160g',
    },
  );
  assert.equal(reqSpec.ok, true);
  assert.equal(reqSpec.provider, 'openai_compat');
  assert.equal(reqSpec.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(reqSpec.headers.Authorization, 'Bearer gsk-secret');
  assert.equal(reqSpec.body.model, 'llama-3.3-70b-versatile');
  assert.equal(reqSpec.body.max_tokens, 1000);
  assert.equal(reqSpec.body.temperature, 0.4);
  assert.equal('reasoning_effort' in reqSpec.body, false);
  assert.equal(reqSpec.body.messages.length, 4);
  assert.deepEqual(reqSpec.body.messages[0], { role: 'system', content: SYSTEM_INSTRUCTION });
  assert.deepEqual(reqSpec.body.messages[1], { role: 'user', content: 'Tin 1' });
  assert.deepEqual(reqSpec.body.messages[2], { role: 'assistant', content: 'Trả lời 1' });
  assert.match(reqSpec.body.messages[3].content, /Dinh dưỡng: P 90\/160g/);
  assert.match(reqSpec.body.messages[3].content, /Thiếu bao nhiêu protein\?/);

  const groqReasoningSpec = buildProviderRequest(
    {
      AI_PROVIDER: 'openai_compat',
      AI_BASE_URL: 'https://api.groq.com/openai/v1',
      AI_API_KEY: 'gsk-secret',
      AI_MODEL: 'openai/gpt-oss-120b',
      AI_REASONING_EFFORT: 'low',
    },
    { userMessage: 'Hôm nay tập gì?', contextText: 'Upper' },
  );
  assert.equal(groqReasoningSpec.ok, true);
  assert.equal(groqReasoningSpec.body.reasoning_effort, 'low');
});

test('buildProviderRequest trả ai_not_configured khi thiếu secret hoặc sai AI_PROVIDER', () => {
  assert.deepEqual(buildProviderRequest({ GEMINI_MODEL: 'gemini-2.5-flash' }, { userMessage: 'hi', contextText: '' }), {
    ok: false,
    error: 'ai_not_configured',
  });
  assert.deepEqual(buildProviderRequest({ GEMINI_API_KEY: 'k' }, { userMessage: 'hi', contextText: '' }), {
    ok: false,
    error: 'ai_not_configured',
  });
  assert.deepEqual(
    buildProviderRequest(
      { AI_PROVIDER: 'openai_compat', AI_BASE_URL: 'https://x.test/v1', AI_API_KEY: 'k' },
      { userMessage: 'hi', contextText: '' },
    ),
    { ok: false, error: 'ai_not_configured' },
  );
  assert.deepEqual(buildProviderRequest({ AI_PROVIDER: 'unknown' }, { userMessage: 'hi', contextText: '' }), {
    ok: false,
    error: 'ai_not_configured',
  });
});

test('extractProviderReply & callAiProvider đọc phản hồi hai provider và xử lý lỗi không gọi mạng thật', async () => {
  assert.equal(
    extractProviderReply('gemini', { candidates: [{ content: { parts: [{ text: '  Cố lên!  ' }] } }] }),
    'Cố lên!',
  );
  assert.equal(
    extractProviderReply('openai_compat', {
      choices: [{ message: { content: '  Tốt lắm!  ', reasoning: 'chuỗi suy nghĩ ẩn phải bỏ qua' } }],
    }),
    'Tốt lắm!',
  );

  const mockOpenAiFetch = async () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content: 'Uống thêm whey hoặc ức gà nhé.', reasoning: 'internal chain' } }] }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  const okRes = await callAiProvider(
    { AI_PROVIDER: 'openai_compat', AI_BASE_URL: 'https://mock.test/v1', AI_API_KEY: 'k', AI_MODEL: 'm' },
    { userMessage: 'Thiếu đạm?', contextText: 'P 100/160' },
    mockOpenAiFetch,
  );
  assert.deepEqual(okRes, { ok: true, reply: 'Uống thêm whey hoặc ức gà nhé.' });

  const busy429Fetch = async () => new Response('rate limit exceeded', { status: 429 });
  const busyRes = await callAiProvider(
    { AI_PROVIDER: 'openai_compat', AI_BASE_URL: 'https://mock.test/v1', AI_API_KEY: 'k', AI_MODEL: 'm' },
    { userMessage: 'hi', contextText: '' },
    busy429Fetch,
  );
  assert.equal(busyRes.ok, false);
  assert.equal(busyRes.status, 503);
  assert.equal(busyRes.error, 'ai_busy');

  const failFetch = async () => new Response('upstream secret error', { status: 500 });
  const errRes = await callAiProvider(
    { GEMINI_API_KEY: 'k', GEMINI_MODEL: 'gemini-2.5-flash' },
    { userMessage: 'hi', contextText: '' },
    failFetch,
  );
  assert.equal(errRes.ok, false);
  assert.equal(errRes.status, 502);
  assert.equal(errRes.error, 'ai_unavailable');

  const noSecretRes = await callAiProvider({}, { userMessage: 'hi', contextText: '' }, failFetch);
  assert.deepEqual(noSecretRes, { ok: false, status: 503, error: 'ai_not_configured' });
});

test('AI_FALLBACK_MODEL thử lại đúng 1 lần khi gặp 429 hoặc 5xx; vẫn lỗi trả 503 ai_busy', async () => {
  const baseEnv = {
    AI_PROVIDER: 'openai_compat',
    AI_BASE_URL: 'https://api.groq.com/openai/v1',
    AI_API_KEY: 'gsk-secret',
    AI_MODEL: 'openai/gpt-oss-120b',
    AI_FALLBACK_MODEL: 'llama-3.3-70b-versatile',
    AI_REASONING_EFFORT: 'low',
  };

  // 1. Model chính trả 429 → gọi fallback 1 lần (KHÔNG gửi reasoning_effort khi không có AI_FALLBACK_REASONING_EFFORT)
  const calls429 = [];
  const fetch429ThenOk = async (url, init) => {
    const body = JSON.parse(init.body);
    calls429.push({ url, auth: init.headers.Authorization, body });
    if (calls429.length === 1) return new Response('rate limit', { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Trả lời từ model dự phòng' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const r1 = await callAiProvider(baseEnv, { userMessage: 'Hôm nay tập gì?', contextText: 'Upper' }, fetch429ThenOk);
  assert.deepEqual(r1, { ok: true, reply: 'Trả lời từ model dự phòng' });
  assert.equal(calls429.length, 2);
  assert.equal(calls429[0].body.model, 'openai/gpt-oss-120b');
  assert.equal(calls429[0].body.reasoning_effort, 'low');
  assert.equal(calls429[1].body.model, 'llama-3.3-70b-versatile');
  assert.equal('reasoning_effort' in calls429[1].body, false);
  assert.equal(calls429[1].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls429[1].auth, 'Bearer gsk-secret');

  // 1b. Có AI_FALLBACK_REASONING_EFFORT → fallback gửi đúng giá trị đó
  const fbBodies = [];
  const fetchWithFbReason = async (_url, init) => {
    fbBodies.push(JSON.parse(init.body));
    if (fbBodies.length === 1) return new Response('rate limit', { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'OK fallback effort' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const r1b = await callAiProvider(
    { ...baseEnv, AI_FALLBACK_REASONING_EFFORT: 'minimal' },
    { userMessage: 'hi', contextText: '' },
    fetchWithFbReason,
  );
  assert.deepEqual(r1b, { ok: true, reply: 'OK fallback effort' });
  assert.equal(fbBodies[0].reasoning_effort, 'low');
  assert.equal(fbBodies[1].reasoning_effort, 'minimal');

  // 2. Model chính trả 502 → gọi fallback 1 lần → thành công
  const models5xx = [];
  const fetch502ThenOk = async (_url, init) => {
    models5xx.push(JSON.parse(init.body).model);
    if (models5xx.length === 1) return new Response('bad gateway', { status: 502 });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'OK từ fallback 5xx' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const r2 = await callAiProvider(baseEnv, { userMessage: 'hi', contextText: '' }, fetch502ThenOk);
  assert.deepEqual(r2, { ok: true, reply: 'OK từ fallback 5xx' });
  assert.deepEqual(models5xx, ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile']);

  // 3. Cả chính lẫn fallback đều lỗi → KHÔNG thử lại quá 1 lần, trả 503 ai_busy
  let totalCalls = 0;
  const fetchBothFail = async () => {
    totalCalls += 1;
    return new Response('still failing', { status: totalCalls === 1 ? 429 : 500 });
  };
  const r3 = await callAiProvider(baseEnv, { userMessage: 'hi', contextText: '' }, fetchBothFail);
  assert.equal(totalCalls, 2);
  assert.equal(r3.ok, false);
  assert.equal(r3.status, 503);
  assert.equal(r3.error, 'ai_busy');

  // 4. Lỗi 400 (không phải 429/5xx) không thử fallback
  let badReqCalls = 0;
  const fetch400 = async () => {
    badReqCalls += 1;
    return new Response('bad request', { status: 400 });
  };
  const r4 = await callAiProvider(baseEnv, { userMessage: 'hi', contextText: '' }, fetch400);
  assert.equal(badReqCalls, 1);
  assert.equal(r4.ok, false);
  assert.equal(r4.status, 502);
  assert.equal(r4.error, 'ai_unavailable');
});

test('stripThinkBlocks & extractProviderReply xóa khối <think> (kể cả không đóng) và kiểm empty_reply', async () => {
  assert.equal(
    stripThinkBlocks('<think>suy nghĩ\nnhiều dòng</think>\nBạn nên tập nhẹ hôm nay.'),
    'Bạn nên tập nhẹ hôm nay.',
  );
  assert.equal(
    stripThinkBlocks('<think>chưa đóng do hết token...'),
    '',
  );
  assert.equal(
    extractProviderReply('openai_compat', {
      choices: [{ message: { content: '<think>abc</think>  Chào khách!  ' } }],
    }),
    'Chào khách!',
  );

  const onlyThinkFetch = async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: '<think>dang nghi do dang...' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  const emptyRes = await callAiProvider(
    { AI_PROVIDER: 'openai_compat', AI_BASE_URL: 'https://mock.test/v1', AI_API_KEY: 'k', AI_MODEL: 'm' },
    { userMessage: 'hi', contextText: '' },
    onlyThinkFetch,
  );
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.status, 502);
  assert.equal(emptyRes.error, 'ai_unavailable');
  assert.equal(emptyRes.reason, 'openai_compat_empty_reply');
});

test('extractBearerToken tách token đúng chuẩn Bearer và từ chối header sai', () => {
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken('  bearer   tok123  '), 'tok123');
  assert.equal(extractBearerToken('Basic abc'), '');
  assert.equal(extractBearerToken('Bearer   '), '');
  assert.equal(extractBearerToken(''), '');
  assert.equal(extractBearerToken(null), '');
});
