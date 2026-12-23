// DINO-057 — Bảng lệnh Ctrl+K, bảng phím tắt "?" và chuỗi phím G + chữ trên máy tính
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  RECENT_KEY,
  G_SEQ_MS,
  foldVi,
  readRecent,
  pushRecent,
  buildCommandsForRole,
  scoreCmdMatch,
  filterAndRankCommands,
  gSequenceTarget,
  shortcutHelpGroups,
} from '../../coach/js/lib/cmdk.js';

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

test('foldVi: lọc không dấu và đ/Đ chính xác', () => {
  assert.equal(foldVi('Nguyễn Phương Thảo'), 'nguyen phuong thao');
  assert.equal(foldVi('  Ngô   Đức Anh  '), 'ngo duc anh');
  assert.ok(foldVi('Phương Thảo').includes(foldVi('thao')));
});

test('scoreCmdMatch & filterAndRankCommands: khớp đầu tên > khớp giữa, ưu tiên Mở hồ sơ', () => {
  const clients = [
    { id: 'c2', full_name: 'Trần Anh Thảo', status: 'active' },
    { id: 'c1', full_name: 'Thảo Vy', status: 'active' },
  ];
  const cmds = buildCommandsForRole('coach', { clients });
  const hit = filterAndRankCommands(cmds, 'thao');
  assert.equal(hit[0].title, 'Mở hồ sơ Thảo Vy');
  assert.equal(hit[0].href, '#/coach/client/c1');

  // Khớp đầu từ / đầu tên phải cao hơn khớp giữa
  const cStart = { title: 'Thảo', clientName: 'Thảo' };
  const cMid = { title: 'Minh Thảo', clientName: 'Minh Thảo' };
  assert.ok(scoreCmdMatch(cStart, 'thao') > scoreCmdMatch(cMid, 'thao'));

  // Tìm tên đầy đủ vẫn ưu tiên Mở hồ sơ lên đầu trước Giáo án / Dinh dưỡng / Nhắn tin
  const subHits = filterAndRankCommands(cmds, 'thao vy').filter((x) => x.href?.includes('/c1') || x.clientId === 'c1');
  assert.equal(subHits[0].title, 'Mở hồ sơ Thảo Vy');
});

test('buildCommandsForRole: tách đúng lệnh coach và khách', () => {
  const coachTitles = buildCommandsForRole('coach', { clients: [{ id: 'a1', full_name: 'An', status: 'active' }] }).map((x) => x.title);
  for (const need of ['Mở hồ sơ An', 'Giáo án An', 'Dinh dưỡng An', 'Tiến độ An', 'Nhắn tin An', 'Khách', 'Hộp việc', 'Thư viện bài', 'Thư viện món', 'Công cụ', 'Dino Training', 'Mời khách mới', 'Gửi thông báo cho khách', 'Tóm tắt AI cả tuần', 'Chuyển sáng / tối', 'Đổi Chrome / Cổ điển', 'Xem phím tắt']) {
    assert.ok(coachTitles.includes(need), `Thiếu lệnh coach: ${need}`);
  }
  assert.ok(!coachTitles.includes('Buổi hôm nay'));

  const clientTitles = buildCommandsForRole('client').map((x) => x.title);
  for (const need of ['Hôm nay', 'Buổi hôm nay', 'Lịch tập', 'Ăn', 'Tiến độ', 'Check-in tuần', 'AI Coach', 'Hồ sơ', 'Thư viện', 'Công thức', 'Công cụ', 'Thành tích', 'Thêm buổi tự do', 'Ghi cân nặng', 'Chuyển sáng / tối', 'Đổi Chrome / Cổ điển', 'Xem phím tắt']) {
    assert.ok(clientTitles.includes(need), `Thiếu lệnh khách: ${need}`);
  }
  assert.ok(!clientTitles.includes('Mời khách mới'));
});

test('readRecent & pushRecent: chỉ lưu id + kind, tối đa 5, không trùng', () => {
  const store = memStorage();
  for (let i = 1; i <= 7; i += 1) {
    pushRecent({ id: `a${i}`, kind: 'client', name: 'Bi mat', phone: '0909', email: 'a@b.c' }, store);
  }
  pushRecent({ id: 'a3', kind: 'client' }, store);

  const raw = JSON.parse(store.getItem(RECENT_KEY));
  assert.equal(raw.length, 5);
  assert.deepEqual(raw[0], { id: 'a3', kind: 'client' });
  assert.equal(new Set(raw.map((x) => `${x.kind}:${x.id}`)).size, 5);
  for (const item of raw) {
    assert.deepEqual(Object.keys(item).sort(), ['id', 'kind']);
  }

  const cmds = buildCommandsForRole('coach', { clients: [{ id: 'a3', full_name: 'Khách Ba', status: 'active' }] });
  const idle = filterAndRankCommands(cmds, '', { recent: readRecent(store) });
  assert.equal(idle[0].displayGroup, 'Gần đây');
  assert.equal(idle[0].title, 'Mở hồ sơ Khách Ba');
});

test('gSequenceTarget: xử lý chuỗi G + chữ trong 1 giây theo vai trò', () => {
  const t0 = 10_000;
  const step1 = gSequenceTarget({ key: 'g', role: 'coach', pendingAt: 0, now: t0 });
  assert.equal(step1.href, null);
  assert.equal(step1.nextPendingAt, t0);

  const step2 = gSequenceTarget({ key: 'i', role: 'coach', pendingAt: step1.nextPendingAt, now: t0 + 400 });
  assert.equal(step2.href, '#/coach/inbox');
  assert.equal(step2.nextPendingAt, 0);

  const stepK = gSequenceTarget({ key: 'K', role: 'coach', pendingAt: t0, now: t0 + 999 });
  assert.equal(stepK.href, '#/coach');

  const stepL = gSequenceTarget({ key: 'l', role: 'coach', pendingAt: t0, now: t0 + G_SEQ_MS });
  assert.equal(stepL.href, '#/coach/library');

  // Quá 1 giây -> không nhảy trang
  const expired = gSequenceTarget({ key: 'i', role: 'coach', pendingAt: t0, now: t0 + G_SEQ_MS + 1 });
  assert.equal(expired.href, null);

  // Khách: G H, G T, G A
  assert.equal(gSequenceTarget({ key: 'h', role: 'client', pendingAt: t0, now: t0 + 200 }).href, '#/client');
  assert.equal(gSequenceTarget({ key: 't', role: 'client', pendingAt: t0, now: t0 + 200 }).href, '#/client/session/today');
  assert.equal(gSequenceTarget({ key: 'a', role: 'client', pendingAt: t0, now: t0 + 200 }).href, '#/client/eat');
});

test('shortcutHelpGroups: tách nhóm theo vai trò', () => {
  const coachTitles = shortcutHelpGroups({ role: 'coach' }).map((g) => g.title);
  assert.ok(coachTitles.includes('Bàn làm việc coach'));
  assert.ok(coachTitles.includes('Hộp việc'));

  const clientTitles = shortcutHelpGroups({ role: 'client' }).map((g) => g.title);
  assert.ok(clientTitles.includes('Đi nhanh (Khách)'));
  assert.ok(!clientTitles.includes('Bàn làm việc coach'));
});

test('ràng buộc file: SHELL sw.js, không <dialog> hay :has( trong cmdk.js, changelog v83', () => {
  const sw = readFileSync(new URL('../../coach/sw.js', import.meta.url), 'utf8');
  assert.ok(sw.includes("'/coach/js/lib/cmdk.js'"));

  const cmdkSrc = readFileSync(new URL('../../coach/js/lib/cmdk.js', import.meta.url), 'utf8');
  assert.ok(!cmdkSrc.includes('<dialog'));
  assert.ok(!cmdkSrc.includes(':has('));

  const log = JSON.parse(readFileSync(new URL('../../coach/changelog.json', import.meta.url), 'utf8'));
  const v83 = log.find((x) => x.version === 'v83');
  assert.ok(v83 && v83.items.length <= 6);
  const last = v83.items[v83.items.length - 1];
  assert.ok(last.text.includes('Ctrl+K') && last.text.includes('?'));
  assert.ok(last.text.trim().split(/\s+/).length <= 15);
});
