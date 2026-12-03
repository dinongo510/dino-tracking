// DINO-028 — Mẫu tin nhắn nhanh cho Coach (8 mẫu mặc định, điền biến an toàn, CRUD Supabase)
import { sb } from '../supabaseClient.js';

const must = ({ data, error }) => { if (error) throw error; return data; };

export const DEFAULT_TEMPLATES = [
  {
    key: 'prs',
    title: 'Khen PR',
    body: 'Chúc mừng {ten} vừa phá kỷ lục mới {pr}! Tiếp tục giữ phong độ và kỹ thuật chắc chắn nhé.',
    sort: 1,
  },
  {
    key: 'checkin',
    title: 'Nhắc check-in',
    body: 'Chào {ten}, bạn nhớ gửi check-in tuần này để Coach xem lại cân nặng, giấc ngủ và chỉnh giáo án tuần tới cho sát nhé.',
    sort: 2,
  },
  {
    key: 'pain',
    title: 'Hỏi thăm chấn thương/đau',
    body: 'Chào {ten}, Coach thấy bạn báo đau gần đây. Mức độ đau hôm nay thế nào rồi? Nếu còn nhói khi vận động thì báo Coach chỉnh bài ngay nhé.',
    sort: 3,
  },
  {
    key: 'protein',
    title: 'Nhắc ăn đủ protein',
    body: 'Chào {ten}, tuần này mình cố gắng ưu tiên nạp đủ đạm mỗi bữa để phục hồi cơ và giữ sức tập tốt hơn nhé!',
    sort: 4,
  },
  {
    key: 'missed',
    title: 'Động viên khi bỏ buổi',
    body: 'Chào {ten}, mấy hôm nay bận rộn nên lỡ nhịp chút không sao nhé. Khi nào sắp xếp được lịch tập lại thì nhắn Coach, mình điều chỉnh nhẹ cho vào guồng.',
    sort: 5,
  },
  {
    key: 'week_done',
    title: 'Chúc mừng hoàn thành tuần',
    body: 'Tuyệt vời {ten}! Bạn đã hoàn thành trọn vẹn tuần tập rồi, nghỉ ngơi phục hồi tốt để chuẩn bị tuần mới nhé.',
    sort: 6,
  },
  {
    key: 'package',
    title: 'Nhắc gia hạn gói',
    body: 'Chào {ten}, gói tập của bạn hiện còn {conlai}. Bạn xem kế hoạch để Coach hỗ trợ gia hạn sớm, tránh gián đoạn lịch tập nhé.',
    sort: 7,
  },
  {
    key: 'welcome',
    title: 'Chào khách mới',
    body: 'Chào mừng {ten} đồng hành cùng DINOMET! Giáo án và thực đơn đã sẵn sàng — có thắc mắc gì khi tập {buoi} cứ nhắn Coach ngay nhé.',
    sort: 8,
  },
];

/**
 * Thay biến {ten}, {buoi}, {pr}, {conlai}; biến thiếu/trống sẽ được bỏ sạch gọn gàng.
 */
export function fillTemplate(body, vars = {}) {
  const ten = String(vars.ten || '').trim();
  const buoi = String(vars.buoi || '').trim();
  const pr = String(vars.pr || '').trim();
  const conlai = vars.conlai != null && vars.conlai !== '' ? String(vars.conlai).trim() : '';

  let text = String(body || '')
    .replace(/\{ten\}/g, ten)
    .replace(/\{buoi\}/g, buoi)
    .replace(/\{pr\}/g, pr)
    .replace(/\{conlai\}/g, conlai);

  text = text
    .replace(/\s+([,!?.:;])/g, '$1')
    .replace(/([,!])\s*([!?.])/g, '$2')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return text;
}

export function matchDefaultTemplateKey(title = '') {
  const t = String(title || '').toLowerCase();
  if (t.includes('đau') || t.includes('chấn thương')) return 'pain';
  if (t.includes('check-in')) return 'checkin';
  if (t.includes('protein') || t.includes('đạm')) return 'protein';
  if (t.includes('bỏ buổi')) return 'missed';
  if (t.includes('gia hạn') || t.includes('gói')) return 'package';
  if (t.includes('pr') || t.includes('kỷ lục')) return 'prs';
  if (t.includes('hoàn thành')) return 'week_done';
  if (t.includes('chào khách')) return 'welcome';
  return '';
}

export async function listTemplates(coachId) {
  const db = await sb();
  let rows = must(await db.from('message_templates').select('id, coach_id, title, body, sort, created_at').eq('coach_id', coachId).order('sort').order('created_at'));
  if (!rows.length) {
    const seed = DEFAULT_TEMPLATES.map(({ title, body, sort }) => ({ coach_id: coachId, title, body, sort }));
    const { data, error } = await db.from('message_templates').insert(seed).select('id, coach_id, title, body, sort, created_at');
    if (!error && data?.length) rows = data.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    else rows = seed.map((s, idx) => ({ id: `def_${idx}`, ...s }));
  }
  return rows;
}

export async function createTemplate(coachId, { title, body, sort = 99 }) {
  const db = await sb();
  return must(await db.from('message_templates').insert({ coach_id: coachId, title: title.trim(), body: body.trim(), sort }).select('id, coach_id, title, body, sort, created_at').single());
}

export async function updateTemplate(id, patch) {
  const db = await sb();
  return must(await db.from('message_templates').update(patch).eq('id', id).select('id, coach_id, title, body, sort, created_at').single());
}

export async function deleteTemplate(id) {
  const db = await sb();
  must(await db.from('message_templates').delete().eq('id', id));
}
