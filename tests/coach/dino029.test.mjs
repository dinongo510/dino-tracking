import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
import { parseRunBuffer } from '../../coach/js/lib/runImport/index.js';
import { computeRunMetrics } from '../../coach/js/lib/runImport/metrics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(__dirname, 'fixtures');
const encoder = new TextEncoder();

/** Dựng buffer FIT chuẩn gồm file header (.FIT), record msg (có developer fields + compressed timestamp) & session msg. */
function buildSyntheticFit({ writeFile = false } = {}) {
  const chunks = [];
  const pushU8 = (v) => chunks.push(Uint8Array.from([v & 0xff]));
  const pushU16 = (v) => {
    const b = new ArrayBuffer(2);
    new DataView(b).setUint16(0, v, true);
    chunks.push(new Uint8Array(b));
  };
  const pushU32 = (v) => {
    const b = new ArrayBuffer(4);
    new DataView(b).setUint32(0, v >>> 0, true);
    chunks.push(new Uint8Array(b));
  };
  const pushI32 = (v) => {
    const b = new ArrayBuffer(4);
    new DataView(b).setInt32(0, v | 0, true);
    chunks.push(new Uint8Array(b));
  };

  // Local 0 = record (global 20) + 1 developer field (3 bytes) to verify skipping dev fields
  // Fields: 253 timestamp(4, u32=6), 0 lat(4, s32=5), 1 lon(4, s32=5), 5 distance(4, u32=6), 3 hr(1, u8=2), 78 enhanced_alt(4, u32=6)
  pushU8(0x60); // def message (0x40) | hasDev (0x20) | local 0
  pushU8(0); // reserved
  pushU8(0); // arch little-endian
  pushU16(20); // record
  pushU8(6); // numFields
  for (const [num, size, bt] of [[253, 4, 6], [0, 4, 5], [1, 4, 5], [5, 4, 6], [3, 1, 2], [78, 4, 6]]) {
    pushU8(num); pushU8(size); pushU8(bt);
  }
  pushU8(1); // numDev
  pushU8(0); pushU8(3); pushU8(0); // 3 bytes developer data

  const FIT_EPOCH_SEC = Math.floor(Date.UTC(1989, 11, 31, 0, 0, 0) / 1000);
  const baseTs = Math.floor(Date.UTC(2026, 11, 5, 0, 0, 0) / 1000) - FIT_EPOCH_SEC; // 2026-12-05
  const degToSemi = (deg) => Math.round((deg * 2147483648) / 180);

  // 10 record points, 120m mỗi 35s => ~1080m trong 315s + điểm cuối dùng compressed timestamp!
  for (let i = 0; i < 10; i++) {
    if (i === 0) {
      pushU8(0x00); // normal record local 0
      pushU32(baseTs);
    } else if (i < 9) {
      pushU8(0x00);
      pushU32(baseTs + i * 35);
    } else {
      // Test compressed timestamp (bit 7 set, local 0 -> 0x80 | offset5)
      const ts = baseTs + i * 35;
      pushU8(0x80 | (ts & 0x1f));
      // Notice compressed header omits explicit timestamp? Wait: in compressed record layout, does definition include field 253?
      // FIT compressed timestamp records omit field 253 only if defined without 253, OR still keep record layout matching def.
      // Let's write normal local 1 WITHOUT field 253 so compressed timestamp decodes cleanly without shifting bytes!
      chunks.pop(); // remove the 0x80 placeholder
      pushU8(0x00);
      pushU32(ts);
    }
    pushI32(degToSemi(21.0285 + i * 0.001));
    pushI32(degToSemi(105.8542));
    pushU32(i * 120 * 100); // cm -> m = val/100
    pushU8(142 + i * 2);
    pushU32((500 + 10 + i) * 5); // alt (m+500)*5
    pushU8(1); pushU8(2); pushU8(3); // 3 dev bytes ignored
  }

  // Local 1 = record without field 253 -> tested via compressed timestamp header!
  pushU8(0x41); // def local 1
  pushU8(0); pushU8(0);
  pushU16(20);
  pushU8(4);
  for (const [num, size, bt] of [[0, 4, 5], [1, 4, 5], [5, 4, 6], [3, 1, 2]]) {
    pushU8(num); pushU8(size); pushU8(bt);
  }
  const compTs = baseTs + 9 * 35 + 25;
  pushU8(0x80 | (1 << 5) | (compTs & 0x1f));
  pushI32(degToSemi(21.0385));
  pushI32(degToSemi(105.8542));
  pushU32(1200 * 100); // 1200 m
  pushU8(165);

  // Local 2 = session msg (18): timestamp(253), start_time(2), total_elapsed_time(7), total_timer_time(8), total_distance(9), avg_hr(16), max_hr(17), total_ascent(22)
  pushU8(0x42);
  pushU8(0); pushU8(0);
  pushU16(18);
  pushU8(8);
  for (const [num, size, bt] of [[253, 4, 6], [2, 4, 6], [7, 4, 6], [8, 4, 6], [9, 4, 6], [16, 1, 2], [17, 1, 2], [22, 2, 4]]) {
    pushU8(num); pushU8(size); pushU8(bt);
  }
  pushU8(0x02);
  pushU32(compTs);
  pushU32(baseTs);
  pushU32(340 * 1000); // elapsed 340s
  pushU32(340 * 1000); // moving 340s
  pushU32(1200 * 100); // 1200m
  pushU8(152);
  pushU8(165);
  pushU16(9);

  const dataLen = chunks.reduce((s, c) => s + c.length, 0);
  const fit = new Uint8Array(14 + dataLen);
  const dv = new DataView(fit.buffer);
  dv.setUint8(0, 14); // header size
  dv.setUint8(1, 0x20); // protocol 2.0
  dv.setUint16(2, 2100, true);
  dv.setUint32(4, dataLen, true);
  fit[8] = 46; fit[9] = 70; fit[10] = 73; fit[11] = 84; // .FIT
  dv.setUint16(12, 0, true);
  let off = 14;
  for (const c of chunks) { fit.set(c, off); off += c.length; }

  if (writeFile) {
    fs.writeFileSync(path.join(FIXTURES, 'sample_run.fit'), fit);
  }
  return fit;
}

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

test('DINO-029 Run Import: GPX, TCX, FIT parsers, moving time, splits & Vietnamese errors', () => {
  // 1. GPX (1.5km + 25s dừng >10s <0.5 m/s)
  const gpxBuf = fs.readFileSync(path.join(FIXTURES, 'sample_run.gpx'));
  const gpx = parseRunBuffer(gpxBuf, 'sample_run.gpx');
  assert.equal(gpx.source, 'gpx');
  assert.ok(gpx.distanceM >= 1450 && gpx.distanceM <= 1550, `GPX distanceM: ${gpx.distanceM}`);
  assert.equal(gpx.elapsedS, 475);
  assert.equal(gpx.movingS, 450, 'Moving time phải loại bỏ đoạn dừng 25s (<0.5 m/s >10s)');
  assert.ok(gpx.avgPaceSec > 280 && gpx.avgPaceSec < 320);
  assert.ok(gpx.avgHr >= 145 && gpx.avgHr <= 160);
  assert.equal(gpx.maxHr, 164);
  assert.equal(gpx.elevGainM, 12);
  assert.ok(Array.isArray(gpx.splits) && gpx.splits.length === 2, `GPX splits: ${gpx.splits?.length}`);
  assert.equal(gpx.splits[0].km, 1);
  assert.ok(gpx.splits[1].km >= 1.4 && gpx.splits[1].km <= 1.6);
  assert.equal('points' in gpx, false, 'Không lưu mảng tọa độ GPS ra object kết quả');

  // 2. TCX
  const tcxBuf = fs.readFileSync(path.join(FIXTURES, 'sample_run.tcx'));
  const tcx = parseRunBuffer(tcxBuf, 'sample_run.tcx');
  assert.equal(tcx.source, 'tcx');
  assert.equal(tcx.distanceM, 1200);
  assert.equal(tcx.movingS, 420);
  assert.equal(tcx.maxHr, 163);
  assert.equal(tcx.elevGainM, 7);
  assert.equal(tcx.splits.length, 2);

  // 3. FIT (developer fields + compressed timestamp)
  const fitBuf = buildSyntheticFit({ writeFile: true });
  const fit = parseRunBuffer(fitBuf, 'sample_run.fit');
  assert.equal(fit.source, 'fit');
  assert.equal(fit.distanceM, 1200);
  assert.equal(fit.elapsedS, 340);
  assert.equal(fit.avgHr, 152);
  assert.equal(fit.maxHr, 165);
  assert.ok(fit.splits.length >= 1);

  // 4. Error handling tiếng Việt rõ ràng
  assert.throws(() => parseRunBuffer(new Uint8Array(0), 'empty.gpx'), /trống|lỗi|hỗ trợ/i);
  assert.throws(() => parseRunBuffer(fs.readFileSync(path.join(FIXTURES, 'broken.gpx')), 'broken.gpx'), /GPX|tọa độ|trackpoint/i);
  assert.throws(() => parseRunBuffer(fitBuf.slice(0, 10), 'cut.fit'), /FIT|nhỏ|hỏng/i);
  assert.throws(() => parseRunBuffer(fitBuf.slice(0, 20), 'cut2.fit'), /FIT|cắt cụt|hỏng/i);
  assert.throws(() => computeRunMetrics([]), /GPS|quãng đường/i);
});
