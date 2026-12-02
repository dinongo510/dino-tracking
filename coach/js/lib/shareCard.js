// DINO-027 — Vẽ thẻ chia sẻ story PNG 1080×1920 bằng <canvas> (không thư viện ngoài, bảo vệ riêng tư)
import { toast } from '../ui.js';

export const CARD_W = 1080;
export const CARD_H = 1920;

const fmtInt = (n) => (Math.round(Number(n) || 0)).toLocaleString('vi-VN');
const fmtDec = (n) => String(Math.round((Number(n) || 0) * 10) / 10).replace('.', ',');

/** Tách riêng tên gọi (từ cuối cùng), bỏ họ/tên đệm; ẩn hoàn toàn nếu hideName = true. */
export function displayFirstName(fullName, hideName = false) {
  if (hideName || !fullName) return '';
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

/**
 * Tạo payload sạch để vẽ thẻ PNG:
 * TUYỆT ĐỐI KHÔNG chứa cân nặng, số đo, ảnh cơ thể hay họ tên đầy đủ.
 */
export function buildSharePayload({
  summary = null,
  sessionSummary = null,
  fullName = '',
  hideName = false,
} = {}) {
  const firstName = displayFirstName(fullName, hideName);

  if (sessionSummary) {
    const s = sessionSummary;
    const stats = [];
    if (s.durationMin > 0) stats.push({ label: 'THỜI LƯỢNG', value: `${Math.round(s.durationMin)} phút` });
    if (s.volumeKg > 0) stats.push({ label: 'TỔNG TẠ', value: `${fmtInt(s.volumeKg)} kg`, sub: s.volumeSub || '' });
    if (s.km > 0) stats.push({ label: 'CỰ LY', value: `${fmtDec(s.km)} km`, sub: s.distSub || '' });
    if (s.topPr) stats.push({ label: 'PR NỔI BẬT', value: `${s.topPr.name}`, sub: `${fmtDec(s.topPr.e1rm)} kg e1RM` });
    if (!stats.length) stats.push({ label: 'BUỔI TẬP', value: 'Hoàn thành!' });
    return {
      mode: 'session',
      kicker: 'HOÀN THÀNH BUỔI TẬP',
      title: s.title || 'Buổi tập DINOMET',
      firstName,
      artPath: s.artPath || '/coach/img/art/eq/huy-chuong.webp',
      stats: stats.slice(0, 4),
      footer: 'Coached by Dino · DINOMET',
      filename: `dinomet-session-${s.date || 'today'}.png`,
    };
  }

  const w = summary || {};
  const stats = [
    { label: 'BUỔI TẬP', value: w.plannedCount ? `${w.completedCount}/${w.plannedCount}` : `${w.completedCount || 0}` },
  ];
  if (w.totalVolumeKg > 0) {
    stats.push({
      label: 'TỔNG TẠ',
      value: `${fmtInt(w.totalVolumeKg)} kg`,
      sub: w.volumeEq?.sentence ? w.volumeEq.sentence : '',
    });
  }
  if (w.totalKm > 0) {
    stats.push({
      label: 'CHẠY BỘ',
      value: `${fmtDec(w.totalKm)} km`,
      sub: w.distEq?.sentence ? w.distEq.sentence : '',
    });
  }
  if (w.newPrs?.length) {
    const p = w.newPrs[0];
    stats.push({ label: 'PR MỚI', value: p.name, sub: `${fmtDec(p.e1rm)} kg e1RM` });
  } else if (w.streak > 0) {
    stats.push({ label: 'CHUỖI TẬP', value: `${w.streak} ngày liên tiếp` });
  }

  const artPath = w.badgesEarned?.[0]?.image
    || w.volumeEq?.milestone?.image
    || w.distEq?.milestone?.image
    || '/coach/img/art/eq/huy-chuong.webp';

  return {
    mode: 'weekly',
    kicker: 'TỔNG KẾT TUẦN',
    title: `Tuần ${w.weekLabel || ''}`,
    firstName,
    artPath,
    stats: stats.slice(0, 4),
    footer: 'Coached by Dino · DINOMET',
    filename: `dinomet-wrapped-${w.weekStart || 'week'}.png`,
  };
}

function loadLocalImg(src) {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function renderShareCardCanvas(payload) {
  if (typeof document === 'undefined') return null;
  try { await document.fonts?.ready; } catch { /* */ }
  const [logoImg, artImg] = await Promise.all([
    loadLocalImg('/coach/icons/logo-mark.png'),
    loadLocalImg(payload.artPath),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');

  // Nền tối thương hiệu DINOMET + vệt sáng đỏ/cam
  const bgGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bgGrad.addColorStop(0, '#09090d');
  bgGrad.addColorStop(0.5, '#130b0f');
  bgGrad.addColorStop(1, '#08080b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glow1 = ctx.createRadialGradient(220, 260, 20, 220, 260, 520);
  glow1.addColorStop(0, 'rgba(244, 52, 74, 0.32)');
  glow1.addColorStop(1, 'rgba(244, 52, 74, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glow2 = ctx.createRadialGradient(900, 1540, 20, 900, 1540, 480);
  glow2.addColorStop(0, 'rgba(255, 140, 50, 0.22)');
  glow2.addColorStop(1, 'rgba(255, 140, 50, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Header: logo + DINOMET
  let hy = 110;
  if (logoImg) {
    ctx.drawImage(logoImg, 84, hy - 44, 68, 68);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 42px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText('DINOMET', logoImg ? 172 : 84, hy + 6);

  if (payload.firstName) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = '700 36px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(payload.firstName, CARD_W - 84, hy + 4);
    ctx.textAlign = 'left';
  }

  // Kicker + Title
  hy = 270;
  ctx.fillStyle = '#ff6d7a';
  ctx.font = '700 30px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(payload.kicker, 84, hy);

  hy += 72;
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 66px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(String(payload.title || '').slice(0, 28), 84, hy);

  // Art trung tâm
  if (artImg) {
    const size = 340;
    const ax = (CARD_W - size) / 2;
    const ay = 395;
    ctx.drawImage(artImg, ax, ay, size, size);
  }

  // Khối chỉ số lớn
  const stats = payload.stats || [];
  let sy = artImg ? 790 : 440;
  const cardW = CARD_W - 168;
  const cardH = 196;
  for (const st of stats) {
    roundRect(ctx, 84, sy, cardW, cardH, 32);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '700 26px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(st.label, 124, sy + 54);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 58px "Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(String(st.value || '').slice(0, 32), 124, sy + 124);

    if (st.sub) {
      ctx.fillStyle = '#ff9d7a';
      ctx.font = '600 28px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(String(st.sub).slice(0, 44), 124, sy + 168);
    }
    sy += cardH + 28;
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.font = '600 30px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(payload.footer, CARD_W / 2, CARD_H - 96);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const file = blob && typeof File !== 'undefined' ? new File([blob], payload.filename, { type: 'image/png' }) : null;
  return { canvas, blob, file, dataUrl: canvas.toDataURL('image/png') };
}

export async function shareOrDownloadCard(rendered, title = 'DINOMET Story') {
  if (!rendered?.blob) return { method: 'none' };
  const { blob, file } = rendered;
  if (file && navigator.canShare?.({ files: [file] }) && typeof navigator.share === 'function') {
    try {
      await navigator.share({ files: [file], title });
      return { method: 'share' };
    } catch (err) {
      if (err?.name === 'AbortError') return { method: 'cancelled' };
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file?.name || 'dinomet-story.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Đã tải ảnh thẻ chia sẻ về máy — bạn đăng lên Story nhé!');
  return { method: 'download' };
}
