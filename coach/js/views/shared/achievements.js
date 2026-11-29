// DINO-022 — Màn hình Thành tựu & Huy hiệu (Dành cho cả Khách & Coach)
import { render, $, esc, toast, icon } from '../../ui.js';
import { fmtNum } from '../../lib/charts.js';
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
import { sb } from '../../supabaseClient.js';
import { clientTabs } from '../client/home.js';
import { coachTabs } from '../coach/home.js';
import {
  TIERS,
  GROUPS,
  BADGES,
  getUserTier,
  svgBadgeIcon,
  getSoundEnabled,
  setSoundEnabled,
  evaluateMetrics,
  evaluateBadges,
  fetchAchievements,
  fetchDailySteps,
  logDailySteps,
  checkAndUnlockAchievements,
} from '../../lib/achievements.js';
import { todayISO } from '../../lib/plan.js';

let CURRENT_FILTER = 'all';

export const clientAchievementsView = ({ profile }) => achievementsView({ params: { id: profile.id }, profile });

export async function achievementsView({ params, profile }) {
  const isCoach = profile.role === 'coach';
  const clientId = params.id || profile.id;
  const isSelf = clientId === profile.id;

  if (isCoach && !isSelf) {
    coachTabs();
  } else {
    clientTabs();
  }

  render(`<div class="skeleton-line" style="width:180px;height:24px;margin-bottom:12px"></div>
    <div class="skeleton-card" style="height:140px;margin-bottom:16px"></div>
    <div class="skeleton-card" style="height:280px"></div>`);

  const db = await sb();

  // Tải dữ liệu song song
  const [
    clientProf,
    achievements,
    dailySteps,
    sessions,
    mealChecks,
    measurements,
    checkins,
    intake,
    adhocList,
  ] = await Promise.all([
    db.from('profiles').select('id, full_name, phone').eq('id', clientId).maybeSingle().then((r) => r.data || {}),
    fetchAchievements(clientId),
    fetchDailySteps(clientId),
    db.from('sessions').select('id, scheduled_on, status, is_completed, completed_at, blocks').eq('client_id', clientId).then((r) => r.data || []),
    db.from('meal_checks').select('check_date, level').eq('client_id', clientId).then((r) => r.data || []),
    db.from('measurements').select('measured_on, weight_kg, muscle_mass_kg').eq('client_id', clientId).order('measured_on', { ascending: true }).then((r) => r.data || []),
    db.from('checkins').select('week_start').eq('client_id', clientId).then((r) => r.data || []),
    db.from('health_intakes').select('weight, goal, initial_weight').eq('client_id', clientId).maybeSingle().then((r) => r.data || {}),
    db.from('sessions').select('id, scheduled_on, status, is_completed, completed_at, blocks').eq('client_id', clientId).eq('adhoc', true).then((r) => r.data || []),
  ]);

  // Gom các buổi tập (cả chính khóa + tự do hoàn thành)
  const allSessions = [...sessions];
  for (const s of adhocList) {
    if (!allSessions.some((x) => x.id === s.id)) allSessions.push(s);
  }

  // Lấy dữ liệu PR
  let personalRecords = [];
  try {
    const { loadExercises } = await import('../../lib/exercises.js');
    const { personalRecords: getPRs } = await import('../../lib/dashboard.js');
    const { data: logs } = await db.from('workout_logs').select('set_num, reps, load_kg, completed, block_item_id, entered_at').eq('client_id', clientId);
    const { data: items } = await db.from('block_items').select('id, exercise_id, session_block_id').eq('client_id', clientId);
    const exercises = await loadExercises();
    if (logs && items && exercises) {
      personalRecords = getPRs(logs, items, exercises, todayISO());
    }
  } catch (err) {
    console.warn('Lỗi load PRs:', err);
  }

  const initialWeight = Number(intake.initial_weight || intake.weight) || null;

  // Tính toán metrics
  const metrics = evaluateMetrics({
    sessions: allSessions,
    mealChecks,
    measurements,
    checkins,
    personalRecords,
    dailySteps,
    initialWeight,
  });

  const existingCodes = new Set(achievements.map((a) => a.code));
  const evaluatedBadges = evaluateBadges(metrics, existingCodes);
  const earnedBadges = evaluatedBadges.filter((b) => b.unlocked);
  const tierInfo = getUserTier(earnedBadges.length);

  const today = todayISO();
  const todayStepsRow = dailySteps.find((s) => s.day === today);
  const currentTodaySteps = todayStepsRow ? todayStepsRow.steps : 0;

  function renderView() {
    const soundOn = getSoundEnabled();
    const filteredBadges = CURRENT_FILTER === 'all'
      ? evaluatedBadges
      : evaluatedBadges.filter((b) => b.group === CURRENT_FILTER);

    const clientName = clientProf.full_name || 'Học viên';

    render(`
      <div class="row row--between no-print" style="margin-bottom:12px;align-items:center">
        <a href="${isCoach && !isSelf ? `#/coach/client/${clientId}` : '#/client/body'}" style="text-decoration:none;font-weight:600">
          ← ${isCoach && !isSelf ? `Khách: ${esc(clientName)}` : 'Tiến độ'}
        </a>
        ${isSelf ? `
          <button type="button" class="btn btn--ghost small" id="btnToggleSound" style="display:inline-flex;align-items:center;gap:6px">
            ${soundOn ? `${icon('bell', 16)} Âm báo: Bật` : `${icon('bellOff', 16)} Âm báo: Tắt`}
          </button>
        ` : ''}
      </div>

      <h1 style="margin:0 0 4px">Thành tựu &amp; Kỷ lục</h1>
      <p class="small muted" style="margin-bottom:16px">
        ${isCoach && !isSelf ? `Huy hiệu và mốc tập luyện của <strong>${esc(clientName)}</strong>` : 'Bộ sưu tập cột mốc kiên định trên hành trình rèn luyện'}
      </p>

      <!-- Card Cấp bậc hiện tại (Tier) -->
      <div class="card" id="userTierCard" style="margin-bottom:18px;position:relative;overflow:hidden;border:1.5px solid rgba(220, 38, 38, 0.45);background:radial-gradient(circle at 50% 15%, rgba(220, 38, 38, 0.16), transparent 70%), var(--surface-1, #121217);box-shadow:0 4px 20px rgba(0,0,0,0.3);text-align:center;padding:20px 16px">
        <div class="art-frame" style="width:84px;height:84px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle, rgba(220, 38, 38, 0.3), transparent 70%);border:2px solid var(--tint);box-shadow:0 0 20px var(--glow);margin:0 auto 16px;overflow:hidden">
          <img src="${tierInfo.current.image}" width="72" height="72" alt="${esc(tierInfo.current.name)}" loading="lazy" style="width:100%;height:100%;object-fit:contain" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
          <div style="display:none;width:100%;height:100%;align-items:center;justify-content:center;color:var(--tint)">
            ${svgBadgeIcon(tierInfo.current.icon, 44)}
          </div>
        </div>
        <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--tint);margin-bottom:4px">
          CẤP BẬC · CẤP ${tierInfo.current.level}
        </div>
        <div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;margin:0 0 6px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
          ${esc(tierInfo.current.name)}
        </div>
        <div class="small muted" style="line-height:1.35;max-width:340px;margin:0 auto 16px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
          ${esc(tierInfo.current.desc)}
        </div>
        <div style="max-width:380px;margin:0 auto;text-align:left">
          <div class="row row--between small" style="margin-bottom:6px">
            <span style="font-weight:600">${earnedBadges.length} / ${BADGES.length} huy hiệu</span>
            <span class="muted">${tierInfo.next ? `Cấp sau: ${esc(tierInfo.next.name)} (${tierInfo.next.minBadges} huy hiệu)` : 'Đã đạt cấp tối đa'}</span>
          </div>
          <div style="width:100%;height:8px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden">
            <div style="width:${tierInfo.progress}%;height:100%;border-radius:999px;background:linear-gradient(90deg, var(--tint), var(--accent, #ff7a00));transition:width 0.4s ease"></div>
          </div>
        </div>
      </div>

      <!-- Thẻ nhập số bước chân ngày (chỉ hiện cho học viên) -->
      ${isSelf ? `
        <div class="card" id="stepEntryCard" style="margin-bottom:20px;padding:16px">
          <div class="row row--between" style="align-items:center;margin-bottom:8px">
            <strong style="font-size:15px;color:var(--text);display:flex;align-items:center;gap:6px">
              ${svgBadgeIcon('footsteps', 18)} Bước chân hôm nay
            </strong>
            <span class="small muted">${today.slice(8, 10)}/${today.slice(5, 7)}</span>
          </div>
          <div class="row" style="gap:8px;align-items:center">
            <input type="number" id="stepsInput" class="num" min="0" max="100000" step="500" value="${currentTodaySteps || ''}" placeholder="Nhập số bước (VD: 8500)" style="flex:1;text-align:center;font-size:20px;padding:8px 12px">
            <button type="button" class="btn btn--primary" id="btnSaveSteps" style="padding:10px 16px;white-space:nowrap">
              Lưu bước
            </button>
          </div>
          <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">
            <button type="button" class="chip chip-step" data-add="2000">+2.000</button>
            <button type="button" class="chip chip-step" data-add="5000">+5.000</button>
            <button type="button" class="chip chip-step" data-add="10000">+10.000</button>
            <span class="small muted" style="margin-left:auto;align-self:center">Tổng tích lũy: <strong class="num">${metrics.steps_total.toLocaleString('vi-VN')}</strong> bước</span>
          </div>
        </div>
      ` : ''}

      <!-- Bộ lọc nhóm huy hiệu (Chips) -->
      <div class="chips no-print" role="group" aria-label="Nhóm thành tựu" style="margin-bottom:16px;overflow-x:auto;padding-bottom:4px">
        <button class="chip ${CURRENT_FILTER === 'all' ? 'chip--active' : ''}" data-group="all" aria-pressed="${CURRENT_FILTER === 'all'}">
          Tất cả (${evaluatedBadges.length})
        </button>
        ${Object.values(GROUPS).map((g) => {
          const countGroup = evaluatedBadges.filter((b) => b.group === g.key && b.unlocked).length;
          const totalGroup = evaluatedBadges.filter((b) => b.group === g.key).length;
          return `
            <button class="chip ${CURRENT_FILTER === g.key ? 'chip--active' : ''}" data-group="${g.key}" aria-pressed="${CURRENT_FILTER === g.key}">
              ${esc(g.name)} (${countGroup}/${totalGroup})
            </button>
          `;
        }).join('')}
      </div>

      <!-- Danh sách huy hiệu theo lưới -->
      <div id="badgesGrid" style="display:grid;grid-template-columns:repeat(auto-fill, minmax(145px, 1fr));gap:12px;margin-bottom:30px">
        ${filteredBadges.map((b) => {
          const groupMeta = GROUPS[b.group] || {};
          const isUnlocked = b.unlocked;

          return `
            <div class="card badge-card ${isUnlocked ? 'badge-card--unlocked' : 'badge-card--locked'}" data-code="${esc(b.code)}" style="display:flex;flex-direction:column;align-items:center;text-align:center;padding:14px 10px;border-radius:16px;${isUnlocked ? 'border:1.5px solid rgba(220, 38, 38, 0.45);background:linear-gradient(145deg, rgba(220, 38, 38, 0.12), rgba(255,255,255,0.02));box-shadow:0 4px 16px rgba(220, 38, 38, 0.15)' : 'opacity:0.55;border:1px dashed var(--line);background:var(--surface-2, rgba(255,255,255,0.02))'}">
              <div style="width:100%;display:flex;justify-content:flex-end;min-height:20px;margin-bottom:4px">
                ${isUnlocked
                  ? `<span class="badge badge--ok" style="font-size:10px;padding:2px 6px;display:inline-flex;align-items:center;gap:3px">${icon('check', 11)} Đã đạt</span>`
                  : `<span class="small muted" style="font-size:11px;font-weight:600">${esc(b.remainingLabel)}</span>`}
              </div>

              <div class="art-frame" style="width:68px;height:68px;border-radius:16px;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;overflow:hidden;flex-shrink:0;${isUnlocked ? 'background:radial-gradient(circle, rgba(220, 38, 38, 0.35), transparent 70%);border:1.5px solid var(--tint);box-shadow:0 0 14px var(--glow)' : 'background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1)'}">
                <img src="${groupMeta.image || '/coach/img/art/ach/buoi-tap.webp'}" width="64" height="64" alt="${esc(groupMeta.name)}" loading="lazy" style="width:100%;height:100%;object-fit:contain;${isUnlocked ? '' : 'filter:grayscale(1);opacity:0.45'}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
                <div style="display:none;width:100%;height:100%;align-items:center;justify-content:center;color:${isUnlocked ? 'var(--tint)' : 'var(--muted)'}">
                  ${isUnlocked ? svgBadgeIcon(groupMeta.icon || 'trophy', 32) : svgBadgeIcon('lock', 26)}
                </div>
              </div>

              <div style="width:100%;margin-bottom:4px">
                <div style="font-weight:700;font-size:14px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(b.name)}">${esc(b.name)}</div>
              </div>
              <div class="small muted" style="line-height:1.3;font-size:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:31px;margin-bottom:12px;width:100%">${esc(b.desc)}</div>

              <div style="margin-top:auto;width:100%">
                <div class="row row--between small" style="margin-bottom:4px;font-size:11px">
                  <span class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:55%">${esc(groupMeta.name)}</span>
                  <span class="num" style="font-weight:600">${fmtNum(b.current)}/${fmtNum(b.threshold)} ${b.unit}</span>
                </div>
                <div style="width:100%;height:6px;border-radius:999px;background:rgba(255,255,255,0.06);overflow:hidden">
                  <div style="width:${b.progress}%;height:100%;border-radius:999px;background:${isUnlocked ? 'var(--tint)' : 'linear-gradient(90deg, rgba(255,255,255,0.2), var(--tint))'};transition:width 0.3s ease"></div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `);

    // Gắn sự kiện chuyển nhóm lọc
    $$('.chips button[data-group]').forEach((btn) => {
      btn.onclick = () => {
        CURRENT_FILTER = btn.getAttribute('data-group');
        renderView();
      };
    });

    // Bật / tắt âm báo
    const btnSound = $('#btnToggleSound');
    if (btnSound) {
      btnSound.onclick = () => {
        const nextState = !getSoundEnabled();
        setSoundEnabled(nextState);
        toast(nextState ? 'Đã bật âm báo thành tựu' : 'Đã tắt âm báo');
        renderView();
      };
    }

    // Gắn sự kiện nhập bước chân
    const stepsInput = $('#stepsInput');
    const btnSaveSteps = $('#btnSaveSteps');
    if (btnSaveSteps && stepsInput) {
      btnSaveSteps.onclick = async () => {
        const val = parseInt(stepsInput.value, 10);
        if (isNaN(val) || val < 0) {
          return toast('Vui lòng nhập số bước hợp lệ (>= 0)');
        }
        btnSaveSteps.disabled = true;
        btnSaveSteps.textContent = 'Đang lưu…';
        try {
          await logDailySteps(clientId, today, val);
          toast('Đã lưu số bước chân hôm nay!');

          // Kiểm tra và tự động mở khóa huy hiệu mới nếu đạt mốc
          const updatedSteps = await fetchDailySteps(clientId);
          const newBadges = await checkAndUnlockAchievements(clientId, {
            sessions: allSessions,
            mealChecks,
            measurements,
            checkins,
            personalRecords,
            dailySteps: updatedSteps,
            initialWeight,
          });

          // Tải lại dữ liệu trang
          achievementsView({ params, profile });
        } catch (err) {
          console.error('Lỗi lưu bước chân:', err);
          toast('Lỗi khi lưu bước chân: ' + (err.message || err));
          btnSaveSteps.disabled = false;
          btnSaveSteps.textContent = 'Lưu bước';
        }
      };

      // Các nút bấm nhanh +2000, +5000, +10000
      $$('.chip-step').forEach((chip) => {
        chip.onclick = () => {
          const add = parseInt(chip.getAttribute('data-add'), 10) || 0;
          const cur = parseInt(stepsInput.value, 10) || 0;
          stepsInput.value = cur + add;
        };
      });
    }
  }

  renderView();

  // Kiểm tra mở khóa huy hiệu mới ngầm định kỳ khi vào màn hình
  if (isSelf) {
    checkAndUnlockAchievements(clientId, {
      sessions: allSessions,
      mealChecks,
      measurements,
      checkins,
      personalRecords,
      dailySteps,
      initialWeight,
    }).catch(() => {});
  }
}
