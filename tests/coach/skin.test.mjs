// DINO-077 — Hai giao diện Chrome / Cổ điển; Pixel đã gỡ hẳn
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKIN_KEY, getSkin, setSkin, normalizeSkin, skinPickerHtml } from '../../coach/js/lib/skin.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const mem = (v = null) => { const m = new Map(v ? [[SKIN_KEY, v]] : []); return { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, x) }; };

test('mặc định Chrome; máy đang dùng Neon hoặc Pixel về Cổ điển', () => {
  assert.equal(getSkin(mem()), 'chrome');
  assert.equal(getSkin(mem('neon')), 'neon');
  assert.equal(getSkin(mem('pixel')), 'neon');
  assert.equal(getSkin(mem('chrome')), 'chrome');
  assert.equal(normalizeSkin('la'), 'chrome');
  assert.equal(getSkin({ getItem() { throw new Error('private'); } }), 'chrome');
});

test('setSkin lưu, gắn data-skin và báo sự kiện', () => {
  const store = mem(); const attrs = {}; let ev = null;
  setSkin('neon', { store, doc: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } }, win: { dispatchEvent: (e) => { ev = e; } } });
  assert.equal(store.getItem(SKIN_KEY), 'neon');
  assert.equal(attrs['data-skin'], 'neon');
  assert.equal(ev.detail.skin, 'neon');
});

test('bảng chọn phong cách có đúng hai lựa chọn', () => {
  const h = skinPickerHtml('chrome');
  assert.deepEqual([...h.matchAll(/data-skin-opt="(\w+)" aria-pressed="(\w+)"/g)].map((m) => [m[1], m[2]]), [['chrome', 'true'], ['neon', 'false']]);
});

test('index.html tính skin sớm giống skin.js và nạp skin-chrome.css trước desktop.css', () => {
  const html = read('coach/index.html');
  assert.match(html, /sv==="neon"\|\|sv==="pixel"\?"neon":"chrome"/);
  assert.ok(html.indexOf('skin-chrome.css') > html.indexOf('css/coach.css'));
  assert.ok(html.indexOf('skin-chrome.css') < html.indexOf('desktop.css'));
});

test('Pixel đã gỡ hẳn khỏi app', () => {
  for (const p of ['coach/css/skin-pixel.css', 'coach/css/fonts-pixel.css', 'coach/js/lib/pixelArt.js', 'coach/js/lib/pixelAudio.js', 'coach/img/ach', 'coach/img/logo-pixel.svg']) assert.ok(!fs.existsSync(path.join(ROOT, p)), p);
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  for (const f of [...walk('coach/js'), 'coach/sw.js', 'coach/css/coach.css', 'coach/css/desktop.css'].filter((x) => !/lib\/(skin|bodymap|poseCheck|dinometric)\.js$/.test(x))) {
    assert.ok(!/pixelArt|pixelAudio|skin-pixel|px-only|=== 'pixel'|data-skin="pixel"/.test(read(f)), f);
  }
});

test('skin-chrome.css không ảnh hưởng bản Cổ điển: mọi luật nằm dưới [data-skin="chrome"], .cx- hoặc .skin-prev', () => {
  const css = read('coach/css/skin-chrome.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/(^|[{}])\s*([^{}@]+)\{/g)) {
    const sel = m[2].trim();
    if (/^(from|to|\d+%)/.test(sel) || !sel) continue;
    for (const one of sel.split(/,(?![^(]*\))/)) assert.ok(/\[data-skin="chrome"\]|\.cx-|\.gx-|\.is-mini|\.skin-prev/.test(one), one.trim());
  }
});

test('file font và ảnh Chrome có đủ, gọn, nằm trong SHELL', () => {
  const sw = read('coach/sw.js');
  for (const p of ['/coach/css/skin-chrome.css', '/coach/js/views/client/homeChrome.js', '/coach/js/views/client/logChrome.js', '/coach/img/chrome/dumbbell.webp', '/coach/img/chrome/kettlebell.webp', '/coach/img/chrome/plates.webp', '/coach/img/chrome/ribbon.webp', '/coach/fonts/archivo-latin.woff2', '/coach/fonts/archivo-vietnamese.woff2', '/coach/fonts/manrope-latin.woff2', '/coach/fonts/manrope-vietnamese.woff2']) {
    assert.ok(sw.includes(`'${p}'`), `SHELL thiếu ${p}`);
    assert.ok(fs.statSync(path.join(ROOT, p)).size < 200 * 1024, `${p} quá nặng`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'coach/fonts/Archivo-OFL.txt')) && fs.existsSync(path.join(ROOT, 'coach/fonts/Manrope-OFL.txt')));
});
