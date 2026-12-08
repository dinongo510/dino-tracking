// DINO-024 + DINO-032 — Màn hình chat AI Coach của khách (#/client/ai)
import { render, $, toast, skeleton } from '../../ui.js';
import { sb } from '../../supabaseClient.js';
import { clientTabs } from './home.js';
import { artSrc, currentTheme } from '../../lib/art.js';
import { todayISO } from '../../lib/plan.js';
import { listRecipes } from '../../lib/recipeStore.js';
import { loadExercises } from '../../lib/exercises.js';
import { askCoach, getAiSettings, getAiUsageToday, listMessages, listActionLogs } from '../../lib/aiCoach.js';
import { getSkin } from '../../lib/skin.js';
import { playSfx } from '../../lib/sfx.js';
import { renderAiActions } from '../shared/aiActions.js';

const SUGGESTIONS = [
  'Còn macro hôm nay, ăn gì?',
  'Gợi ý món gà',
  'Món chay đủ đạm',
  'Hôm nay mệt, tập gì?',
];

function appendMessageEl(container, msg) {
  const wrap = document.createElement('div');
  wrap.className = `ai-msg ${msg.role === 'user' ? 'ai-msg--user' : 'ai-msg--bot'}`;

  const label = document.createElement('div');
  label.className = 'ai-msg__role small muted';
  label.textContent = msg.role === 'user' ? 'Bạn' : 'AI Coach';

  const body = document.createElement('div');
  body.className = 'ai-msg__text';
  // Gán bằng textContent để không parse HTML/markdown thô (chống XSS tuyệt đối, xuống dòng bằng pre-wrap)
  body.textContent = String(msg.content || '');

  wrap.appendChild(label);
  wrap.appendChild(body);
  container.appendChild(wrap);
  return wrap;
}

export async function clientAiView({ profile }) {
  clientTabs();
  render(skeleton('list'));
  const me = profile.id;
  const today = todayISO();
  const db = await sb();

  const isCoachUnlimited = profile.role === 'coach';
  const [settings, usedToday, history, slotsRes, actionLogs] = await Promise.all([
    isCoachUnlimited
      ? Promise.resolve({ enabled: true, daily_limit: 50, allow_meal_actions: true, allow_session_actions: true })
      : getAiSettings(me).catch(() => ({ enabled: false, daily_limit: 20, allow_meal_actions: true, allow_session_actions: true })),
    getAiUsageToday(me).catch(() => 0),
    listMessages(me, 30).catch(() => []),
    db.from('meal_slots').select('id, name, order_no').eq('client_id', me).order('order_no').then((r) => r.data || []).catch(() => []),
    listActionLogs(me, 100).catch(() => []),
  ]);

  if (!settings?.enabled && !isCoachUnlimited) {
    render(`
      <div id="aiView">
        <a class="small" href="#/client">← Hôm nay</a>
        <h1 style="margin-top:6px">AI Coach</h1>
        <div class="card" id="aiDisabledCard" data-tour="ai-empty" data-tour-empty="1" style="text-align:center;padding:24px 16px">
          <div class="art-frame center" style="margin:0 auto 12px;width:88px;height:88px">
            <img src="${artSrc('/coach/img/art/state/ai-coach.webp', currentTheme())}" width="88" height="88" alt="AI Coach" onerror="this.onerror=null;this.src='/coach/icons/logo-mark.png'">
          </div>
          <p style="margin:0 0 6px"><strong>AI Coach chưa được bật</strong></p>
          <p class="small muted" style="margin:0 0 14px">Tính năng trợ lý hỏi đáp cá nhân đang tắt cho tài khoản của bạn. Nhắn Coach Dino nếu bạn muốn bật nhé.</p>
          <a class="btn btn--primary" href="#/client">Về trang Hôm nay</a>
        </div>
      </div>
    `);
    return;
  }

  let recipesMap = null;
  let exercisesMap = null;

  async function ensureLibsForActions(list) {
    const acts = list.flatMap((m) => (Array.isArray(m?.actions) ? m.actions : []));
    const needMeal = !recipesMap && acts.some((a) => a?.t === 'meal');
    const needEx = !exercisesMap && acts.some((a) => a?.t === 'session');
    await Promise.all([
      needMeal ? listRecipes().then((rows) => { recipesMap = new Map(rows.map((r) => [r.id, r])); }).catch(() => { recipesMap = new Map(); }) : null,
      needEx ? loadExercises().then((rows) => { exercisesMap = new Map(rows.map((e) => [e.id, e])); }).catch(() => { exercisesMap = new Map(); }) : null,
    ]);
  }

  await ensureLibsForActions(history);

  const dailyLimit = Number(settings.daily_limit) || 20;
  let remaining = isCoachUnlimited ? null : Math.max(0, dailyLimit - usedToday);
  const quotaText = (rem) => (isCoachUnlimited ? 'Không giới hạn (Coach)' : `Còn ${rem} lượt hôm nay`);
  let busySending = false;

  render(`
    <div id="aiView" class="ai-wrap">
      <a class="small" href="#/client">← Hôm nay</a>
      <div class="row row--between" style="align-items:center;margin-top:4px;gap:8px;flex-wrap:wrap">
        <h1 style="margin:0">AI Coach</h1>
        <span class="badge badge--ok num" id="aiQuota" data-tour="ai-quota">${quotaText(remaining)}</span>
      </div>
      <p class="small muted" id="aiDisclaimer" data-tour="ai-disclaimer" style="margin:4px 0 10px">AI có thể sai. Chuyện đau/chấn thương hoặc đổi giáo án hãy hỏi Coach Dino.</p>

      <div id="aiMsgs" data-tour="ai-messages" class="card ai-msgs"></div>

      <div class="chips" id="aiChips" data-tour="ai-chips" data-noswipe style="margin:8px 0">
        ${SUGGESTIONS.map((q, idx) => `<button type="button" class="chip small" data-ai-chip="${idx}" style="min-height:36px;font-size:13px">${q}</button>`).join('')}
      </div>

      <form id="aiForm" class="card" style="padding:12px">
        <label class="field" style="margin:0">
          <textarea id="aiInput" class="input" rows="2" maxlength="500" placeholder="Hỏi AI Coach về buổi tập, dinh dưỡng, check-in…"></textarea>
        </label>
        <div class="row row--between" style="align-items:center;margin-top:8px;gap:8px">
          <span class="small muted num" id="aiCount">0/500</span>
          <span class="small" id="aiStatus" style="flex:1;text-align:right"></span>
          <button type="submit" class="btn btn--primary" id="aiSend">Gửi</button>
        </div>
      </form>
    </div>
  `);

  const box = $('#aiMsgs');
  const input = $('#aiInput');
  const countEl = $('#aiCount');
  const statusEl = $('#aiStatus');
  const sendBtn = $('#aiSend');
  const quotaEl = $('#aiQuota');
  import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
    await import('../../lib/tourSteps.js');
    maybeRenderScreenHint($('#aiView'), { screen: 'ai', tourId: 'client_ai' });
  }).catch(() => {});

  function appendWithActions(msg) {
    box.removeAttribute('data-tour-empty');
    appendMessageEl(box, msg);
    if (msg.role === 'assistant' && Array.isArray(msg.actions) && msg.actions.length) {
      renderAiActions(box, {
        msg,
        actions: msg.actions,
        clientId: me,
        today,
        settings,
        slots: slotsRes,
        recipesMap: recipesMap || new Map(),
        exercisesMap: exercisesMap || new Map(),
        logs: actionLogs,
        readOnly: false,
      });
    }
  }

  function paintEmpty() {
    box.setAttribute('data-tour-empty', '1');
    box.innerHTML = `
      <div class="ai-empty" id="aiEmpty" style="text-align:center;padding:18px 8px">
        <div class="art-frame center" style="margin:0 auto 10px;width:72px;height:72px">
          <img src="${artSrc('/coach/img/art/state/ai-coach.webp', currentTheme())}" width="72" height="72" alt="" onerror="this.onerror=null;this.src='/coach/icons/logo-mark.png'">
        </div>
        <div style="font-weight:700;margin-bottom:4px">Hỏi nhanh trợ lý DINOMET</div>
        <div class="small muted">Chọn một gợi ý bên dưới hoặc gõ câu hỏi về buổi tập, ăn uống, check-in của bạn.</div>
      </div>
    `;
  }

  if (history.length) {
    history.forEach((m) => appendWithActions(m));
    box.scrollTop = box.scrollHeight;
  } else {
    paintEmpty();
  }

  function updateCounter() {
    countEl.textContent = `${input.value.length}/500`;
  }
  input.addEventListener('input', updateCounter);

  async function submitQuestion(text) {
    if (busySending) return;
    const clean = text.trim();
    if (!clean) {
      statusEl.className = 'small text-alert';
      statusEl.textContent = 'Nhập câu hỏi trước khi gửi nhé.';
      return;
    }
    if (clean.length > 500) {
      statusEl.className = 'small text-alert';
      statusEl.textContent = 'Câu hỏi tối đa 500 ký tự.';
      return;
    }

    busySending = true;
    sendBtn.disabled = true;
    if (getSkin() === 'pixel') playSfx('ui-chat-send', { volume: 0.65 });
    sendBtn.textContent = 'Đang gửi…';
    statusEl.className = 'small muted';
    statusEl.textContent = 'AI đang trả lời…';
    document.querySelectorAll('[data-ai-chip]').forEach((b) => { b.disabled = true; });

    const res = await askCoach(clean, { dailyLimit });

    if (res.ok && res.actions?.length) {
      await ensureLibsForActions([{ actions: res.actions }]);
    }

    busySending = false;
    sendBtn.disabled = false;
    sendBtn.textContent = 'Gửi';
    document.querySelectorAll('[data-ai-chip]').forEach((b) => { b.disabled = false; });

    if (!res.ok) {
      statusEl.className = 'small text-alert';
      statusEl.textContent = res.error;
      toast(res.error, 'error');
      if (res.code === 'quota') {
        remaining = 0;
        quotaEl.textContent = quotaText(0);
      } else if (res.code === 'disabled') {
        clientAiView({ profile });
      }
      return;
    }

    const emptyEl = document.getElementById('aiEmpty');
    if (emptyEl) emptyEl.remove();

    appendWithActions({ role: 'user', content: clean });
    appendWithActions({
      id: res.message_id || null,
      role: 'assistant',
      content: res.reply,
      actions: res.actions || [],
      created_at: new Date().toISOString(),
    });
    box.scrollTop = box.scrollHeight;

    if (isCoachUnlimited || typeof res.remaining === 'number') {
      remaining = isCoachUnlimited ? null : Math.max(0, res.remaining);
      quotaEl.textContent = quotaText(remaining);
    }
    statusEl.className = 'small muted';
    statusEl.textContent = '';
    input.value = '';
    updateCounter();
  }

  $('#aiForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitQuestion(input.value);
  });

  document.querySelectorAll('[data-ai-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = SUGGESTIONS[Number(btn.dataset.aiChip)];
      if (!q) return;
      input.value = q;
      updateCounter();
      submitQuestion(q);
    });
  });
}
