// DINO-029 — Lưu cấu hình lịch & token đồng bộ lịch tự cập nhật (calendar_feeds)
import { sb } from '../supabaseClient.js';
import { SUPABASE_URL } from '../config.js';

const must = ({ data, error }) => { if (error) throw error; return data; };

export function randomToken32Base64Url() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function feedUrlsForToken(token) {
  const base = SUPABASE_URL.replace(/\/$/, '');
  const httpsUrl = `${base}/functions/v1/calendar-feed?t=${encodeURIComponent(token)}`;
  const webcalUrl = httpsUrl.replace(/^https?:\/\//i, 'webcal://');
  return { httpsUrl, webcalUrl };
}

export async function getCalendarFeed(clientId) {
  const db = await sb();
  const { data, error } = await db
    .from('calendar_feeds')
    .select('client_id, train_time, duration_min, alarm_min, created_at, last_fetched_at')
    .eq('client_id', clientId)
    .maybeSingle();
  if (error) return null;
  return data || null;
}

export async function enableOrRotateCalendarFeed(clientId, { trainTime = '18:00', durationMin = 60, alarmMin = 30 } = {}) {
  const db = await sb();
  const token = randomToken32Base64Url();
  const tokenHash = await sha256Hex(token);
  const row = {
    client_id: clientId,
    token_hash: tokenHash,
    train_time: trainTime,
    duration_min: Math.min(240, Math.max(15, Math.round(Number(durationMin) || 60))),
    alarm_min: Math.min(240, Math.max(0, Math.round(Number(alarmMin) ?? 30))),
  };
  must(await db.from('calendar_feeds').upsert(row, { onConflict: 'client_id' }).select('client_id').single());
  return { token, ...feedUrlsForToken(token), feed: row };
}

export async function updateCalendarPrefs(clientId, { trainTime, durationMin, alarmMin }) {
  const db = await sb();
  const patch = {
    train_time: trainTime,
    duration_min: Math.min(240, Math.max(15, Math.round(Number(durationMin) || 60))),
    alarm_min: Math.min(240, Math.max(0, Math.round(Number(alarmMin) ?? 30))),
  };
  await db.from('calendar_feeds').update(patch).eq('client_id', clientId);
}

export async function disableCalendarFeed(clientId) {
  const db = await sb();
  must(await db.from('calendar_feeds').delete().eq('client_id', clientId));
}
