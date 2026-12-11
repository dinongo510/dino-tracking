// DINO-054 — Giao diện máy tính: không được ảnh hưởng điện thoại
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DESKTOP_MQ, isDesktop, isTypingTarget, shortcutFor } from '../../coach/js/lib/desktop.js';

const css = readFileSync('coach/css/desktop.css', 'utf8');
const html = readFileSync('coach/index.html', 'utf8');

test('desktop.css chỉ nạp khi màn rộng + chuột (link media)', () => {
  assert.equal(DESKTOP_MQ, '(min-width: 1024px) and (hover: hover) and (pointer: fine)');
  assert.ok(html.includes(`<link rel="stylesheet" href="/coach/css/desktop.css" media="${DESKTOP_MQ}">`));
  // nạp sau coach.css và skin-pixel.css để thắng cùng độ ưu tiên
  assert.ok(html.indexOf('desktop.css') > html.indexOf('skin-pixel.css'));
});

test('desktop.css: mọi luật nằm trong một khối @media desktop duy nhất', () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  assert.ok(body.startsWith(`@media ${DESKTOP_MQ} {`), 'phải mở bằng @media desktop');
  let depth = 0, closedAt = -1;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '{') depth++;
    else if (body[i] === '}') { depth--; if (depth === 0) { closedAt = i; break; } }
  }
  assert.equal(closedAt, body.length - 1, 'không được có luật nào ngoài khối @media');
});

test('coach.css và skin-pixel.css không bị sửa bởi gói desktop', () => {
  for (const f of ['coach/css/coach.css', 'coach/css/skin-pixel.css']) {
    assert.ok(!readFileSync(f, 'utf8').includes('DINO-054'), f);
  }
});

test('isDesktop đọc matchMedia; lỗi thì coi như điện thoại', () => {
  assert.equal(isDesktop({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(isDesktop({ matchMedia: () => ({ matches: false }) }), false);
  assert.equal(isDesktop({ matchMedia: () => { throw new Error('x'); } }), false);
  assert.equal(isDesktop(null), false);
});

test('phím tắt: 1–6 đổi tab, / tìm; bỏ qua khi đang gõ, có hộp thoại, có Ctrl/Alt/Cmd', () => {
  const k = (key, o = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, ...o });
  assert.equal(shortcutFor(k('1')), 'tab:1');
  assert.equal(shortcutFor(k('6')), 'tab:6');
  assert.equal(shortcutFor(k('7')), null);
  assert.equal(shortcutFor(k('/')), 'search');
  assert.equal(shortcutFor(k('2'), { typing: true }), null);
  assert.equal(shortcutFor(k('2'), { dialogOpen: true }), null);
  assert.equal(shortcutFor(k('2', { ctrlKey: true })), null);
  assert.equal(shortcutFor(k('2', { metaKey: true })), null);
  assert.equal(shortcutFor(k('2', { altKey: true })), null);
  assert.equal(shortcutFor(k('a')), null);
});

test('isTypingTarget: ô chữ/số/textarea/select là đang gõ; nút/checkbox thì không', () => {
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'number' }), true);
  assert.equal(isTypingTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTypingTarget({ tagName: 'SELECT' }), true);
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTypingTarget(null), false);
});

test('SW precache desktop.css + desktop.js; app.js gọi initDesktop', () => {
  const sw = readFileSync('coach/sw.js', 'utf8');
  assert.ok(sw.includes("'/coach/css/desktop.css'"));
  assert.ok(sw.includes("'/coach/js/lib/desktop.js'"));
  assert.match(readFileSync('coach/js/app.js', 'utf8'), /initDesktop\(\)/);
});
