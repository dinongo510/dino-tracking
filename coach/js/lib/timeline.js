// DINO-068 — Dòng thời gian hành trình (gom mốc theo ngày, tải theo trang 6 mốc/lần)
import { esc, fmtDate, icon } from '../ui.js';
import { sb } from '../supabaseClient.js';
import { signedUrls } from './files.js';
import { vnDateISO } from './weekly.js';
import { BADGES, badgeImage } from './achievements.js';
import { fmtNum } from './charts.js';

export const TIMELINE_PAGE_SIZE = 6;

const ANGLE_VI = { front: 'Trước', side: 'Nghiêng', back: 'Sau' };
const KIND_ORDER = { phase: 1, photo: 2, pr: 3, achievement: 4, scan: 5, measure: 6, checkin: 7 };

export function buildTimelineMilestones({
  phases = [],
  photos = [],
  prs = [],
  measurements = [],
  scans = [],
  checkins = [],
  achievements = [],
  photoUrls = {},
  badgeMap = null,
} = {}) {
  const bMap = badgeMap || new Map(BADGES.map((b) => [b.code, b]));
  const out = [];

  for (const p of (phases || [])) {
    if (!p || p.status === 'draft' || !p.start_date) continue;
    out.push({
      id: `phase_${p.id || p.start_date}`,
      kind: 'phase',
      date: p.start_date,
      icon: 'plan',
      title: `Phát hành giai đoạn: ${p.name || 'Giai đoạn mới'}`,
      sub: `${p.weeks || '—'} tuần · ${fmtDate(p.start_date)} → ${fmtDate(p.end_date)}`,
      detail: p.handover_note ? `Ghi chú: ${p.handover_note}` : `Thời lượng ${p.weeks || '—'} tuần`,
    });
  }

  for (const r of (photos || [])) {
    if (!r || !r.taken_on) continue;
    const url = photoUrls[r.storage_path] || '';
    const angleLabel = ANGLE_VI[r.angle] || r.angle || '';
    out.push({
      id: `photo_${r.id || `${r.taken_on}_${r.angle}`}`,
      kind: 'photo',
      date: r.taken_on,
      icon: 'camera',
      title: `Ảnh tiến độ (${angleLabel})`,
      sub: fmtDate(r.taken_on),
      thumbUrl: url,
      detail: `Chụp góc ${angleLabel.toLowerCase()} ngày ${fmtDate(r.taken_on)}.`,
    });
  }

  for (const pr of (prs || [])) {
    if (!pr || !pr.day) continue;
    const nm = pr.name_en || pr.name_vi || pr.name || 'Bài tập';
    out.push({
      id: `pr_${pr.exercise_id || nm}_${pr.day}`,
      kind: 'pr',
      date: pr.day,
      icon: 'lightning',
      title: `Kỷ lục mới: ${nm}`,
      sub: `${pr.value} ${pr.unit || ''}${pr.detail ? ` · ${pr.detail}` : ''}`,
      detail: `${nm}: ${pr.value} ${pr.unit || ''} (${pr.detail || pr.label || ''})`,
    });
  }

  for (const s of (scans || [])) {
    if (!s || !s.scanned_on) continue;
    const parts = [];
    if (s.weight_kg != null) parts.push(`${fmtNum(s.weight_kg)} kg`);
    if (s.smm_kg != null) parts.push(`Cơ ${fmtNum(s.smm_kg)} kg`);
    if (s.pbf_pct != null) parts.push(`Mỡ ${fmtNum(s.pbf_pct)}%`);
    out.push({
      id: `scan_${s.id || s.scanned_on}`,
      kind: 'scan',
      date: s.scanned_on,
      icon: 'body',
      title: 'Phiếu đo InBody',
      sub: parts.join(' · ') || fmtDate(s.scanned_on),
      detail: parts.join(' · ') || `Đo ngày ${fmtDate(s.scanned_on)}`,
    });
  }

  // Cân lẻ hằng ngày đã có ở biểu đồ → dòng thời gian chỉ giữ lần cân mới nhất mỗi tháng; lần có đo vòng thì giữ hết
  const lastWeighOfMonth = new Map();
  for (const m of (measurements || [])) {
    if (!m?.measured_on || m.weight_kg == null) continue;
    const k = m.measured_on.slice(0, 7);
    if (m.measured_on > (lastWeighOfMonth.get(k) || '')) lastWeighOfMonth.set(k, m.measured_on);
  }
  for (const m of (measurements || [])) {
    if (!m || !m.measured_on) continue;
    if (m.weight_kg == null && m.waist_cm == null && m.hip_cm == null) continue;
    if (m.waist_cm == null && m.hip_cm == null && lastWeighOfMonth.get(m.measured_on.slice(0, 7)) !== m.measured_on) continue;
    const parts = [];
    if (m.weight_kg != null) parts.push(`Cân ${fmtNum(m.weight_kg)} kg`);
    if (m.waist_cm != null) parts.push(`Eo ${fmtNum(m.waist_cm)} cm`);
    if (m.hip_cm != null) parts.push(`Hông ${fmtNum(m.hip_cm)} cm`);
    out.push({
      id: `meas_${m.id || m.measured_on}`,
      kind: 'measure',
      date: m.measured_on,
      icon: 'body',
      title: 'Cân đo cơ thể',
      sub: parts.join(' · '),
      detail: `${parts.join(' · ')} (${fmtDate(m.measured_on)})`,
    });
  }

  for (const ci of (checkins || [])) {
    const date = (ci?.created_at ? vnDateISO(ci.created_at) : '') || ci?.week_start;
    if (!date) continue;
    out.push({
      id: `ci_${ci.id || ci.week_start}`,
      kind: 'checkin',
      date,
      icon: 'check',
      title: `Check-in tuần ${ci.week_start ? `${ci.week_start.slice(8, 10)}/${ci.week_start.slice(5, 7)}` : ''}`,
      sub: ci.coach_reply ? 'Coach đã phản hồi' : 'Đã gửi check-in',
      detail: ci.coach_reply ? ('Phản hồi Coach: ' + ci.coach_reply) : 'Đã gửi báo cáo tuần cho Coach.',
    });
  }

  for (const a of (achievements || [])) {
    if (!a || !a.earned_at || /^steps_/.test(String(a.code || ''))) continue;
    const date = vnDateISO(a.earned_at);
    if (!date) continue;
    const b = bMap.get(a.code);
    if (!b) continue; // mã huy hiệu cũ không còn trong danh sách → không hiện mã thô
    out.push({
      id: `ach_${a.code}_${date}`,
      kind: 'achievement',
      date,
      icon: 'trophy',
      title: `Thành tựu: ${b?.name || a.code}`,
      sub: b?.desc || fmtDate(date),
      thumbUrl: b ? badgeImage(b) : '',
      detail: b?.desc || `Mở khóa ngày ${fmtDate(date)}`,
    });
  }

  out.sort((a, b) => {
    const dc = String(b.date).localeCompare(String(a.date));
    if (dc !== 0) return dc;
    return (KIND_ORDER[a.kind] || 9) - (KIND_ORDER[b.kind] || 9);
  });
  return out;
}

export function paginateMilestones(items = [], page = 1, pageSize = TIMELINE_PAGE_SIZE) {
  const p = Math.max(1, Math.floor(Number(page) || 1));
  const sz = Math.max(1, Math.floor(Number(pageSize) || TIMELINE_PAGE_SIZE));
  const end = p * sz;
  return {
    items: (items || []).slice(0, end),
    total: (items || []).length,
    page: p,
    pageSize: sz,
    hasMore: (items || []).length > end,
    remaining: Math.max(0, (items || []).length - end),
  };
}

function openTimelineDetailOverlay(item) {
  if (!item || typeof document === 'undefined') return;
  document.getElementById('timelineDetailOverlay')?.remove();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  const ov = document.createElement('div');
  ov.id = 'timelineDetailOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', item.title);
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">${esc(item.title)}</strong>
        <button type="button" class="btn btn--ghost small" id="btnTlClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" style="gap:10px">
        <div class="small muted">${esc(fmtDate(item.date))}</div>
        ${item.thumbUrl ? `<img src="${esc(item.thumbUrl)}" alt="${esc(item.title)}" style="width:100%;max-height:360px;object-fit:contain;border-radius:12px;background:var(--surface-2)">` : ''}
        <p style="margin:0">${esc(item.detail || item.sub || '')}</p>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const closeOv = () => { ov.remove(); document.body.style.overflow = prevOv; document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') closeOv(); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('#btnTlClose').onclick = closeOv;
  ov.onclick = (e) => { if (e.target === ov) closeOv(); };
}

export async function mountTimeline({
  host,
  clientId,
  prs = [],
  phases = [],
  measurements = [],
  scans = [],
  checkins = [],
  achievements = [],
} = {}) {
  if (!host || !clientId) return;
  let photos = [];
  let photoUrls = {};
  try {
    const db = await sb();
    const { data } = await db.from('progress_photos')
      .select('id, angle, taken_on, storage_path')
      .eq('client_id', clientId)
      .order('taken_on', { ascending: false })
      .limit(40);
    photos = data || [];
    if (photos.length) {
      photoUrls = await signedUrls(photos.map((p) => p.storage_path)).catch(() => ({}));
    }
  } catch { /* bỏ qua nếu chưa có ảnh */ }

  if (!host.isConnected) return;
  const all = buildTimelineMilestones({
    phases,
    photos,
    prs,
    measurements,
    scans,
    checkins,
    achievements,
    photoUrls,
  });

  let page = 1;
  const byId = new Map(all.map((m) => [m.id, m]));

  const paint = () => {
    const pg = paginateMilestones(all, page, TIMELINE_PAGE_SIZE);
    host.innerHTML = `
      <div class="card" id="journeyTimelineCard" style="margin-top:14px">
        <div class="row row--between" style="margin-bottom:8px">
          <div>
            <h3 style="margin:0">Dòng thời gian hành trình</h3>
            <span class="small muted">${pg.total} cột mốc</span>
          </div>
        </div>
        ${pg.items.length ? `
          <div class="tl-list">
            ${pg.items.map((m) => `
              <button type="button" class="tl-item" data-tl-id="${esc(m.id)}">
                <span class="tl-dot" aria-hidden="true">${icon(m.icon || 'star', 14)}</span>
                <span class="tl-body">
                  <span class="tl-top">
                    <strong>${esc(m.title)}</strong>
                    <span class="small muted">${esc(fmtDate(m.date))}</span>
                  </span>
                  <span class="small muted tl-sub">${esc(m.sub)}</span>
                </span>
                ${m.thumbUrl ? `<img class="tl-thumb" src="${esc(m.thumbUrl)}" alt="" loading="lazy">` : ''}
              </button>
            `).join('')}
          </div>
          ${pg.hasMore ? `<button type="button" class="btn btn--ghost btn--block small" id="btnTimelineMore" style="margin-top:10px">Xem thêm (${pg.remaining} mốc)</button>` : ''}
        ` : '<p class="small muted" style="margin:0">Chưa có cột mốc hành trình nào.</p>'}
      </div>
    `;
    host.querySelector('#btnTimelineMore')?.addEventListener('click', () => { page += 1; paint(); });
    host.querySelectorAll('[data-tl-id]').forEach((btn) => {
      btn.onclick = () => {
        const it = byId.get(btn.dataset.tlId);
        if (it) openTimelineDetailOverlay(it);
      };
    });
  };
  paint();
}
