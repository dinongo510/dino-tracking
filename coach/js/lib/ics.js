// DINO-029 — Sinh file .ics (RFC 5545) cho Google / Apple Calendar (TZID Asia/Ho_Chi_Minh, gập dòng 75 octet)

const encoder = new TextEncoder();

export function vnTodayISO(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  return vn.toISOString().slice(0, 10);
}

export function addDaysISO(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Gập dòng theo RFC 5545 <= 75 octet UTF-8, tránh cắt ngang ký tự tiếng Việt nhiều byte. */
export function foldLine75(line) {
  const raw = String(line || '');
  if (encoder.encode(raw).length <= 75) return raw;
  const out = [];
  let cur = '';
  let curBytes = 0;
  let limit = 75;

  for (const ch of raw) {
    const chBytes = encoder.encode(ch).length;
    if (curBytes + chBytes > limit && cur.length > 0) {
      out.push(cur);
      cur = ` ${ch}`;
      curBytes = 1 + chBytes;
      limit = 75;
    } else {
      cur += ch;
      curBytes += chBytes;
    }
  }
  if (cur.length) out.push(cur);
  return out.join('\r\n');
}

function formatLocalStamp(dateISO, minutesFromMidnight) {
  const dayShift = Math.floor(minutesFromMidnight / 1440);
  const mins = ((minutesFromMidnight % 1440) + 1440) % 1440;
  const dISO = dayShift ? addDaysISO(dateISO, dayShift) : dateISO;
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `${dISO.replace(/-/g, '')}T${hh}${mm}00`;
}

function parseTrainTimeMinutes(trainTime = '18:00') {
  const m = String(trainTime || '18:00').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 18 * 60;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return h * 60 + min;
}

/**
 * Tạo chuỗi VCALENDAR hợp lệ cho các buổi tập đã lên lịch (mặc định 4 tuần tới phía client, 8 tuần phía server).
 * TUYỆT ĐỐI KHÔNG chứa tạ, cân nặng, sức khỏe hay họ tên.
 */
export function buildIcsCalendar({
  sessions = [],
  trainTime = '18:00',
  durationMin = 60,
  alarmMin = 30,
  appUrl = 'https://dino-tracking-six.vercel.app/coach/',
  weeksAhead = 4,
  now = new Date(),
} = {}) {
  const startISO = vnTodayISO(now);
  const endISO = addDaysISO(startISO, Math.max(1, weeksAhead) * 7 - 1);
  const startMin = parseTrainTimeMinutes(trainTime);
  const dur = Math.min(240, Math.max(15, Math.round(Number(durationMin) || 60)));
  const alm = Math.min(240, Math.max(0, Math.round(Number(alarmMin) ?? 30)));
  const dtStamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const cleanOrigin = String(appUrl || '').replace(/#.*$/, '');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DINOMET//Training Schedule//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:DINOMET Lịch tập',
    'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Ho_Chi_Minh',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0700',
    'TZOFFSETTO:+0700',
    'TZNAME:+07',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  const upcoming = (sessions || [])
    .filter((s) => s && s.id && s.scheduled_on && s.scheduled_on >= startISO && s.scheduled_on <= endISO)
    .sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on));

  for (const s of upcoming) {
    const title = s.title || 'Buổi tập';
    const summary = `DINOMET · ${title}`;
    const exList = Array.isArray(s.exercises) ? s.exercises.filter(Boolean).slice(0, 12) : [];
    const sessionLink = cleanOrigin ? `${cleanOrigin}#/client/session/${s.id}` : `#/client/session/${s.id}`;
    const descParts = [];
    if (exList.length) descParts.push(`Bài tập: ${exList.join(', ')}`);
    descParts.push(`Mở buổi tập: ${sessionLink}`);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${s.id}@dinomet`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;TZID=Asia/Ho_Chi_Minh:${formatLocalStamp(s.scheduled_on, startMin)}`);
    lines.push(`DTEND;TZID=Asia/Ho_Chi_Minh:${formatLocalStamp(s.scheduled_on, startMin + dur)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    if (cleanOrigin) lines.push(`URL:${cleanOrigin}#/client/session/${s.id}`);
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeIcsText(`Sắp đến giờ tập: ${title}`)}`);
    lines.push(`TRIGGER:-PT${alm}M`);
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine75).join('\r\n')}\r\n`;
}

export function downloadIcsFile(icsContent, filename = 'dinomet-lich-tap.ics') {
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
