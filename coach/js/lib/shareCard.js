// DINO-027 + DINO-029 — Vẽ thẻ chia sẻ 3 kiểu (Chi tiết 1080×1920, Sticker 1080×1080 PNG trong suốt, Ảnh của bạn 1080×1920)
import { toast } from '../ui.js';

export const CARD_W = 1080;
export const CARD_H = 1920;
export const STICKER_SIZE = 1080;
export const PHOTO_MAX_EDGE = 2160;
export const SAFE_ZONE = {
  top: 250,
  bottom: 340,
  side: 64,
  minX: 64,
  maxX: 1080 - 64,
  minY: 250,
  maxY: 1920 - 340,
};

const fmtInt = (n) => (Math.round(Number(n) || 0)).toLocaleString('vi-VN');
const fmtDec = (n) => String(Math.round((Number(n) || 0) * 10) / 10).replace('.', ',');
const fmtKm = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).replace('.', ',');
const fmtClock = (s) => {
  const sec = Math.max(0, Math.round(Number(s) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}` : `${m}:${String(rem).padStart(2, '0')}`;
};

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
    if (s.km > 0) stats.push({ label: 'CỰ LY', value: `${fmtKm(s.km)} km`, sub: s.distSub || '' });
    if (s.topPr) stats.push({ label: 'PR NỔI BẬT', value: `${s.topPr.name}`, sub: `${fmtDec(s.topPr.e1rm)} kg e1RM` });
    if (!stats.length) stats.push({ label: 'BUỔI TẬP', value: 'Hoàn thành!' });

    const items = Array.isArray(s.items)
      ? s.items.filter((it) => it && it.name).map((it) => {
          const lineMetric = it.isRun
            ? `${fmtKm(it.distanceKm || 0)} km${it.durationSec ? ` · ${fmtClock(it.durationSec)}` : ''}`
            : (it.topKg > 0
                ? `${it.sets || 1} × ${it.topReps || 0} × ${fmtDec(it.topKg)} kg`
                : `${it.sets || 1} × ${it.topReps || it.durationSec || 0}${it.topReps ? ' rep' : 's'}`);
          return {
            name: String(it.name).slice(0, 38),
            metric: lineMetric,
            volumeKg: Math.round(Number(it.volumeKg) || 0),
          };
        })
      : [];

    const stickerMetrics = [];
    if (s.volumeKg > 0) stickerMetrics.push({ label: 'TỔNG TẠ', value: `${fmtInt(s.volumeKg)} kg` });
    if (s.km > 0) stickerMetrics.push({ label: 'CHẠY BỘ', value: `${fmtKm(s.km)} km` });
    if (s.durationMin > 0) stickerMetrics.push({ label: 'THỜI LƯỢNG', value: `${Math.round(s.durationMin)} phút` });
    if (s.topPr && stickerMetrics.length < 3) stickerMetrics.push({ label: 'PR', value: `${s.topPr.name} ${fmtDec(s.topPr.e1rm)} kg` });
    if (items.length && stickerMetrics.length < 3) stickerMetrics.push({ label: 'BÀI TẬP', value: `${items.length} bài` });
    while (stickerMetrics.length < 3 && stickerMetrics.length < stats.length) {
      const next = stats[stickerMetrics.length];
      if (next) stickerMetrics.push({ label: next.label, value: next.value });
      else break;
    }
    if (!stickerMetrics.length) stickerMetrics.push({ label: 'DINOMET', value: 'Hoàn thành buổi tập' });

    return {
      mode: 'session',
      kicker: 'HOÀN THÀNH BUỔI TẬP',
      title: s.title || 'Buổi tập DINOMET',
      dateLabel: s.dateLabel || s.date || '',
      durationText: s.durationMin > 0 ? `${Math.round(s.durationMin)} phút` : '',
      firstName,
      artPath: s.artPath || '/coach/img/art/eq/huy-chuong.webp',
      stats: stats.slice(0, 4),
      items,
      prText: s.topPr ? `PR: ${s.topPr.name} (${fmtDec(s.topPr.e1rm)} kg e1RM)` : '',
      stickerMetrics: stickerMetrics.slice(0, 3),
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
      value: `${fmtKm(w.totalKm)} km`,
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

  const stickerMetrics = [
    { label: 'BUỔI TẬP', value: w.plannedCount ? `${w.completedCount}/${w.plannedCount}` : `${w.completedCount || 0}` },
    w.totalVolumeKg > 0
      ? { label: 'TỔNG TẠ', value: `${fmtInt(w.totalVolumeKg)} kg` }
      : { label: 'CHẠY BỘ', value: `${fmtKm(w.totalKm || 0)} km` },
    w.totalKm > 0 && w.totalVolumeKg > 0
      ? { label: 'CHẠY BỘ', value: `${fmtKm(w.totalKm)} km` }
      : (w.newPrs?.length ? { label: 'PR MỚI', value: `${w.newPrs[0].name}` } : { label: 'CHUỖI', value: `${w.streak || 0} ngày` }),
  ];

  return {
    mode: 'weekly',
    kicker: 'TỔNG KẾT TUẦN',
    title: `Tuần ${w.weekLabel || ''}`,
    dateLabel: w.weekLabel || '',
    durationText: '',
    firstName,
    artPath,
    stats: stats.slice(0, 4),
    items: [],
    topMuscleText: w.topMuscle?.label ? `Nhóm cơ nổi bật: ${w.topMuscle.label} (${w.topMuscle.sets} hiệp)` : '',
    prText: w.newPrs?.length ? `PR: ${w.newPrs.slice(0, 2).map((p) => `${p.name} ${fmtDec(p.e1rm)} kg`).join(' · ')}` : '',
    badgesText: w.badgesEarned?.length ? `Huy hiệu: ${w.badgesEarned.map((b) => b.name).slice(0, 2).join(', ')}` : '',
    stickerMetrics,
    footer: 'Coached by Dino · DINOMET',
    filename: `dinomet-wrapped-${w.weekStart || 'week'}.png`,
  };
}

/**
 * Tính trước mọi hộp chữ/khối trên canvas để vừa dùng để vẽ, vừa dùng cho unit test kiểm tra vùng an toàn.
 * Tất cả phần tử chữ/logo trên thẻ 1080×1920 phải nằm gọn trong [SAFE_ZONE.minX..maxX, SAFE_ZONE.minY..maxY].
 */
export function computeShareBoxes(style = 'detailed', payload = {}, opts = {}) {
  const boxes = [];
  if (style === 'sticker') {
    const metrics = payload.stickerMetrics || [];
    boxes.push({ kind: 'logo', left: 100, top: 110, right: 480, bottom: 184 });
    let y = 260;
    for (const m of metrics.slice(0, 3)) {
      boxes.push({ kind: 'metric', left: 100, top: y, right: 980, bottom: y + 180, text: `${m.label}: ${m.value}` });
      y += 206;
    }
    boxes.push({ kind: 'footer', left: 100, top: 910, right: 980, bottom: 970, text: payload.footer || '' });
    return { width: STICKER_SIZE, height: STICKER_SIZE, boxes };
  }

  if (style === 'photo') {
    const lay = opts.photoLayout || 'bottom';
    const first = (payload.stickerMetrics || [])[0] || { label: 'DINOMET', value: payload.title || '' };
    const lineSummary = (payload.stickerMetrics || []).map((m) => `${m.value}`).join(' · ') || payload.title || '';
    if (lay === 'minimal') {
      boxes.push({ kind: 'bar', left: 72, top: 1360, right: 1008, bottom: 1550, text: `${lineSummary} · ${payload.footer || ''}` });
      return { width: CARD_W, height: CARD_H, boxes };
    }
    if (lay === 'center') {
      boxes.push({ kind: 'logo', left: 110, top: 650, right: 970, bottom: 720, text: 'DINOMET' });
      boxes.push({ kind: 'title', left: 110, top: 740, right: 970, bottom: 860, text: payload.title || '' });
      boxes.push({ kind: 'metrics', left: 110, top: 880, right: 970, bottom: 1210, text: lineSummary });
      boxes.push({ kind: 'footer', left: 110, top: 1230, right: 970, bottom: 1280, text: payload.footer || '' });
      return { width: CARD_W, height: CARD_H, boxes };
    }
    // 'bottom' (mặc định): vùng chữ gói gọn [1060..1560] hoàn toàn trên đáy an toàn 340px (<= 1580)
    boxes.push({ kind: 'logo', left: 76, top: 1070, right: 1004, bottom: 1136, text: 'DINOMET' });
    boxes.push({ kind: 'title', left: 76, top: 1152, right: 1004, bottom: 1252, text: payload.title || first.value });
    boxes.push({ kind: 'metrics', left: 76, top: 1272, right: 1004, bottom: 1476, text: lineSummary });
    boxes.push({ kind: 'footer', left: 76, top: 1500, right: 1004, bottom: 1552, text: payload.footer || '' });
    return { width: CARD_W, height: CARD_H, boxes };
  }

  // 'detailed' 1080×1920 — giữ trong SAFE_ZONE [minX=64..maxX=1016, minY=250..maxY=1580]
  boxes.push({ kind: 'header', left: 76, top: 262, right: 1004, bottom: 334, text: `DINOMET ${payload.firstName || ''}` });
  boxes.push({ kind: 'title', left: 76, top: 356, right: 1004, bottom: 472, text: `${payload.kicker || ''} ${payload.title || ''}` });

  const hasItems = payload.mode === 'session' && (payload.items || []).length > 0;
  let y = 500;
  if (hasItems) {
    const shown = payload.items.slice(0, 8);
    const rowH = shown.length > 5 ? 86 : 102;
    for (const it of shown) {
      boxes.push({ kind: 'ex', left: 76, top: y, right: 1004, bottom: y + rowH - 8, text: `${it.name} ${it.metric}` });
      y += rowH;
    }
    if (payload.items.length > 8) {
      boxes.push({ kind: 'more', left: 76, top: y, right: 1004, bottom: y + 36, text: `+${payload.items.length - 8} bài` });
      y += 42;
    }
    boxes.push({ kind: 'summary', left: 76, top: 1310, right: 1004, bottom: 1480, text: (payload.stats || []).map((s) => `${s.label}:${s.value}`).join(' ') });
  } else {
    const stats = (payload.stats || []).slice(0, 4);
    for (const st of stats) {
      boxes.push({ kind: 'stat', left: 76, top: y, right: 1004, bottom: y + 178, text: `${st.label}: ${st.value}` });
      y += 196;
    }
    if (payload.topMuscleText) {
      boxes.push({ kind: 'muscle', left: 76, top: Math.min(y + 12, 1390), right: 1004, bottom: Math.min(y + 62, 1440), text: payload.topMuscleText });
    }
  }
  boxes.push({ kind: 'footer', left: 76, top: 1510, right: 1004, bottom: 1564, text: payload.footer || '' });
  return { width: CARD_W, height: CARD_H, boxes };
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

/** Nạp ảnh người dùng đúng hướng EXIF & giảm kích thước cạnh dài <= 2160px để an toàn trên iOS Safari. */
export async function preparePhotoForStory(file) {
  if (!file) throw new Error('Chưa chọn ảnh.');
  let src = null;
  let objUrl = null;
  try {
    if (typeof createImageBitmap === 'function') {
      src = await createImageBitmap(file, { imageOrientation: 'from-image' });
    }
  } catch { /* fallback to Image below */ }

  if (!src) {
    objUrl = URL.createObjectURL(file);
    src = await loadLocalImg(objUrl);
  }
  if (!src) {
    if (objUrl) URL.revokeObjectURL(objUrl);
    throw new Error('Không đọc được file ảnh này.');
  }

  const w0 = src.width || src.naturalWidth || 0;
  const h0 = src.height || src.naturalHeight || 0;
  if (!w0 || !h0) {
    if (objUrl) URL.revokeObjectURL(objUrl);
    throw new Error('Ảnh không hợp lệ.');
  }

  const maxSide = Math.max(w0, h0);
  if (maxSide <= PHOTO_MAX_EDGE || typeof document === 'undefined') {
    return { img: src, width: w0, height: h0, revoke: () => { try { src.close?.(); } catch { /* */ } if (objUrl) URL.revokeObjectURL(objUrl); } };
  }

  const scale = PHOTO_MAX_EDGE / maxSide;
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * scale);
  c.height = Math.round(h0 * scale);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  try { src.close?.(); } catch { /* */ }
  if (objUrl) URL.revokeObjectURL(objUrl);
  return { img: c, width: c.width, height: c.height, revoke: () => {} };
}

function drawOutlinedText(ctx, text, x, y, { fill = '#ffffff', stroke = 'rgba(0,0,0,0.72)', lineWidth = 10, align = 'left' } = {}) {
  ctx.save();
  ctx.textAlign = align;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function renderDetailedCard(ctx, payload, logoImg, artImg) {
  const bgGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bgGrad.addColorStop(0, '#09090d');
  bgGrad.addColorStop(0.5, '#150b10');
  bgGrad.addColorStop(1, '#08080b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glow1 = ctx.createRadialGradient(220, 340, 20, 220, 340, 520);
  glow1.addColorStop(0, 'rgba(244, 52, 74, 0.30)');
  glow1.addColorStop(1, 'rgba(244, 52, 74, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glow2 = ctx.createRadialGradient(880, 1420, 20, 880, 1420, 480);
  glow2.addColorStop(0, 'rgba(255, 140, 50, 0.20)');
  glow2.addColorStop(1, 'rgba(255, 140, 50, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Header bên trong vùng an toàn (top >= 250, side >= 64)
  if (logoImg) ctx.drawImage(logoImg, 76, 266, 56, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText('DINOMET', logoImg ? 148 : 76, 308);

  if (payload.firstName) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.font = '700 32px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(payload.firstName, CARD_W - 76, 308);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#ff6d7a';
  ctx.font = '700 26px "Be Vietnam Pro", system-ui, sans-serif';
  const subMeta = [payload.kicker, payload.dateLabel, payload.durationText].filter(Boolean).join(' · ');
  ctx.fillText(subMeta.slice(0, 52), 76, 386);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 54px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(String(payload.title || '').slice(0, 28), 76, 452);

  if (payload.mode === 'session' && (payload.items || []).length > 0) {
    const shown = payload.items.slice(0, 8);
    const rowH = shown.length > 5 ? 86 : 100;
    let y = 496;
    for (const it of shown) {
      roundRect(ctx, 76, y, CARD_W - 152, rowH - 10, 22);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 28px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(it.name.slice(0, 28), 104, y + 36);

      ctx.fillStyle = '#ff9d7a';
      ctx.font = '700 26px "Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
      const volStr = it.volumeKg > 0 ? ` · ${fmtInt(it.volumeKg)} kg` : '';
      ctx.fillText(`${it.metric}${volStr}`.slice(0, 44), 104, y + (rowH > 90 ? 72 : 68));
      y += rowH;
    }
    if (payload.items.length > 8) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.font = '700 24px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(`+${payload.items.length - 8} bài`, 76, y + 26);
    }

    // Tổng kết đáy card
    roundRect(ctx, 76, 1296, CARD_W - 152, 182, 28);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 110, 120, 0.35)';
    ctx.stroke();

    const cols = (payload.stats || []).slice(0, 3);
    const colW = (CARD_W - 200) / Math.max(1, cols.length);
    cols.forEach((st, idx) => {
      const cx = 104 + idx * colW;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.font = '700 22px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(st.label, cx, 1344);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 44px "Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(String(st.value || '').slice(0, 16), cx, 1404);
      if (st.sub && idx === 0) {
        ctx.fillStyle = '#ff9d7a';
        ctx.font = '600 22px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.fillText(String(st.sub).slice(0, 46), 104, 1452);
      }
    });
  } else {
    if (artImg) ctx.drawImage(artImg, CARD_W - 224, 326, 148, 148);
    let y = 500;
    const stats = (payload.stats || []).slice(0, 4);
    for (const st of stats) {
      roundRect(ctx, 76, y, CARD_W - 152, 174, 28);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.font = '700 24px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(st.label, 112, y + 48);

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 54px "Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(String(st.value || '').slice(0, 28), 112, y + 110);

      if (st.sub) {
        ctx.fillStyle = '#ff9d7a';
        ctx.font = '600 24px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.fillText(String(st.sub).slice(0, 44), 112, y + 150);
      }
      y += 192;
    }
    const extraLine = payload.topMuscleText || payload.badgesText || payload.prText || '';
    if (extraLine) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.font = '600 26px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(extraLine.slice(0, 48), 76, Math.min(y + 28, 1440));
    }
  }

  // Footer (luôn nằm trên 1580 -> 1554 <= 1580)
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.font = '600 26px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(payload.footer, CARD_W / 2, 1550);
  ctx.textAlign = 'left';
}

function renderStickerCard(ctx, payload, logoImg, opts = {}) {
  ctx.clearRect(0, 0, STICKER_SIZE, STICKER_SIZE);
  const useDarkBg = Boolean(opts.stickerDarkCard);
  if (useDarkBg) {
    roundRect(ctx, 48, 48, STICKER_SIZE - 96, STICKER_SIZE - 96, 64);
    const g = ctx.createLinearGradient(48, 48, STICKER_SIZE - 48, STICKER_SIZE - 48);
    g.addColorStop(0, 'rgba(14, 14, 20, 0.94)');
    g.addColorStop(1, 'rgba(28, 12, 18, 0.94)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 92, 108, 0.55)';
    ctx.stroke();
  }

  if (logoImg) ctx.drawImage(logoImg, 100, 110, 68, 68);
  ctx.font = '800 44px "Be Vietnam Pro", system-ui, sans-serif';
  drawOutlinedText(ctx, 'DINOMET', logoImg ? 184 : 100, 160, { fill: '#ffffff', lineWidth: 10 });

  if (payload.firstName) {
    ctx.font = '700 34px "Be Vietnam Pro", system-ui, sans-serif';
    drawOutlinedText(ctx, payload.firstName, STICKER_SIZE - 100, 158, { fill: '#ff9d7a', lineWidth: 9, align: 'right' });
  }

  let y = 290;
  for (const m of (payload.stickerMetrics || []).slice(0, 3)) {
    ctx.font = '700 30px "Be Vietnam Pro", system-ui, sans-serif';
    drawOutlinedText(ctx, m.label, 100, y, { fill: '#ff8a95', lineWidth: 9 });
    ctx.font = '800 84px "Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
    drawOutlinedText(ctx, String(m.value || '').slice(0, 22), 100, y + 84, { fill: '#ffffff', lineWidth: 13 });
    y += 200;
  }

  ctx.font = '700 30px "Be Vietnam Pro", system-ui, sans-serif';
  drawOutlinedText(ctx, payload.footer || 'Coached by Dino · DINOMET', 100, 956, { fill: 'rgba(255,255,255,0.92)', lineWidth: 9 });
}

function renderPhotoCard(ctx, payload, logoImg, opts = {}) {
  ctx.fillStyle = '#0a0a0e';
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const photo = opts.photo;
  if (photo?.img) {
    const iw = photo.width || photo.img.width;
    const ih = photo.height || photo.img.height;
    const baseScale = Math.max(CARD_W / iw, CARD_H / ih);
    const zoom = Math.min(3, Math.max(1, Number(opts.zoom) || 1));
    const dw = iw * baseScale * zoom;
    const dh = ih * baseScale * zoom;
    const maxPanX = Math.max(0, (dw - CARD_W) / 2) + CARD_W * 0.25;
    const maxPanY = Math.max(0, (dh - CARD_H) / 2) + CARD_H * 0.25;
    const panX = Math.max(-maxPanX, Math.min(maxPanX, Number(opts.offsetX) || 0));
    const panY = Math.max(-maxPanY, Math.min(maxPanY, Number(opts.offsetY) || 0));
    const dx = (CARD_W - dw) / 2 + panX;
    const dy = (CARD_H - dh) / 2 + panY;
    ctx.drawImage(photo.img, dx, dy, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    g.addColorStop(0, '#14141b');
    g.addColorStop(1, '#261018');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }

  const layout = opts.photoLayout || 'bottom';
  const metrics = (payload.stickerMetrics || []).slice(0, 3);
  const inlineSummary = metrics.map((m) => m.value).join(' · ') || payload.title || '';

  if (layout === 'minimal') {
    roundRect(ctx, 72, 1368, CARD_W - 144, 172, 32);
    ctx.fillStyle = 'rgba(10, 10, 14, 0.72)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();

    if (logoImg) ctx.drawImage(logoImg, 104, 1408, 48, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText('DINOMET', logoImg ? 168 : 104, 1444);

    if (payload.firstName) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ff9d7a';
      ctx.font = '700 28px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(payload.firstName, CARD_W - 104, 1444);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 38px "Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(inlineSummary.slice(0, 44), 104, 1506);
  } else if (layout === 'center') {
    roundRect(ctx, 84, 620, CARD_W - 168, 690, 40);
    ctx.fillStyle = 'rgba(10, 10, 14, 0.72)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 110, 120, 0.35)';
    ctx.stroke();

    if (logoImg) ctx.drawImage(logoImg, 128, 666, 52, 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 34px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText('DINOMET', logoImg ? 196 : 128, 704);
    if (payload.firstName) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ff9d7a';
      ctx.font = '700 30px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(payload.firstName, CARD_W - 128, 704);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 50px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(String(payload.title || '').slice(0, 26), 128, 796);

    let y = 890;
    for (const m of metrics) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
      ctx.font = '700 24px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(m.label, 128, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 54px "Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(String(m.value || '').slice(0, 24), 128, y + 54);
      y += 116;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = '600 26px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(payload.footer, CARD_W / 2, 1272);
    ctx.textAlign = 'left';
  } else {
    // 'bottom': phủ gradient tối nửa dưới, chữ nằm hoàn toàn trong [1060..1560]
    const grad = ctx.createLinearGradient(0, 880, 0, CARD_H);
    grad.addColorStop(0, 'rgba(8, 8, 12, 0)');
    grad.addColorStop(0.35, 'rgba(8, 8, 12, 0.68)');
    grad.addColorStop(1, 'rgba(8, 8, 12, 0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 880, CARD_W, CARD_H - 880);

    if (logoImg) ctx.drawImage(logoImg, 76, 1072, 52, 52);
    ctx.font = '800 34px "Be Vietnam Pro", system-ui, sans-serif';
    drawOutlinedText(ctx, 'DINOMET', logoImg ? 142 : 76, 1110, { fill: '#ffffff', lineWidth: 8 });
    if (payload.firstName) {
      ctx.font = '700 32px "Be Vietnam Pro", system-ui, sans-serif';
      drawOutlinedText(ctx, payload.firstName, CARD_W - 76, 1110, { fill: '#ff9d7a', lineWidth: 8, align: 'right' });
    }
    ctx.font = '800 54px "Be Vietnam Pro", system-ui, sans-serif';
    drawOutlinedText(ctx, String(payload.title || '').slice(0, 26), 76, 1216, { fill: '#ffffff', lineWidth: 10 });

    const colW = (CARD_W - 152) / Math.max(1, metrics.length);
    metrics.forEach((m, idx) => {
      const cx = 76 + idx * colW;
      ctx.font = '700 24px "Be Vietnam Pro", system-ui, sans-serif';
      drawOutlinedText(ctx, m.label, cx, 1324, { fill: '#ff8a95', lineWidth: 7 });
      ctx.font = '800 56px "Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
      drawOutlinedText(ctx, String(m.value || '').slice(0, 14), cx, 1392, { fill: '#ffffff', lineWidth: 11 });
    });

    ctx.font = '600 26px "Be Vietnam Pro", system-ui, sans-serif';
    drawOutlinedText(ctx, payload.footer, CARD_W / 2, 1546, { fill: 'rgba(255,255,255,0.88)', lineWidth: 7, align: 'center' });
  }
}

export async function renderShareCardCanvas(payload, opts = {}) {
  if (typeof document === 'undefined') return null;
  const style = opts.style || 'detailed';
  try { await document.fonts?.ready; } catch { /* */ }
  const [logoImg, artImg] = await Promise.all([
    loadLocalImg('/coach/icons/logo-mark.png'),
    style === 'detailed' ? loadLocalImg(payload.artPath) : Promise.resolve(null),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = style === 'sticker' ? STICKER_SIZE : CARD_W;
  canvas.height = style === 'sticker' ? STICKER_SIZE : CARD_H;
  const ctx = canvas.getContext('2d');

  if (style === 'sticker') renderStickerCard(ctx, payload, logoImg, opts);
  else if (style === 'photo') renderPhotoCard(ctx, payload, logoImg, opts);
  else renderDetailedCard(ctx, payload, logoImg, artImg);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const baseName = String(payload.filename || 'dinomet-share.png').replace(/\.png$/i, '');
  const fname = style === 'detailed' ? `${baseName}.png` : `${baseName}-${style}.png`;
  const file = blob && typeof File !== 'undefined' ? new File([blob], fname, { type: 'image/png' }) : null;
  return { canvas, blob, file, filename: fname, style, dataUrl: canvas.toDataURL('image/png') };
}

export function canCopySticker() {
  return typeof navigator !== 'undefined'
    && typeof navigator.clipboard?.write === 'function'
    && typeof ClipboardItem !== 'undefined';
}

export async function copyStickerPng(rendered) {
  if (!rendered?.blob || !canCopySticker()) return false;
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': rendered.blob })]);
  return true;
}

export async function shareOrDownloadCard(rendered, title = 'DINOMET Story', { forceDownload = false } = {}) {
  if (!rendered?.blob) return { method: 'none' };
  const { blob, file, filename } = rendered;
  if (!forceDownload && file && navigator.canShare?.({ files: [file] }) && typeof navigator.share === 'function') {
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
  a.download = file?.name || filename || 'dinomet-story.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Đã tải ảnh thẻ chia sẻ về máy — bạn đăng lên Story nhé!');
  return { method: 'download' };
}
