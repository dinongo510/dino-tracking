// DINO-027 — Giao diện Wrapped Tổng kết tuần (full-screen story viewer, không dùng <dialog>) + Preview Thẻ Chia sẻ PNG
import { esc, icon, toast } from '../../ui.js';
import { applyArtTheme } from '../../lib/art.js';
import { playSfx } from '../../lib/sfx.js';
import { markWrappedSeen } from '../../lib/weekly.js';
import { buildSharePayload, renderShareCardCanvas, shareOrDownloadCard } from '../../lib/shareCard.js';

const SLIDE_MS = 4000;
const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN');
const fmtDec = (n) => String(Math.round((Number(n) || 0) * 10) / 10).replace('.', ',');

function animateCountUps(container) {
  if (!container) return;
  const reduced = prefersReduced();
  container.querySelectorAll('[data-count]').forEach((el) => {
    const raw = Number(el.dataset.count || 0);
    const dec = Number(el.dataset.dec || 0);
    const suffix = el.dataset.suffix || '';
    const renderVal = (v) => {
      el.textContent = (dec > 0 ? fmtDec(v) : fmtInt(v)) + suffix;
    };
    if (reduced || raw <= 0) { renderVal(raw); return; }
    const start = performance.now();
    const dur = 260;
    const step = (now) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      renderVal(raw * eased);
      if (t < 1 && el.isConnected) requestAnimationFrame(step);
      else if (el.isConnected) renderVal(raw);
    };
    requestAnimationFrame(step);
  });
}

function buildSlides(summary, { firstName, canShare }) {
  const s = summary || {};
  const slides = [];

  // Slide 1: Buổi tập + Chuỗi
  slides.push({
    key: 'sessions',
    art: '/coach/img/art/eq/huy-chuong.webp',
    kicker: `TỔNG KẾT TUẦN · ${s.weekLabel || ''}`,
    title: 'Nhịp tập tuần qua',
    heroHtml: `<div class="wrapped-big num"><span data-count="${s.completedCount || 0}" data-suffix="">${s.completedCount || 0}</span>${s.plannedCount ? `<span class="wrapped-denom">/${s.plannedCount}</span>` : ''}</div>
      <div class="wrapped-sub">buổi tập hoàn thành</div>`,
    bodyHtml: s.streak > 0
      ? `<div class="wrapped-pill">${icon('lightning', 16)} Chuỗi ${s.streak} ngày tập liên tiếp</div>`
      : '<p class="wrapped-note">Mỗi buổi hoàn thành đều cộng dồn vào phong độ dài hạn.</p>',
  });

  // Slide 2: Tổng tạ + km
  const volArt = s.volumeEq?.milestone?.image || s.distEq?.milestone?.image || '/coach/img/art/eq/xe-buyt.webp';
  const hasVol = s.totalVolumeKg > 0;
  const hasKm = s.totalKm > 0;
  slides.push({
    key: 'volume',
    art: volArt,
    kicker: 'KHỐI LƯỢNG VẬN ĐỘNG',
    title: hasVol && hasKm ? 'Sức mạnh & Sức bền' : hasKm ? 'Quãng đường đã chạy' : 'Tổng khối lượng tạ',
    heroHtml: hasVol
      ? `<div class="wrapped-big num"><span data-count="${Math.round(s.totalVolumeKg)}" data-suffix=" kg">${fmtInt(s.totalVolumeKg)} kg</span></div>
         ${hasKm ? `<div class="wrapped-sub wrapped-sub--hi">+ <span data-count="${s.totalKm}" data-dec="1" data-suffix=" km">${fmtDec(s.totalKm)} km</span> chạy bộ</div>` : ''}`
      : hasKm
        ? `<div class="wrapped-big num"><span data-count="${s.totalKm}" data-dec="1" data-suffix=" km">${fmtDec(s.totalKm)} km</span></div>`
        : '<div class="wrapped-big">Khởi động</div>',
    bodyHtml: `<div class="wrapped-eq-list">
      ${hasVol && s.volumeEq?.sentence ? `<div class="wrapped-pill">${esc(s.volumeEq.sentence)}</div>` : ''}
      ${hasKm && s.distEq?.sentence ? `<div class="wrapped-pill">${esc(s.distEq.sentence)}</div>` : ''}
      ${!hasVol && !hasKm ? '<p class="wrapped-note">Ghi lại mức tạ hoặc quãng đường để mở khóa cột mốc quy đổi thú vị.</p>' : ''}
    </div>`,
  });

  // Slide 3: PR mới & Huy hiệu
  const badgeArt = s.badgesEarned?.[0]?.image || '/coach/img/art/eq/huy-chuong.webp';
  const prs = s.newPrs || [];
  const badges = s.badgesEarned || [];
  slides.push({
    key: 'prs',
    art: badgeArt,
    kicker: 'CỘT MỐC & KỶ LỤC',
    title: prs.length || badges.length ? 'Dấu ấn bứt phá' : 'Tích lũy nền tảng',
    heroHtml: `<div class="wrapped-big num"><span data-count="${prs.length + badges.length}" data-suffix="">${prs.length + badges.length}</span></div>
      <div class="wrapped-sub">${prs.length ? `${prs.length} kỷ lục 1RM mới` : ''}${prs.length && badges.length ? ' · ' : ''}${badges.length ? `${badges.length} huy hiệu mới` : ''}${!prs.length && !badges.length ? 'Tuần giữ nhịp ổn định' : ''}</div>`,
    bodyHtml: (prs.length || badges.length)
      ? `<ul class="wrapped-list">
          ${prs.map((p) => `<li><strong>${esc(p.name)}</strong> <span class="num">${fmtDec(p.e1rm)} kg e1RM</span></li>`).join('')}
          ${badges.slice(0, 3).map((b) => `<li>${icon('trophy', 15)} <strong>${esc(b.name)}</strong></li>`).join('')}
        </ul>`
      : '<p class="wrapped-note">Tăng tạ hoặc thêm hiệp khi cảm thấy sẵn sàng để mở khóa PR tuần tới.</p>',
  });

  // Slide 4: Nhóm cơ & Thói quen
  const tm = s.topMuscle;
  const extras = [];
  if (tm?.exercises?.length) {
    extras.push(`<div class="wrapped-stat-row"><span>Bài tập nổi bật</span><strong>${esc(tm.exercises.slice(0, 2).map((e) => `${e.name} (${e.sets})`).join(', '))}</strong></div>`);
  }
  if (s.proteinGoalDays != null) extras.push(`<div class="wrapped-stat-row"><span>Đủ bữa mục tiêu</span><strong>${s.proteinGoalDays}/7 ngày</strong></div>`);
  if (s.avgSteps != null) extras.push(`<div class="wrapped-stat-row"><span>Bước chân trung bình</span><strong class="num">${fmtInt(s.avgSteps)} bước/ngày</strong></div>`);
  slides.push({
    key: 'habits',
    art: '/coach/img/art/ach/chuoi-lua.webp',
    kicker: 'NHÓM CƠ & THÓI QUEN',
    title: tm ? `Ưu tiên nhóm ${tm.label}` : 'Nhịp sinh hoạt tuần',
    heroHtml: tm
      ? `<div class="wrapped-big num"><span data-count="${tm.sets}" data-suffix=" hiệp">${tm.sets} hiệp</span></div>
         <div class="wrapped-sub">nhóm cơ ${esc(tm.label)}</div>`
      : '<div class="wrapped-big">Sẵn sàng</div>',
    bodyHtml: extras.length
      ? `<div class="wrapped-stats-box">${extras.join('')}</div>`
      : '<p class="wrapped-note">Duy trì check-in và ghi hiệp tập để thấy bức tranh cân bằng nhóm cơ rõ nét hơn.</p>',
  });

  // Slide 5: Tổng kết & Chia sẻ
  slides.push({
    key: 'finale',
    art: '/coach/img/art/eq/huy-chuong.webp',
    kicker: 'DINOMET WRAPPED',
    title: firstName ? `Tuyệt vời, ${firstName}!` : 'Hoàn thành tuần tập!',
    heroHtml: `<div class="wrapped-recap">
      <div><span class="wrapped-recap-k">Buổi</span><strong class="num">${s.completedCount || 0}${s.plannedCount ? `/${s.plannedCount}` : ''}</strong></div>
      <div><span class="wrapped-recap-k">Tổng tạ</span><strong class="num">${fmtInt(s.totalVolumeKg)} kg</strong></div>
      <div><span class="wrapped-recap-k">Chạy bộ</span><strong class="num">${fmtDec(s.totalKm)} km</strong></div>
    </div>`,
    bodyHtml: canShare
      ? '<button type="button" class="btn btn--primary btn--lg wrapped-share-btn" id="btnWrappedShare">Chia sẻ tuần này</button>'
      : '<p class="wrapped-note">Chế độ xem tổng kết tuần của học viên (chỉ xem).</p>',
  });

  return slides;
}

/**
 * Mở Story Tổng kết tuần toàn màn hình (div overlay, an toàn trên iOS Safari).
 */
export function openWrappedStory({ summary, fullName = '', canShare = true, now = new Date() } = {}) {
  if (!summary) return;
  if (typeof window !== 'undefined') window.__lastWrappedSummary = summary;
  markWrappedSeen(summary.weekStart);

  document.getElementById('wrappedOverlay')?.remove();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const firstName = String(fullName || '').trim().split(/\s+/).filter(Boolean).pop() || '';
  const slides = buildSlides(summary, { firstName, canShare });

  const overlay = document.createElement('div');
  overlay.id = 'wrappedOverlay';
  overlay.className = 'wrapped-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `Tổng kết tuần ${summary.weekLabel || ''}`);

  overlay.innerHTML = `
    <div class="wrapped-stage">
      <div class="wrapped-progress" role="presentation">
        ${slides.map((_, i) => `<div class="wrapped-bar"><span class="wrapped-bar-fill" data-bar="${i}"></span></div>`).join('')}
      </div>
      <div class="wrapped-head">
        <span class="wrapped-brand">DINOMET · ${esc(summary.weekLabel || '')}</span>
        <button type="button" class="wrapped-close" id="btnWrappedClose" aria-label="Đóng tổng kết">${icon('close', 20)}</button>
      </div>
      <div class="wrapped-slides" id="wrappedSlides">
        ${slides.map((sl, i) => `
          <section class="wrapped-slide${i === 0 ? ' is-active' : ''}" data-slide="${i}" aria-hidden="${i === 0 ? 'false' : 'true'}">
            <div class="wrapped-kicker">${esc(sl.kicker)}</div>
            <div class="wrapped-art-wrap"><img class="wrapped-art" src="${esc(sl.art)}" alt="" loading="eager"></div>
            <h2 class="wrapped-title">${esc(sl.title)}</h2>
            ${sl.heroHtml}
            <div class="wrapped-body">${sl.bodyHtml}</div>
          </section>
        `).join('')}
      </div>
      <div class="wrapped-hint small muted" aria-hidden="true">Chạm trái/phải để chuyển · Giữ để tạm dừng</div>
    </div>
  `;

  document.body.appendChild(overlay);
  applyArtTheme(overlay);

  let index = 0;
  let elapsed = 0;
  let paused = false;
  let rafId = null;
  let lastTs = performance.now();
  let closed = false;

  const fills = [...overlay.querySelectorAll('.wrapped-bar-fill')];
  const slideEls = [...overlay.querySelectorAll('.wrapped-slide')];

  const syncBars = () => {
    fills.forEach((f, i) => {
      if (i < index) f.style.width = '100%';
      else if (i > index) f.style.width = '0%';
      else f.style.width = `${Math.min(100, (elapsed / SLIDE_MS) * 100)}%`;
    });
  };

  const goTo = (nextIdx) => {
    if (closed) return;
    if (nextIdx >= slides.length) { close(); return; }
    index = Math.max(0, nextIdx);
    elapsed = 0;
    slideEls.forEach((el, i) => {
      const active = i === index;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-hidden', active ? 'false' : 'true');
      if (active) animateCountUps(el);
    });
    syncBars();
  };

  const tick = (ts) => {
    if (closed) return;
    const dt = ts - lastTs;
    lastTs = ts;
    if (!paused && !prefersReduced() && index < slides.length - 1) {
      elapsed += dt;
      if (elapsed >= SLIDE_MS) {
        goTo(index + 1);
      } else {
        syncBars();
      }
    } else if (prefersReduced() || index === slides.length - 1) {
      if (index === slides.length - 1) fills[index].style.width = '100%';
    }
    rafId = requestAnimationFrame(tick);
  };

  const close = () => {
    if (closed) return;
    closed = true;
    if (rafId) cancelAnimationFrame(rafId);
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    overlay.remove();
  };

  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') goTo(index + 1);
    else if (e.key === 'ArrowLeft') goTo(index - 1);
  };
  document.addEventListener('keydown', onKey);

  overlay.querySelector('#btnWrappedClose').onclick = (e) => { e.stopPropagation(); close(); };

  const shareBtn = overlay.querySelector('#btnWrappedShare');
  if (shareBtn) {
    shareBtn.onclick = (e) => {
      e.stopPropagation();
      paused = true;
      openSharePreviewModal({ summary, fullName, now, onClose: () => { paused = false; } });
    };
  }

  let downX = 0, downY = 0, downAt = 0, holdTimer = null, wasHeld = false;
  const stage = overlay.querySelector('.wrapped-stage');
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a, input, label')) return;
    downX = e.clientX;
    downY = e.clientY;
    downAt = performance.now();
    wasHeld = false;
    holdTimer = setTimeout(() => { paused = true; wasHeld = true; }, 160);
  });
  stage.addEventListener('pointerup', (e) => {
    clearTimeout(holdTimer);
    if (e.target.closest('button, a, input, label')) return;
    paused = false;
    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    if (dy > 90 && Math.abs(dy) > Math.abs(dx)) { close(); return; }
    if (wasHeld && performance.now() - downAt >= 200) return;
    const rect = stage.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.35) goTo(index - 1);
    else goTo(Math.min(slides.length - 1, index + 1));
  });
  stage.addEventListener('pointercancel', () => { clearTimeout(holdTimer); paused = false; });

  animateCountUps(slideEls[0]);
  syncBars();
  rafId = requestAnimationFrame(tick);
  playSfx('whoosh', { volume: 0.45 });
}

/**
 * Modal xem trước & chia sẻ Thẻ Story PNG 1080×1920 (tuần hoặc buổi tập).
 */
export async function openSharePreviewModal({
  summary = null,
  sessionSummary = null,
  fullName = '',
  onClose = null,
} = {}) {
  document.getElementById('sharePreviewOverlay')?.remove();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const modal = document.createElement('div');
  modal.id = 'sharePreviewOverlay';
  modal.className = 'share-overlay';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Xem trước thẻ chia sẻ');

  modal.innerHTML = `
    <div class="share-card-box card">
      <div class="row row--between" style="margin-bottom:10px">
        <strong style="font-size:15px">Thẻ Story 9:16</strong>
        <button type="button" class="btn btn--ghost small" id="btnShareClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="share-preview-frame" id="sharePreviewFrame">
        <div class="skel skel--chart" style="height:260px"></div>
      </div>
      <label class="row share-privacy-toggle" style="gap:8px;margin-top:10px;cursor:pointer">
        <input type="checkbox" id="chkHideShareName">
        <span class="small">Ẩn tên khỏi thẻ</span>
      </label>
      <div class="row" style="gap:8px;margin-top:12px">
        <button type="button" class="btn btn--primary" id="btnDoShare" style="flex:1" disabled>Chia sẻ / Tải ảnh</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let currentRendered = null;
  let currentPayload = null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = document.getElementById('wrappedOverlay') ? 'hidden' : prevOverflow;
    modal.remove();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  modal.querySelector('#btnShareClose').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };

  const btnShare = modal.querySelector('#btnDoShare');
  const frame = modal.querySelector('#sharePreviewFrame');
  const chkHide = modal.querySelector('#chkHideShareName');

  const drawPreview = async () => {
    btnShare.disabled = true;
    try {
      currentPayload = buildSharePayload({
        summary,
        sessionSummary,
        fullName,
        hideName: chkHide.checked,
      });
      if (typeof window !== 'undefined') window.__lastSharePayload = currentPayload;
      const res = await renderShareCardCanvas(currentPayload);
      currentRendered = res;
      if (closed) return;
      frame.innerHTML = `<img id="sharePreviewImg" class="share-preview-img" src="${res.dataUrl}" alt="Thẻ chia sẻ DINOMET">`;
      btnShare.disabled = false;
    } catch (err) {
      console.error('renderShareCardCanvas', err);
      frame.innerHTML = '<p class="small err">Không tạo được ảnh chia sẻ, vui lòng thử lại.</p>';
    }
  };

  chkHide.onchange = drawPreview;
  btnShare.onclick = async () => {
    if (!currentRendered?.blob || !currentPayload) return;
    btnShare.disabled = true;
    try {
      await shareOrDownloadCard(currentRendered, currentPayload.title);
    } finally {
      if (!closed) btnShare.disabled = false;
    }
  };

  await drawPreview();
}
