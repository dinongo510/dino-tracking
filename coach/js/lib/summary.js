// DINO-028 — Client store đọc & tạo AI Tóm tắt tuần cho Coach (bảng ai_summaries + Edge Function ai-coach-summary)
import { sb } from '../supabaseClient.js';

export async function getWeeklySummaryRecord(clientId, weekStart) {
  const db = await sb();
  const { data, error } = await db
    .from('ai_summaries')
    .select('id, client_id, week_start, content, model, created_at')
    .eq('client_id', clientId)
    .eq('week_start', weekStart)
    .maybeSingle();
  if (error) return null;
  return data || null;
}

export async function generateWeeklySummary({ clientId, weekStart, force = false }) {
  const db = await sb();
  const { data, error } = await db.functions.invoke('ai-coach-summary', {
    body: { client_id: clientId, week_start: weekStart, force: Boolean(force) },
  });
  if (error) {
    const err = new Error(error.message || 'summary_error');
    err.status = error.context?.status || error.status || 500;
    err.code = data?.error || error.code || null;
    throw err;
  }
  if (data?.error) {
    const err = new Error(data.error);
    err.code = data.error;
    err.status = data.error === 'quota_exceeded' ? 429 : 500;
    throw err;
  }
  return data;
}
