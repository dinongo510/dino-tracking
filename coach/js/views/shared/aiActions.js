// DINO-032 — Render thẻ gợi ý món ăn & buổi tập từ AI Coach (dùng chung cho Khách & Coach chỉ xem)
import { esc, icon, toast } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { addDays } from '../../lib/plan.js';
import { exName } from '../../lib/exercises.js';
import { extraFromRecipe, recipeMacros } from '../../lib/recipes.js';
import { getRecipe, addExtra } from '../../lib/recipeStore.js';
import { createAdhocSession } from '../../lib/planStore.js';
import { playSfx } from '../../lib/sfx.js';
import { aiRestSec, findLoggedAction, logAiAction, parseRepsSpec, pickDefaultMealSlot } from '../../lib/aiCoach.js';

const fmtQty = (n) => String(Math.round(Number(n || 0) * 10) / 10).replace('.', ',');
const r1 = (n) => Math.round(Number(n || 0) * 10) / 10;

function computeMealDisplayMacros(action, realRecipe, qty) {
  if (realRecipe) return recipeMacros(realRecipe, qty);
  const baseQty = Number(action.qty || 1) || 1;
  const perK = action.per_kcal != null ? Number(action.per_kcal) : Number(action.kcal || 0) / baseQty;
  const perP = action.per_protein_g != null ? Number(action.per_protein_g) : Number(action.protein_g || 0) / baseQty;
  const perC = action.per_carb_g != null ? Number(action.per_carb_g) : Number(action.carb_g || 0) / baseQty;
  const perF = action.per_fat_g != null ? Number(action.per_fat_g) : Number(action.fat_g || 0) / baseQty;
  return {
    kcal: Math.round(perK * qty),
    protein_g: r1(perP * qty),
    carb_g: r1(perC * qty),
    fat_g: r1(perF * qty),
  };
}

function macroSummaryText(m) {
  return `${Math.round(m.kcal || 0)} kcal · P ${fmtQty(m.protein_g)}g · C ${fmtQty(m.carb_g)}g · F ${fmtQty(m.fat_g)}g`;
}

/**
 * Render danh sách thẻ action dưới 1 tin nhắn AI.
 */
export function renderAiActions(parentEl, {
  msg,
  actions = [],
  clientId,
  today,
  settings = { allow_meal_actions: true, allow_session_actions: true },
  slots = [],
  recipesMap = new Map(),
  exercisesMap = new Map(),
  logs = [],
  readOnly = false,
}) {
  if (!Array.isArray(actions) || !actions.length) return;

  const visible = [];
  actions.forEach((act, idx) => {
    if (!act || (act.t !== 'meal' && act.t !== 'session')) return;
    if (!readOnly) {
      if (act.t === 'meal' && settings?.allow_meal_actions === false) return;
      if (act.t === 'session' && settings?.allow_session_actions === false) return;
    }
    visible.push({ act, idx });
  });
  if (!visible.length) return;

  const box = document.createElement('div');
  box.className = 'ai-actions';
  const defaultSlot = pickDefaultMealSlot(slots);
  const tomorrow = addDays(today, 1);

  for (const { act, idx } of visible) {
    const logged = findLoggedAction(act, idx, msg, logs);

    if (act.t === 'meal') {
      const realRecipe = recipesMap.get(act.recipe_id) || null;
      const dishName = realRecipe?.name_vi || act.name || 'Món gợi ý';
      let qty = Number(logged?.payload?.qty ?? act.qty ?? 1) || 1;
      qty = Math.max(0.5, Math.min(3, Math.round(qty * 2) / 2));
      let added = Boolean(logged);
      let saving = false;

      const card = document.createElement('div');
      card.className = 'card ai-act-card ai-act-card--meal';
      card.dataset.aiAction = 'meal';
      card.dataset.recipeId = String(act.recipe_id || '');

      const mInit = computeMealDisplayMacros(act, realRecipe, qty);

      if (readOnly) {
        card.innerHTML = `
          <div class="row row--between" style="gap:8px;align-items:center">
            <strong>${esc(dishName)} <span class="small muted num">×${fmtQty(qty)} phần</span></strong>
            ${added ? `<span class="badge badge--ok">${icon('check', 12)} Đã thêm</span>` : ''}
          </div>
          <div class="small muted num" style="margin-top:4px">${esc(macroSummaryText(mInit))}</div>
        `;
      } else {
        const slotOptions = [
          ...slots.map((s) => `<option value="${esc(s.id)}"${s.id === (logged?.payload?.slot_id ?? defaultSlot) ? ' selected' : ''}>${esc(s.name)}</option>`),
          `<option value=""${!slots.length || (logged && !logged.payload?.slot_id) ? ' selected' : ''}>Ngoài bữa / ăn thêm</option>`,
        ].join('');

        card.innerHTML = `
          <div class="row row--between" style="gap:8px;align-items:flex-start">
            <strong style="flex:1;min-width:0">${esc(dishName)}</strong>
            <div class="ai-qty-step" data-noswipe>
              <button type="button" class="btn btn--ghost small ai-qty-btn" data-ai-qty="-0.5" aria-label="Giảm 0,5 phần"${added || qty <= 0.5 ? ' disabled' : ''}>−</button>
              <span class="small num ai-qty-val" data-ai-qty-val>${fmtQty(qty)} phần</span>
              <button type="button" class="btn btn--ghost small ai-qty-btn" data-ai-qty="0.5" aria-label="Tăng 0,5 phần"${added || qty >= 3 ? ' disabled' : ''}>+</button>
            </div>
          </div>
          <div class="small muted num ai-act-macros" data-ai-macros>${esc(macroSummaryText(mInit))}</div>
          <div class="row" style="gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap">
            <select class="input small" data-ai-slot aria-label="Chọn bữa ăn" style="flex:1;min-width:130px;min-height:38px" ${added ? 'disabled' : ''}>${slotOptions}</select>
            <button type="button" class="btn btn--primary small" data-ai-add-meal ${added ? 'disabled' : ''}>
              ${added ? `${icon('check', 14)} Đã thêm` : 'Thêm vào bữa ăn'}
            </button>
          </div>
        `;

        const minusBtn = card.querySelector('[data-ai-qty="-0.5"]');
        const plusBtn = card.querySelector('[data-ai-qty="0.5"]');
        const qtyValEl = card.querySelector('[data-ai-qty-val]');
        const macroEl = card.querySelector('[data-ai-macros]');
        const slotSel = card.querySelector('[data-ai-slot]');
        const addBtn = card.querySelector('[data-ai-add-meal]');

        const syncMealCard = () => {
          const curM = computeMealDisplayMacros(act, realRecipe, qty);
          qtyValEl.textContent = `${fmtQty(qty)} phần`;
          macroEl.textContent = macroSummaryText(curM);
          minusBtn.disabled = added || saving || qty <= 0.5;
          plusBtn.disabled = added || saving || qty >= 3;
          slotSel.disabled = added || saving;
          addBtn.disabled = added || saving;
        };

        card.querySelectorAll('[data-ai-qty]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (added || saving) return;
            const delta = Number(btn.dataset.aiQty);
            qty = Math.max(0.5, Math.min(3, Math.round((qty + delta) * 2) / 2));
            syncMealCard();
          });
        });

        addBtn.addEventListener('click', async () => {
          if (added || saving) return;
          saving = true;
          addBtn.disabled = true;
          addBtn.textContent = 'Đang thêm…';
          try {
            const recipe = realRecipe || await getRecipe(act.recipe_id);
            const slotId = slotSel.value || null;
            const slotName = slots.find((s) => s.id === slotId)?.name || '';
            const extraRow = extraFromRecipe(recipe, { clientId, date: today, slotId, qty });
            const saved = await addExtra(extraRow);
            const logRow = await logAiAction({
              client_id: clientId,
              kind: 'meal',
              ref_id: saved.id,
              payload: {
                message_id: msg?.id || null,
                action_index: idx,
                recipe_id: recipe.id,
                name: recipe.name_vi,
                qty,
                kcal: saved.kcal,
                protein_g: saved.protein_g,
                carb_g: saved.carb_g,
                fat_g: saved.fat_g,
                slot_id: slotId,
              },
            });
            if (logRow) logs.unshift(logRow);
            added = true;
            saving = false;
            addBtn.innerHTML = `${icon('check', 14)} Đã thêm`;
            syncMealCard();
            try { playSfx('whoosh', { volume: 0.5 }); } catch { /* */ }
            toast(slotName ? `Đã thêm vào ${slotName}.` : 'Đã thêm vào bữa ăn.');
          } catch (err) {
            saving = false;
            addBtn.textContent = 'Thêm vào bữa ăn';
            syncMealCard();
            toast(viError(err), 'error');
          }
        });
      }

      box.appendChild(card);
    } else if (act.t === 'session') {
      const titleText = String(act.title || 'Buổi tập gợi ý');
      const items = Array.isArray(act.items) ? act.items : [];
      let added = Boolean(logged);
      let saving = false;
      let createdSessionId = logged?.ref_id || null;

      const card = document.createElement('div');
      card.className = 'card ai-act-card ai-act-card--session';
      card.dataset.aiAction = 'session';

      const itemsHtml = items.map((it) => {
        const ex = exercisesMap.get(it.exercise_id);
        const name = ex ? exName(ex) : (it.name || 'Exercise');
        const parsed = parseRepsSpec(it.reps);
        const dur = it.duration_sec ?? parsed.duration_sec;
        const doseLabel = dur ? `${it.sets} × ${dur >= 120 ? `${Math.round(dur / 60)} phút` : `${dur} giây`}` : `${it.sets}×${it.reps}`;
        return `<li><span>${esc(name)}</span><span class="small muted num">${esc(doseLabel)}</span></li>`;
      }).join('');

      if (readOnly) {
        card.innerHTML = `
          <div class="row row--between" style="gap:8px;align-items:center">
            <strong>${esc(titleText)}</strong>
            ${added ? `<span class="badge badge--ok">${icon('check', 12)} Đã thêm</span>` : ''}
          </div>
          <ul class="ai-act-items">${itemsHtml}</ul>
        `;
      } else {
        const chosenInit = logged?.payload?.scheduled_on || today;
        card.innerHTML = `
          <div class="row row--between" style="gap:8px;align-items:center">
            <strong>${esc(titleText)}</strong>
            <span class="badge">${items.length} bài</span>
          </div>
          <ul class="ai-act-items">${itemsHtml}</ul>
          <div class="row" style="gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap">
            <select class="input small" data-ai-day aria-label="Chọn ngày tập" style="flex:1;min-width:120px;min-height:38px" ${added ? 'disabled' : ''}>
              <option value="${today}"${chosenInit === today ? ' selected' : ''}>Hôm nay</option>
              <option value="${tomorrow}"${chosenInit === tomorrow ? ' selected' : ''}>Ngày mai</option>
            </select>
            <button type="button" class="btn btn--primary small" data-ai-add-session ${added ? 'disabled' : ''}>
              ${added ? `${icon('check', 14)} Đã thêm` : 'Thêm buổi tập'}
            </button>
            <a class="btn btn--ghost small" data-ai-open-session href="${createdSessionId ? `#/client/session/${esc(createdSessionId)}` : '#'}" ${createdSessionId ? '' : 'hidden'}>Mở buổi tập →</a>
          </div>
        `;

        const daySel = card.querySelector('[data-ai-day]');
        const addBtn = card.querySelector('[data-ai-add-session]');
        const openLink = card.querySelector('[data-ai-open-session]');

        addBtn.addEventListener('click', async () => {
          if (added || saving) return;
          saving = true;
          addBtn.disabled = true;
          daySel.disabled = true;
          addBtn.textContent = 'Đang tạo…';
          try {
            const scheduledOn = daySel.value || today;
            const fullTitle = titleText.startsWith('AI gợi ý') ? titleText : `AI gợi ý · ${titleText}`;
            const blockItems = items.map((it) => {
              const parsed = parseRepsSpec(it.reps);
              const ex = exercisesMap.get(it.exercise_id) || null;
              const repsMin = it.reps_min ?? parsed.reps_min;
              const repsMax = it.reps_max ?? parsed.reps_max;
              const durationSec = it.duration_sec ?? parsed.duration_sec;
              return {
                exercise_id: it.exercise_id,
                sets: Number(it.sets) || 3,
                reps_min: repsMin,
                reps_max: repsMax,
                duration_sec: durationSec,
                rest_sec: aiRestSec({
                  exercise: ex,
                  item: { reps_min: repsMin, reps_max: repsMax, duration_sec: durationSec },
                  sessionType: act.session_type || '',
                }),
              };
            });
            const created = await createAdhocSession(clientId, {
              scheduled_on: scheduledOn,
              title: fullTitle,
              session_type: act.session_type || 'strength',
              mode: 'self',
              coach_note: 'Buổi do AI Coach gợi ý',
              blocks: [{ block_type: 'straight', label: 'Bài tập AI gợi ý', items: blockItems }],
            });
            const logRow = await logAiAction({
              client_id: clientId,
              kind: 'session',
              ref_id: created.id,
              payload: {
                message_id: msg?.id || null,
                action_index: idx,
                title: created.title,
                scheduled_on: scheduledOn,
                items_count: blockItems.length,
              },
            });
            if (logRow) logs.unshift(logRow);
            added = true;
            saving = false;
            createdSessionId = created.id;
            addBtn.innerHTML = `${icon('check', 14)} Đã thêm`;
            openLink.href = `#/client/session/${created.id}`;
            openLink.hidden = false;
            try { playSfx('chime', { volume: 0.4 }); } catch { /* */ }
            toast('Đã thêm buổi tập ngoài lịch.');
          } catch (err) {
            saving = false;
            addBtn.disabled = false;
            daySel.disabled = false;
            addBtn.textContent = 'Thêm buổi tập';
            toast(viError(err), 'error');
          }
        });
      }

      box.appendChild(card);
    }
  }

  if (box.childElementCount) parentEl.appendChild(box);
}
