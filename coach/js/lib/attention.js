// DINO-028 — Danh sách "Cần chú ý" cho Coach (hàm thuần + snooze 7 ngày, hợp nhất với alerts 0007)
import { addDays, mondayOf, todayISO } from './plan.js';
import { adherenceRange } from './nutrition.js';
import { currentPackage, pkgStatus, lockState } from './packages.js';
import { computeRolling7Weight } from './charts.js';
import { vnDateISO } from './weekly.js';
import { trainedInPain, trainInPainReason } from './painSafety.js';

export const SNOOZE_KEY = 'dcoach_attn_snooze';
export const SNOOZE_MS = 7 * 86400 * 1000;

export const SEVERITY_SCORE = {
  train_in_pain: 102,
  pain: 100,
  unreplied_msg: 95,
  missed: 90,
  high_rpe: 65,
  no_checkin: 60,
  inactive_5d: 58,
  package_low: 55,
  run_load: 35,
  low_eat: 32,
  weight_swing: 30,
};

export const RULE_LABEL_VI = {
  train_in_pain: 'Tập khi đang đau',
  pain: 'Báo đau',
  unreplied_msg: 'Tin chưa trả lời',
  missed: 'Bỏ buổi',
  high_rpe: 'Quá tải / RPE cao',
  no_checkin: 'Chưa gửi check-in',
  inactive_5d: 'Ít hoạt động',
  package_low: 'Gói tập sắp hết',
  run_load: 'Km tăng nhanh',
  low_eat: 'Ăn uống thiếu',
  weight_swing: 'Cân biến động nhanh',
};

export const RULE_LEVEL = {
  train_in_pain: 'high',
  pain: 'high',
  unreplied_msg: 'high',
  missed: 'high',
  high_rpe: 'medium',
  no_checkin: 'medium',
  inactive_5d: 'medium',
  package_low: 'medium',
  run_load: 'low',
  low_eat: 'low',
  weight_swing: 'low',
};

export const RULE_TEMPLATE_SLUG = {
  train_in_pain: 'pain',
  pain: 'pain',
  missed: 'missed',
  no_checkin: 'checkin',
  low_eat: 'protein',
  package_low: 'package',
};

export function snoozeId(clientId, rule) {
  return `${clientId}:${rule}`;
}

export function getSnoozeMap(store = (typeof localStorage !== 'undefined' ? localStorage : null), nowMs = Date.now()) {
  try {
    const raw = JSON.parse(store?.getItem(SNOOZE_KEY) || '{}');
    if (!raw || typeof raw !== 'object') return {};
    const out = {};
    for (const [k, exp] of Object.entries(raw)) {
      if (Number(exp) > nowMs) out[k] = Number(exp);
    }
    return out;
  } catch {
    return {};
  }
}

export function snoozeAttention(clientId, rule, store = (typeof localStorage !== 'undefined' ? localStorage : null), nowMs = Date.now()) {
  const map = getSnoozeMap(store, nowMs);
  map[snoozeId(clientId, rule)] = nowMs + SNOOZE_MS;
  try { store?.setItem(SNOOZE_KEY, JSON.stringify(map)); } catch { /* */ }
  return map;
}

export function isSnoozed(clientId, rule, snoozeMap = {}, nowMs = Date.now()) {
  const exp = snoozeMap?.[snoozeId(clientId, rule)];
  return Boolean(exp && Number(exp) > nowMs);
}

/**
 * Tính danh sách mục "Cần chú ý" hợp nhất từ open alerts (0007) + quy tắc trực tiếp.
 * Mọi mảng đầu vào đều tùy chọn; trả về mảng đã xếp giảm dần theo điểm mức độ.
 */
export function computeAttentionItems({
  clients = [],
  alerts = [],
  sessions = [],
  feedback = [],
  logs = [],
  checks = [],
  slotsByClient = {},
  measurements = [],
  checkins = [],
  messages = [],
  packages = [],
  pkgUsesById = {},
  now = new Date(),
  snoozeMap = null,
} = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const today = vnDateISO(new Date(nowMs)) || todayISO();
  const thisMon = mondayOf(today);
  const lastMon = addDays(thisMon, -7);
  const from7 = addDays(today, -6);
  const from5 = addDays(today, -4);
  const activeSnoozes = snoozeMap || getSnoozeMap(undefined, nowMs);

  const byClient = (rows, cid) => (rows || []).filter((r) => r.client_id === cid);
  const fbBySession = new Map((feedback || []).map((f) => [f.session_id, f]));
  const openAlerts = (alerts || []).filter((a) => !a.resolved_at);

  const items = [];

  for (const c of (clients || [])) {
    if (c.status && c.status !== 'active') continue;
    const cid = c.id;
    const clientAlerts = openAlerts.filter((a) => a.client_id === cid);
    const seenRule = new Map();

    const pushItem = (item) => {
      const rule = item.rule;
      if (isSnoozed(cid, rule, activeSnoozes, nowMs)) return;
      const existing = seenRule.get(rule);
      if (existing) {
        if (item.alertId && !existing.alertId) existing.alertId = item.alertId;
        return;
      }
      seenRule.set(rule, item);
      items.push(item);
    };

    const clientCreatedDay = c.created_at ? vnDateISO(c.created_at) : null;
    const csess = byClient(sessions, cid);
    const cfbs = byClient(feedback, cid);
    const clogs = byClient(logs, cid);
    const cchecks = byClient(checks, cid);
    const cmeas = byClient(measurements, cid);
    const ccis = byClient(checkins, cid);
    const cmsgs = byClient(messages, cid);
    const cpkgs = byClient(packages, cid);
    const slotsCount = Number(slotsByClient?.[cid] || 0);

    // 1. Hợp nhất các cảnh báo mở từ bảng alerts (0007)
    for (const al of clientAlerts) {
      const rule = al.kind === 'high_rpe' ? 'high_rpe' : al.kind === 'missed' ? 'missed' : al.kind === 'run_load' ? 'run_load' : 'pain';
      pushItem({
        clientId: cid,
        clientName: c.full_name || 'Khách',
        avatarPath: c.avatar_path || null,
        rule,
        level: RULE_LEVEL[rule],
        score: SEVERITY_SCORE[rule],
        label: RULE_LABEL_VI[rule],
        reason: al.message || RULE_LABEL_VI[rule],
        actionKind: 'alert',
        sessionId: al.ref_id || null,
        alertId: al.id,
        templateKey: RULE_TEMPLATE_SLUG[rule] || null,
      });
    }

    // 1b. DINO-051: báo đau TRƯỚC buổi nhưng vẫn tập (7 ngày gần nhất)
    {
      const tip = cfbs
        .filter((f) => f.created_at && vnDateISO(f.created_at) >= from7 && trainedInPain(f, clogs))
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];
      if (tip) {
        pushItem({
          clientId: cid,
          clientName: c.full_name || 'Khách',
          avatarPath: c.avatar_path || null,
          rule: 'train_in_pain',
          level: RULE_LEVEL.train_in_pain,
          score: SEVERITY_SCORE.train_in_pain,
          label: RULE_LABEL_VI.train_in_pain,
          reason: trainInPainReason(tip),
          actionKind: 'review',
          sessionId: tip.session_id || null,
          templateKey: 'pain',
        });
      }
    }

    // 2. Báo đau trong buổi tập gần nhất (nếu chưa có open alert pain)
    if (!seenRule.has('pain')) {
      const latestPainFb = cfbs
        .filter((f) => Array.isArray(f.pain) && f.pain.length > 0)
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];
      if (latestPainFb) {
        const areas = latestPainFb.pain.map((p) => `${p.area} (${p.level}/5)`).join(', ');
        pushItem({
          clientId: cid,
          clientName: c.full_name || 'Khách',
          avatarPath: c.avatar_path || null,
          rule: 'pain',
          level: 'high',
          score: SEVERITY_SCORE.pain,
          label: RULE_LABEL_VI.pain,
          reason: `Báo đau: ${areas}`,
          actionKind: 'chat',
          sessionId: latestPainFb.session_id || null,
          templateKey: 'pain',
        });
      }
    }

    // 3. Tin nhắn khách chưa trả lời > 24h
    if (cmsgs.length) {
      const sortedMsgs = [...cmsgs].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      const latest = sortedMsgs[0];
      if (latest && latest.author_id === cid && latest.created_at) {
        const ageMs = nowMs - Date.parse(latest.created_at);
        if (ageMs > 24 * 3600 * 1000) {
          const hrs = Math.floor(ageMs / 3600_000);
          pushItem({
            clientId: cid,
            clientName: c.full_name || 'Khách',
            avatarPath: c.avatar_path || null,
            rule: 'unreplied_msg',
            level: 'high',
            score: SEVERITY_SCORE.unreplied_msg,
            label: RULE_LABEL_VI.unreplied_msg,
            reason: `Khách nhắn ${hrs} giờ trước chưa trả lời`,
            actionKind: 'chat',
            sessionId: latest.context_type === 'session' ? latest.context_id : null,
            contextType: latest.context_type || 'general',
            contextId: latest.context_id || cid,
          });
        }
      }
    }

    // 4. Bỏ >= 2 buổi theo lịch liên tiếp (< today)
    if (!seenRule.has('missed')) {
      const scheduledPast = csess
        .filter((s) => !s.adhoc && s.scheduled_on && s.scheduled_on < today)
        .sort((a, b) => b.scheduled_on.localeCompare(a.scheduled_on));
      let streakMissed = 0;
      for (const s of scheduledPast) {
        if (fbBySession.get(s.id)?.completed) break;
        streakMissed += 1;
      }
      if (streakMissed >= 2) {
        pushItem({
          clientId: cid,
          clientName: c.full_name || 'Khách',
          avatarPath: c.avatar_path || null,
          rule: 'missed',
          level: 'high',
          score: SEVERITY_SCORE.missed,
          label: RULE_LABEL_VI.missed,
          reason: `Bỏ ${streakMissed} buổi theo lịch liên tiếp`,
          actionKind: 'chat',
          templateKey: 'missed',
        });
      }
    }

    // 5. RPE >= 9 hai buổi liên tiếp hoặc readiness đỏ 2 lần
    if (!seenRule.has('high_rpe')) {
      const doneFbs = csess
        .filter((s) => fbBySession.get(s.id)?.completed)
        .sort((a, b) => String(b.scheduled_on || '').localeCompare(String(a.scheduled_on || '')))
        .map((s) => ({ s, fb: fbBySession.get(s.id) }));
      const twoHighRpe = doneFbs.length >= 2 && Number(doneFbs[0].fb.session_rpe) >= 9 && Number(doneFbs[1].fb.session_rpe) >= 9;
      const twoRed = cfbs.filter((f) => f.readiness?.level === 'red').length >= 2;
      if (twoHighRpe || twoRed) {
        pushItem({
          clientId: cid,
          clientName: c.full_name || 'Khách',
          avatarPath: c.avatar_path || null,
          rule: 'high_rpe',
          level: 'medium',
          score: SEVERITY_SCORE.high_rpe,
          label: RULE_LABEL_VI.high_rpe,
          reason: twoHighRpe ? 'RPE ≥ 9 hai buổi liên tiếp' : 'Readiness thấp (đỏ) ≥ 2 buổi gần đây',
          actionKind: 'review',
          sessionId: doneFbs[0]?.s?.id || cfbs[0]?.session_id || null,
        });
      }
    }

    // 6. Chưa gửi check-in tuần trước (chỉ áp dụng nếu khách đã tham gia trước khi kết thúc tuần trước)
    if (!clientCreatedDay || clientCreatedDay <= addDays(lastMon, 6)) {
      const hasLastWeekCi = ccis.some((ci) => ci.week_start === lastMon);
      if (!hasLastWeekCi) {
        pushItem({
          clientId: cid,
          clientName: c.full_name || 'Khách',
          avatarPath: c.avatar_path || null,
          rule: 'no_checkin',
          level: 'medium',
          score: SEVERITY_SCORE.no_checkin,
          label: RULE_LABEL_VI.no_checkin,
          reason: `Chưa gửi check-in tuần ${lastMon.slice(8, 10)}/${lastMon.slice(5, 7)}`,
          actionKind: 'chat',
          templateKey: 'checkin',
        });
      }
    }

    // 7. Không ghi gì trong 5 ngày gần nhất (áp dụng nếu khách tạo >= 5 ngày trước)
    if (!clientCreatedDay || clientCreatedDay <= from5) {
      const hasSessionDone = csess.some((s) => fbBySession.get(s.id)?.completed && s.scheduled_on >= from5 && s.scheduled_on <= today);
      const hasLog = clogs.some((l) => l.done !== false && l.logged_at && vnDateISO(l.logged_at) >= from5);
      const hasMeal = cchecks.some((ch) => ch.check_date >= from5);
      const hasMeas = cmeas.some((m) => m.measured_on >= from5);
      const hasCi = ccis.some((ci) => ci.created_at && vnDateISO(ci.created_at) >= from5);
      if (!hasSessionDone && !hasLog && !hasMeal && !hasMeas && !hasCi) {
        pushItem({
          clientId: cid,
          clientName: c.full_name || 'Khách',
          avatarPath: c.avatar_path || null,
          rule: 'inactive_5d',
          level: 'medium',
          score: SEVERITY_SCORE.inactive_5d,
          label: RULE_LABEL_VI.inactive_5d,
          reason: 'Không có hoạt động nào trong 5 ngày qua',
          actionKind: 'chat',
          templateKey: 'missed',
        });
      }
    }

    // 8. Gói tập còn <= 2 buổi hoặc sắp hết hạn <= 7 ngày (hoặc đã hết hạn)
    if (cpkgs.length) {
      const curPkg = currentPackage(cpkgs, pkgUsesById, today);
      const lk = lockState(cpkgs, today);
      let pkgReason = '';
      if (curPkg) {
        const st = pkgStatus(curPkg, pkgUsesById[curPkg.id] || 0, today);
        if (st.expired || lk.locked) {
          pkgReason = lk.locked ? 'Gói đã hết hạn (đang khóa app)' : `Gói hết hạn (còn ${lk.graceLeft ?? 0} ngày ân hạn)`;
        } else if (st.left != null && st.left <= 2 && !st.ended) {
          pkgReason = `Gói chỉ còn ${st.left} buổi`;
        } else if (st.daysLeft != null && st.daysLeft <= 7 && !st.ended) {
          pkgReason = `Gói còn ${st.daysLeft} ngày hết hạn`;
        }
      } else if (lk.locked || lk.graceLeft != null) {
        pkgReason = lk.locked ? 'Gói đã hết hạn (đang khóa app)' : `Gói hết hạn (còn ${lk.graceLeft} ngày ân hạn)`;
      }
      if (pkgReason) {
        pushItem({
          clientId: cid,
          clientName: c.full_name || 'Khách',
          avatarPath: c.avatar_path || null,
          rule: 'package_low',
          level: 'medium',
          score: SEVERITY_SCORE.package_low,
          label: RULE_LABEL_VI.package_low,
          reason: pkgReason,
          actionKind: 'package',
          templateKey: 'package',
        });
      }
    }

    // 9. Ăn đúng < 40% trong 7 ngày
    if (slotsCount > 0) {
      const checks7 = cchecks.filter((ch) => ch.check_date >= from7 && ch.check_date <= today);
      if (checks7.length > 0 || (!clientCreatedDay || clientCreatedDay <= from7)) {
        const eatPct = adherenceRange(checks7, slotsCount, 7);
        if (eatPct != null && eatPct < 40) {
          pushItem({
            clientId: cid,
            clientName: c.full_name || 'Khách',
            avatarPath: c.avatar_path || null,
            rule: 'low_eat',
            level: 'low',
            score: SEVERITY_SCORE.low_eat,
            label: RULE_LABEL_VI.low_eat,
            reason: `Tuân thủ ăn 7 ngày chỉ đạt ${eatPct}% (< 40%)`,
            actionKind: 'chat',
            templateKey: 'protein',
          });
        }
      }
    }

    // 10. Cân TB 7 ngày đổi > 1.5%/tuần
    const measValid = cmeas.filter((m) => m.measured_on <= today && m.weight_kg != null);
    if (measValid.length >= 2) {
      const roll = computeRolling7Weight(measValid);
      if (roll.latestAvg != null && roll.delta7 != null) {
        const prevAvg = roll.latestAvg - roll.delta7;
        const pct = prevAvg > 0 ? Math.abs(roll.delta7 / prevAvg) * 100 : 0;
        if (pct > 1.5) {
          const sign = roll.delta7 > 0 ? '+' : '';
          pushItem({
            clientId: cid,
            clientName: c.full_name || 'Khách',
            avatarPath: c.avatar_path || null,
            rule: 'weight_swing',
            level: 'low',
            score: SEVERITY_SCORE.weight_swing,
            label: RULE_LABEL_VI.weight_swing,
            reason: `Cân TB 7 ngày biến động ${sign}${String(roll.delta7).replace('.', ',')} kg (${pct.toFixed(1)}%/tuần)`,
            actionKind: 'progress',
          });
        }
      }
    }
  }

  return sortAttentionItems(items);
}

export function sortAttentionItems(items = []) {
  return [...items].sort((a, b) => b.score - a.score || String(a.clientName || '').localeCompare(String(b.clientName || ''), 'vi'));
}

function actionForItem(it) {
  if (!it) return null;
  if (it.actionKind === 'alert' && it.alertId) return { kind: 'alert', label: 'Xem cảnh báo', alertId: it.alertId };
  if (it.actionKind === 'review' && it.sessionId) return { kind: 'review', label: 'Xem buổi', sessionId: it.sessionId };
  if (it.actionKind === 'package' || it.rule === 'package_low') return { kind: 'package', label: 'Gia hạn gói' };
  if (it.actionKind === 'progress' || it.rule === 'weight_swing') return { kind: 'progress', label: 'Tiến độ' };
  return { kind: 'chat', label: 'Nhắn tin', templateKey: it.templateKey || '' };
}

/**
 * Gộp danh sách "Cần chú ý" theo từng khách, giữ nguyên thứ tự ưu tiên cao → thấp.
 */
export function groupAttentionByClient(items = []) {
  const sorted = sortAttentionItems(items);
  const byClient = new Map();
  for (const it of sorted) {
    let g = byClient.get(it.clientId);
    if (!g) {
      g = {
        clientId: it.clientId,
        clientName: it.clientName || 'Khách',
        avatarPath: it.avatarPath || null,
        topItem: it,
        maxScore: it.score,
        level: it.level || 'low',
        reasons: [],
      };
      byClient.set(it.clientId, g);
    }
    g.reasons.push(it);
  }

  return [...byClient.values()].map((g) => {
    const primary = actionForItem(g.topItem);
    let secondary = null;
    if (primary.kind !== 'chat') {
      const chatSrc = g.reasons.find((r) => r.templateKey) || g.topItem;
      secondary = { kind: 'chat', label: 'Nhắn tin', templateKey: chatSrc?.templateKey || '' };
    } else {
      const rev = g.reasons.find((r) => r.sessionId);
      const pkg = g.reasons.find((r) => r.rule === 'package_low');
      const ci = g.reasons.find((r) => r.rule === 'no_checkin');
      const prog = g.reasons.find((r) => r.actionKind === 'progress');
      if (rev) secondary = { kind: 'review', label: 'Xem buổi', sessionId: rev.sessionId };
      else if (pkg) secondary = { kind: 'package', label: 'Gia hạn gói' };
      else if (ci) secondary = { kind: 'checkin', label: 'Xem check-in' };
      else if (prog) secondary = { kind: 'progress', label: 'Tiến độ' };
    }
    return { ...g, primary, secondary };
  });
}
