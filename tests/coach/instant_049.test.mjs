// DINO-049 — ảnh màn (mở tức thì) & modulepreload
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };

test('viewSnapshot: chỉ lưu màn cho phép, theo user, hết hạn 3 ngày, bỏ skeleton', async () => {
  const v = await import('../../coach/js/lib/viewSnapshot.js');
  const st = mem(); const now = 1_000_000_000_000;
  const html = '<div class="card">Trang chủ</div>'.repeat(5);
  assert.equal(v.saveSnapshot('u1', '/client/session/x', html, now, st), false);
  assert.equal(v.saveSnapshot('u1', '/client', html, now, st), true);
  assert.equal(v.readSnapshot('u1', '/client', now + 1000, st), html);
  assert.equal(v.readSnapshot('u2', '/client', now + 1000, st), null);
  assert.equal(v.readSnapshot('u1', '/client', now + v.SNAP_MAX_AGE_MS + 1, st), null);
  assert.equal(v.saveSnapshot('u1', '/client/plan', '<div class="skel-stack" aria-busy="true"></div>', now, st), false);
  v.clearSnapshots(st);
  assert.equal(v.readSnapshot('u1', '/client', now, st), null);
});

test('viewSnapshot: bỏ băng hướng dẫn khỏi ảnh', async () => {
  const v = await import('../../coach/js/lib/viewSnapshot.js');
  const hint = '<div class="card tour-hint-card no-print" data-hint-screen="x"><div class="tour-hint-card__row"><div class="tour-hint-card__copy"><strong>Xem</strong></div><div class="tour-hint-card__btns"><button>Không</button></div></div></div>';
  const out = v.cleanSnapshotHtml(hint + '<div class="card">Nội dung</div>'.repeat(3));
  assert.ok(!out.includes('tour-hint-card'));
  assert.ok(out.includes('Nội dung'));
});

test('đăng xuất xoá ảnh màn (prefix dcoach_snap_)', () => {
  assert.ok(fs.readFileSync('coach/js/auth.js', 'utf8').includes("'dcoach_snap_'"));
});

test('router hiện ảnh trước khi gọi view và lưu sau khi xong; render bỏ qua skeleton khi đang hiện ảnh', () => {
  const r = fs.readFileSync('coach/js/router.js', 'utf8');
  assert.ok(r.indexOf('showSnapshot(profile.id, path)') < r.indexOf('await r.view({ params, profile })'));
  assert.ok(r.includes('saveSnapshot(profile.id, path'));
  const ui = fs.readFileSync('coach/js/ui.js', 'utf8');
  assert.ok(ui.includes('snapshotActive()') && ui.includes('endSnapshot()'));
});

test('modulepreload trong index.html khớp đồ thị import', () => {
  const out = execFileSync(process.execPath, ['tools/gen_modulepreload.mjs', '--check'], { encoding: 'utf8' });
  assert.match(out, /modulepreload OK/);
});
