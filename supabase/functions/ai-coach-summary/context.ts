// DINO-028 — Ngữ cảnh ẩn danh & prompt tiếng Việt cho Edge Function ai-coach-summary (tự chứa)

export const SUMMARY_SYSTEM_INSTRUCTION = [
  'Bạn là trợ lý chuyên môn cho Coach trong ứng dụng DINOMET.',
  'Hãy tóm tắt tình hình tuần của học viên để COACH đọc nhanh: ngắn gọn, tối đa 120 từ, dùng tiếng Việt rõ ràng.',
  'Gọi học viên là "khách". TUYỆT ĐỐI không tự thêm tên riêng, không bịa số liệu, không chẩn đoán y khoa.',
  'Nếu dữ liệu nào chưa có, ghi đúng "chưa có dữ liệu".',
  'BẮT BUỘC trả về đúng 4 dòng theo thứ tự và nhãn sau:',
  'Tập luyện: <tóm tắt buổi tập, tổng tạ, km, PR hoặc chưa có dữ liệu>',
  'Dinh dưỡng: <tóm tắt % ăn đúng, xu hướng cân nặng TB 7 ngày hoặc chưa có dữ liệu>',
  'Hồi phục: <tóm tắt RPE, báo đau, readiness, giấc ngủ/stress hoặc chưa có dữ liệu>',
  'Gợi ý cho coach: <1-2 hành động cụ thể cho tuần tới dựa trên dữ liệu>',
].join('\n');

export interface ChatHistoryMsg {
  role: 'user' | 'assistant';
  content: string;
}

export function extractBearerToken(header: string | null | undefined): string {
  const m = /^Bearer\s+(.+)$/i.exec(String(header || '').trim());
  return m ? m[1].trim() : '';
}

export function vnDateISO(now: Date = new Date()): string {
  const vnMs = now.getTime() + 7 * 3600_000;
  return new Date(vnMs).toISOString().slice(0, 10);
}

export function shiftDaysISO(dayISO: string, delta: number): string {
  const d = new Date(`${dayISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function mondayOfISO(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const diff = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function defaultSummaryWeekStart(now: Date = new Date()): string {
  const today = vnDateISO(now);
  return shiftDaysISO(mondayOfISO(today), -7);
}

export function buildUserTurnText(contextText: string, userMessage: string): string {
  const ctx = String(contextText || '').trim();
  const q = String(userMessage || '').trim();
  if (!ctx) return q;
  return `[DỮ LIỆU TUẦN CỦA KHÁCH]\n${ctx}\n\n[YÊU CẦU]\n${q}`;
}

export function buildGeminiPayload({
  systemInstruction = SUMMARY_SYSTEM_INSTRUCTION,
  history = [],
  userMessage,
  contextText,
}: {
  systemInstruction?: string;
  history?: ChatHistoryMsg[];
  userMessage: string;
  contextText: string;
}): Record<string, unknown> {
  const contents = [
    ...history.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    })),
    {
      role: 'user',
      parts: [{ text: buildUserTurnText(contextText, userMessage) }],
    },
  ];
  return {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 320,
    },
  };
}

export interface WeeklySummaryContextInput {
  weekStart: string;
  weekEnd: string;
  completedSessions: number;
  plannedSessions: number;
  totalVolumeKg: number;
  totalKm: number;
  newPrs: string[];
  avgRpe?: number | null;
  painNotes?: string[];
  redReadinessCount?: number;
  eatPct?: number | null;
  weightRollingNow?: number | null;
  weightDelta7?: number | null;
  avgSteps?: number | null;
  checkin?: {
    sleep_score?: number | null;
    stress_score?: number | null;
    energy_score?: number | null;
    hardest?: string | null;
  } | null;
}

/**
 * Dựng ngữ cảnh ẩn danh tuyệt đối (KHÔNG tên, SĐT, email, ảnh, ghi chú nội bộ của coach).
 */
export function buildSummaryContext(d: WeeklySummaryContextInput): string {
  const lines: string[] = [
    `Tuần theo dõi: ${d.weekStart} đến ${d.weekEnd}`,
    `Tập luyện: ${d.completedSessions}/${d.plannedSessions} buổi theo lịch đã hoàn thành`,
    `Tổng tạ nâng: ${Math.round(d.totalVolumeKg)} kg; Quãng đường chạy: ${d.totalKm} km`,
    `PR mới trong tuần: ${d.newPrs.length ? d.newPrs.join(', ') : 'chưa có'}`,
    `Dinh dưỡng (tuân thủ bữa): ${d.eatPct != null ? `${d.eatPct}%` : 'chưa có dữ liệu'}`,
    `Cân TB 7 ngày: ${d.weightRollingNow != null ? `${d.weightRollingNow} kg` : 'chưa có dữ liệu'}${d.weightDelta7 != null ? ` (đổi 7 ngày: ${d.weightDelta7 > 0 ? '+' : ''}${d.weightDelta7} kg)` : ''}`,
    `Bước chân trung bình: ${d.avgSteps != null ? `${d.avgSteps} bước/ngày` : 'chưa có dữ liệu'}`,
    `RPE trung bình buổi: ${d.avgRpe != null ? d.avgRpe : 'chưa có dữ liệu'}; Số buổi readiness đỏ: ${d.redReadinessCount || 0}`,
    `Báo đau trong tuần: ${d.painNotes?.length ? d.painNotes.join('; ') : 'không có'}`,
  ];
  if (d.checkin) {
    lines.push(
      `Check-in tuần: ngủ ${d.checkin.sleep_score ?? '—'}/5, stress ${d.checkin.stress_score ?? '—'}/5, năng lượng ${d.checkin.energy_score ?? '—'}/5${d.checkin.hardest ? `, khó nhất: ${String(d.checkin.hardest).slice(0, 120)}` : ''}`,
    );
  } else {
    lines.push('Check-in tuần: chưa gửi');
  }
  return lines.join('\n');
}
