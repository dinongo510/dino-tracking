import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CARD_W,
  CARD_H,
  STICKER_SIZE,
  SAFE_ZONE,
  buildSharePayload,
  computeShareBoxes,
  displayFirstName,
} from '../../coach/js/lib/shareCard.js';
import {
  buildIcsCalendar,
  escapeIcsText,
  foldLine75,
  vnTodayISO,
} from '../../coach/js/lib/ics.js';
import { handleCalendarFeedRequest, sha256Hex } from '../../supabase/functions/calendar-feed/handler.ts';
import { fmtDurHMS, fmtPaceSec, renderRunImportCardHtml, fmtKm, cadenceSpm, paceSecPerKm, normalizeSplits } from '../../coach/js/lib/runSyncCard.js';
import { mapWatchError, formatRelativeSyncTime } from '../../coach/js/lib/watchLink.js';

const encoder = new TextEncoder();

test('DINO-029 Share Card: 3 styles, safe zone [250..1580, 64..1016], zero PII & hidden name', () => {
  assert.equal(CARD_W, 1080);
  assert.equal(CARD_H, 1920);
  assert.equal(STICKER_SIZE, 1080);
  assert.equal(displayFirstName('Nguyễn Minh Khoa', false), 'Khoa');
  assert.equal(displayFirstName('Nguyễn Minh Khoa', true), '');

  const payloadSession = buildSharePayload({
    fullName: 'Nguyễn Minh Khoa',
    hideName: false,
    sessionSummary: {
      title: 'Upper Body Push',
      date: '2026-12-03',
      durationMin: 55,
      volumeKg: 4250,
      km: 3.2,
      topPr: { name: 'Bench Press', e1rm: 92.5 },
      items: Array.from({ length: 10 }, (_, i) => ({
        name: `Exercise ${i + 1}`,
        sets: 3,
        topReps: 8,
        topKg: 60 + i * 2.5,
      })),
    },
  });
  const jsonStr = JSON.stringify(payloadSession);
  assert.ok(!jsonStr.includes('Nguyễn Minh Khoa'), 'Không được lộ họ tên đầy đủ trong payload chia sẻ');
  assert.equal(payloadSession.firstName, 'Khoa');
  assert.equal(payloadSession.items.length, 10);

  const detailed = computeShareBoxes('detailed', payloadSession);
  assert.equal(detailed.width, 1080);
  assert.equal(detailed.height, 1920);
  for (const b of detailed.boxes) {
    assert.ok(b.left >= SAFE_ZONE.minX, `Box ${b.kind} tràn trái: ${b.left}`);
    assert.ok(b.right <= SAFE_ZONE.maxX, `Box ${b.kind} tràn phải: ${b.right}`);
    assert.ok(b.top >= SAFE_ZONE.minY, `Box ${b.kind} tràn vùng an toàn trên (250): ${b.top}`);
    assert.ok(b.bottom <= SAFE_ZONE.maxY, `Box ${b.kind} tràn vùng an toàn dưới (1580): ${b.bottom}`);
  }
  assert.ok(detailed.boxes.some((b) => b.kind === 'more' && b.text === '+2 bài'));

  for (const photoLayout of ['bottom', 'center', 'minimal']) {
    const pBoxes = computeShareBoxes('photo', payloadSession, { photoLayout });
    assert.equal(pBoxes.width, 1080);
    assert.equal(pBoxes.height, 1920);
    for (const b of pBoxes.boxes) {
      assert.ok(b.left >= SAFE_ZONE.minX && b.right <= SAFE_ZONE.maxX);
      assert.ok(b.top >= SAFE_ZONE.minY && b.bottom <= SAFE_ZONE.maxY);
    }
  }

  const sticker = computeShareBoxes('sticker', payloadSession);
  assert.equal(sticker.width, 1080);
  assert.equal(sticker.height, 1080);
  assert.ok(sticker.boxes.every((b) => b.left >= 0 && b.right <= 1080 && b.top >= 0 && b.bottom <= 1080));
});

test('DINO-029 Calendar .ics: RFC 5545 folding <= 75 octets UTF-8, escaping & VTIMEZONE VN', () => {
  const longVi = 'DESCRIPTION:Bài tập gồm Barbell Back Squat\\, Romanian Deadlift\\, Bulgarian Split Squat và bài chạy hồi phục quanh Hồ Hoàn Kiếm buổi chiều mát';
  const folded = foldLine75(longVi);
  for (const line of folded.split('\r\n')) {
    assert.ok(encoder.encode(line).length <= 75, `Dòng vượt 75 octet: ${encoder.encode(line).length}`);
    assert.ok(!line.includes('\ufffd'), 'Không được cắt ngang ký tự UTF-8 tiếng Việt');
  }
  assert.equal(escapeIcsText('A, B; C\nD'), 'A\\, B\\; C\\nD');

  const now = new Date('2026-12-03T04:00:00Z');
  const today = vnTodayISO(now);
  assert.equal(today, '2026-12-03');

  const ics = buildIcsCalendar({
    now,
    weeksAhead: 4,
    trainTime: '18:30',
    durationMin: 60,
    alarmMin: 30,
    sessions: [
      { id: 'sess-past', scheduled_on: '2026-11-30', title: 'Buổi cũ', exercises: ['Back Squat'] },
      { id: 'sess-1', scheduled_on: '2026-12-04', title: 'Lower Body', exercises: ['Barbell Back Squat', 'Leg Curl'] },
      { id: 'sess-far', scheduled_on: '2027-02-01', title: 'Quá xa', exercises: ['Bench Press'] },
    ],
  });

  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('TZID:Asia/Ho_Chi_Minh'));
  assert.ok(ics.includes('UID:sess-1@dinomet'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Ho_Chi_Minh:20261204T183000'));
  assert.ok(ics.includes('DTEND;TZID=Asia/Ho_Chi_Minh:20261204T193000'));
  assert.ok(ics.includes('TRIGGER:-PT30M'));
  assert.ok(!ics.includes('sess-past'));
  assert.ok(!ics.includes('sess-far'));
  for (const rawLine of ics.split('\r\n')) {
    assert.ok(encoder.encode(rawLine).length <= 75, `Dòng .ics vượt 75 octet: ${rawLine}`);
  }
});

test('DINO-029 Edge Function calendar-feed handler: auth 404, 200 text/calendar, zero PII', async () => {
  const token = 'dino_feed_valid_token_abc123_xyz987';
  const expectedHash = await sha256Hex(token);
  let touched = false;

  const deps = {
    async findFeedByHash(hash) {
      if (hash !== expectedHash) return null;
      return { client_id: 'a1', train_time: '17:30:00', duration_min: 75, alarm_min: 15 };
    },
    async listUpcomingSessions(clientId, startISO, endISO) {
      assert.equal(clientId, 'a1');
      assert.ok(startISO === '2026-12-03');
      assert.ok(endISO > '2027-01-20');
      return [
        { id: 's-feed-1', scheduled_on: '2026-12-05', title: 'Hybrid Run', exercises: ['Easy Run 5K'] },
      ];
    },
    async touchLastFetched(clientId) {
      assert.equal(clientId, 'a1');
      touched = true;
    },
  };

  const bad = await handleCalendarFeedRequest({ token: 'short', now: new Date('2026-12-03T02:00:00Z') }, deps);
  assert.equal(bad.status, 404);
  assert.equal(bad.body, '');

  const missing = await handleCalendarFeedRequest({ token: 'unknown_token_not_in_db_123456', now: new Date('2026-12-03T02:00:00Z') }, deps);
  assert.equal(missing.status, 404);
  assert.equal(missing.body, '');

  const ok = await handleCalendarFeedRequest({ token, now: new Date('2026-12-03T02:00:00Z') }, deps);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['Content-Type'], 'text/calendar; charset=utf-8');
  assert.equal(ok.headers['Cache-Control'], 'public, max-age=3600');
  assert.ok(touched, 'Phải cập nhật last_fetched_at');
  assert.ok(ok.body.includes('UID:s-feed-1@dinomet'));
  assert.ok(ok.body.includes('Easy Run 5K'));
  assert.ok(!ok.body.includes('Khách A'), 'Không chứa họ tên khách hàng trong feed');
});

test('DINO-029b/029c Run Sync Card: nguồn Intervals.icu, km 2 số lẻ, pace/HR/độ cao, không splits', () => {
  assert.equal(fmtDurHMS(1500), '25:00');
  assert.equal(fmtDurHMS(3725), '1:02:05');
  assert.equal(fmtPaceSec(300), '5:00');
  assert.equal(fmtPaceSec(0), '—');

  const html = renderRunImportCardHtml({
    id: 'r1',
    client_id: 'a1',
    session_id: 's1',
    source: 'intervals',
    external_id: 'i12345',
    name: 'Morning Easy 5K',
    started_at: '2026-12-03T00:00:00Z',
    distance_m: 5000,
    moving_s: 1500,
    elapsed_s: 1545,
    avg_hr: 148,
    max_hr: 162,
    elev_gain_m: 24,
  });

  assert.ok(html.includes('Đồng bộ từ đồng hồ (Intervals.icu)'));
  assert.ok(html.includes('Morning Easy 5K'));
  assert.ok(html.includes('5,00 km'));
  assert.ok(html.includes('25:00') && html.includes('25:45'));
  assert.ok(html.includes('5:00/km'));
  assert.ok(html.includes('148 / 162 bpm'));
  assert.ok(html.includes('24 m'));
  assert.ok(!html.includes('run-splits-table-wrap'), 'Không có splits thì ẩn phần split');
  assert.equal(renderRunImportCardHtml(null), '');
});

test('DINO-029b watchLink: map lỗi Intervals.icu & định dạng thời gian đồng bộ', () => {
  assert.equal(mapWatchError('bad_athlete_id'), 'Athlete ID không đúng (dạng i123456).');
  assert.equal(mapWatchError('bad_api_key'), 'API Key không hợp lệ.');
  assert.equal(mapWatchError('intervals_rejected'), 'Intervals.icu từ chối — kiểm tra lại Athlete ID và API Key.');
  assert.equal(mapWatchError('intervals_unreachable'), 'Không kết nối được Intervals.icu, thử lại sau.');
  const now = Date.UTC(2026, 11, 3, 12, 0, 0);
  assert.equal(formatRelativeSyncTime(null, now), 'Chưa đồng bộ');
  assert.equal(formatRelativeSyncTime(new Date(now - 30_000).toISOString(), now), 'Vừa xong');
  assert.equal(formatRelativeSyncTime(new Date(now - 12 * 60_000).toISOString(), now), '12 phút trước');
  assert.equal(formatRelativeSyncTime(new Date(now - 3 * 3600_000).toISOString(), now), '3 giờ trước');
});

test('DINO-029c số liệu chạy chính xác + split từng km', () => {
  assert.equal(fmtKm(8020.53), '8,02');
  assert.equal(fmtKm(5000), '5,00');
  assert.equal(fmtKm(19), '0,02');
  assert.equal(cadenceSpm(75.77845), 152);
  assert.equal(fmtPaceSec(paceSecPerKm(8020.53, 3164)), '6:34');
  const sp = normalizeSplits([{ km: 1, dist_m: 1000, sec: 393, hr: 129 }, { km: 2, dist_m: 1000, sec: 371, hr: 150 }, { km: 3, dist_m: 20, sec: 8, hr: 160 }]);
  assert.equal(sp.length, 3);
  assert.ok(sp[1].fastest && !sp[0].fastest && !sp[2].fastest, 'km nhanh nhất chỉ xét km trọn');
  const html = renderRunImportCardHtml({ source: 'intervals', name: 'Afternoon Run', device_name: 'Amazfit T-Rex 3 Pro', started_at: '2026-12-03T10:04:02Z', distance_m: 8020.53, moving_s: 3164, elapsed_s: 3165, avg_hr: 150, max_hr: 177, elev_gain_m: 75.43, calories: 639, avg_cadence: 75.77845, splits: [{ km: 1, dist_m: 1000, sec: 393, hr: 129 }, { km: 2, dist_m: 1000, sec: 371, hr: 150 }] });
  for (const t of ['8,02 km', '6:34/km', '52:44', '52:45', '150 / 177 bpm', '+75 m', '639 kcal', '152 spm', 'Amazfit T-Rex 3 Pro', 'run-splits-table-wrap', '6:33', '6:11', 'is-fastest']) assert.ok(html.includes(t), t);
  assert.ok(!renderRunImportCardHtml({ distance_m: 1000, moving_s: 300, splits: [{ km: 1, dist_m: 1000, sec: 300 }] }, { compact: true }).includes('run-splits-table-wrap'), 'compact ẩn split');
});
