// DINO-051 — Cờ "Tập khi đang đau": khách báo đau ở bước Sẵn sàng (trước buổi) nhưng vẫn tập.
import { vnDateISO } from './weekly.js';

/** Vùng đau khách báo TRƯỚC buổi (readiness.pain), dạng mảng chuỗi. */
export function prePainAreas(fb) {
  const p = fb?.readiness?.pain;
  return Array.isArray(p) ? p.filter((x) => typeof x === 'string' && x.trim()) : [];
}

/**
 * Buổi có bị coi là "tập khi đang đau" không.
 * - Có đau trước buổi, và
 * - Đã bấm hoàn thành, HOẶC có hiệp tập ghi cùng ngày (logs của đúng khách).
 */
export function trainedInPain(fb, clientLogs = []) {
  const areas = prePainAreas(fb);
  if (!areas.length) return false;
  if (fb?.completed) return true;
  const day = fb?.created_at ? vnDateISO(fb.created_at) : null;
  if (!day) return false;
  return (clientLogs || []).some((l) => l && l.done !== false && l.logged_at && vnDateISO(l.logged_at) === day);
}

/** Câu mô tả ngắn cho coach. */
export function trainInPainReason(fb) {
  const areas = prePainAreas(fb);
  const after = Array.isArray(fb?.pain) && fb.pain.length
    ? ` · sau buổi: ${fb.pain.map((p) => `${p.area} ${p.level}/5`).join(', ')}`
    : '';
  return `Báo đau trước buổi (${areas.join(', ')}) nhưng vẫn tập${after}`;
}
