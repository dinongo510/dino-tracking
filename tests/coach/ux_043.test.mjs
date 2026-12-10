// DINO-043 — Đánh bóng trải nghiệm: giữ vị trí cuộn, xác nhận xoá, phản hồi tức thì
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextNav, createScrollStore } from '../../coach/js/lib/scrollMemory.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('nextNav: đi tới thì thêm vào stack, quay lại trang trước thì back=true', () => {
  let st = [];
  ({ stack: st } = nextNav(st, '#/client'));
  ({ stack: st } = nextNav(st, '#/client/library'));
  let r = nextNav(st, '#/client/exercise/1');
  assert.equal(r.back, false);
  st = r.stack;
  r = nextNav(st, '#/client/library');
  assert.equal(r.back, true);
  assert.deepEqual(r.stack, ['#/client', '#/client/library']);
  r = nextNav(r.stack, '#/client/library');
  assert.equal(r.back, false, 'tải lại cùng trang không tính là quay lại');
});

test('nextNav: giới hạn độ dài stack', () => {
  let st = [];
  for (let i = 0; i < 100; i += 1) st = nextNav(st, `#/p${i}`).stack;
  assert.ok(st.length <= 30);
  assert.equal(st[st.length - 1], '#/p99');
});

test('createScrollStore: lưu/đọc, giới hạn số mục, số âm thành 0', () => {
  const s = createScrollStore(3);
  s.save('#/a', 120); s.save('#/b', -5); s.save('#/c', 300.6); s.save('#/d', 10);
  assert.equal(s.get('#/a'), null, 'mục cũ nhất bị bỏ');
  assert.equal(s.get('#/b'), 0);
  assert.equal(s.get('#/c'), 301);
  assert.equal(s.size(), 3);
});

test('router dùng scrollMemory và SW precache file mới', () => {
  assert.match(read('coach/js/router.js'), /scrollMemory\.js/);
  assert.match(read('coach/sw.js'), /\/coach\/js\/lib\/scrollMemory\.js/);
});

test('confirmModal không tự đồng ý khi không mở được hộp thoại', () => {
  const ui = read('coach/js/ui.js');
  assert.doesNotMatch(ui, /showModal\(\); \} catch \{ clean\(true\); \}/);
  assert.match(ui, /export function confirmDelete\(/);
  assert.match(ui, /export function pulseOk\(/);
});

test('mọi nút xoá phía khách đều hỏi xác nhận', () => {
  const photos = read('coach/js/views/shared/photos.js');
  assert.match(photos, /confirmDelete\('ảnh này'/);
  assert.match(read('coach/js/views/shared/exercise.js'), /confirmDelete\('clip riêng'/);
  assert.match(read('coach/js/views/shared/chat.js'), /confirmDelete\('mẫu tin nhắn này'\)/);
  assert.match(read('coach/js/views/client/adhoc.js'), /confirmDelete\('buổi tập này'/);
  assert.match(read('coach/js/views/client/eat.js'), /confirmModal\(\{ title: 'Xóa món này\?'/);
});

test('tick hiệp phản hồi trước khi chờ lưu mạng', () => {
  const log = read('coach/js/views/client/log.js');
  const iPulse = log.indexOf('if (done) pulseOk(btn);');
  const iSfx = log.indexOf("playSfx(sfxName, { volume: 0.75 });");
  const iSave = log.indexOf('const online = await saveLog(row);');
  assert.ok(iPulse > 0 && iSfx > iPulse && iSave > iSfx, 'âm thanh + đếm nghỉ chạy trước khi await saveLog');
});

test('version.json, sw.js, appUpdate.js khớp nhau và changelog có mục v74', () => {
  const v = JSON.parse(read('coach/version.json'));
  assert.match(read('coach/sw.js'), new RegExp(`const VERSION = '${v.swVersion}'`));
  assert.match(read('coach/js/lib/appUpdate.js'), new RegExp(`RUNNING_VERSION = '${v.version}'`));
  const cl = JSON.parse(read('coach/changelog.json'));
  const entry74 = cl.find((e) => e.version === 'v74');
  assert.ok(entry74, 'changelog phải giữ mục v74');
  assert.ok(entry74.items.every((it) => it.text.split(/\s+/).length <= 16));
});
