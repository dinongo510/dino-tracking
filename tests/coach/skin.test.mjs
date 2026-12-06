// DINO-037 — Unit tests cho bộ máy skin & quy tắc Pixel Arcade
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SKIN_KEY,
  SKINS,
  PIXEL_LABELS,
  pixelLabel,
  PIXEL_ACH_IMAGES,
  getSkin,
  setSkin,
  skinAsset,
  skinPickerHtml,
} from '../../coach/js/lib/skin.js';
import { BADGES, ACH_LEVEL_IMAGES, badgeImage } from '../../coach/js/lib/achievements.js';
import { resolvePixelPreset, PIXEL_PRESET_NAMES } from '../../coach/js/lib/pixelAudio.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

function makeMemStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function makeFakeDoc() {
  const attrs = new Map();
  const appended = [];
  const byId = new Map();
  return {
    attrs,
    appended,
    documentElement: {
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
    },
    head: {
      appendChild: (el) => {
        appended.push(el);
        if (el.id) byId.set(el.id, el);
      },
    },
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => ({ tagName: tag.toUpperCase(), disabled: false }),
  };
}

test('getSkin mặc định trả neon và chuẩn hóa giá trị lạ về neon', () => {
  assert.equal(SKIN_KEY, 'dcoach_skin');
  assert.deepEqual(SKINS, ['neon', 'pixel']);
  assert.equal(getSkin(makeMemStorage()), 'neon');
  assert.equal(getSkin(makeMemStorage({ dcoach_skin: 'unknown' })), 'neon');
  assert.equal(getSkin(makeMemStorage({ dcoach_skin: 'pixel' })), 'pixel');
});

test('setSkin lưu dcoach_skin, đặt data-skin trên <html> và bắn sự kiện dcoach:skinchange', () => {
  const store = makeMemStorage();
  const doc = makeFakeDoc();
  const events = [];
  const win = { dispatchEvent: (ev) => events.push(ev) };

  const res1 = setSkin('pixel', { store, doc, win });
  assert.equal(res1, 'pixel');
  assert.equal(getSkin(store), 'pixel');
  assert.equal(doc.attrs.get('data-skin'), 'pixel');
  assert.equal(doc.getElementById('pixelFontsCss')?.href, '/coach/css/fonts-pixel.css');
  assert.equal(doc.getElementById('pixelFontsCss')?.disabled, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'dcoach:skinchange');
  assert.equal(events[0].detail.skin, 'pixel');

  const res2 = setSkin('neon', { store, doc, win });
  assert.equal(res2, 'neon');
  assert.equal(getSkin(store), 'neon');
  assert.equal(doc.attrs.get('data-skin'), 'neon');
  assert.equal(doc.getElementById('pixelFontsCss')?.disabled, true);
  assert.equal(events.length, 2);
  assert.equal(events[1].detail.skin, 'neon');
});

test('skinAsset trả đường dẫn pixel khi có file và fallback neon khi thiếu', () => {
  const avail = new Set(['workouts-1.webp', 'running_km-1.webp']);
  assert.equal(
    skinAsset('/coach/img/art/ach/workouts-1.webp', 'neon', avail),
    '/coach/img/art/ach/workouts-1.webp',
  );
  assert.equal(
    skinAsset('/coach/img/art/ach/workouts-1.webp', 'pixel', avail),
    '/coach/img/ach/pixel/workouts-1.webp',
  );
  // Thiếu file pixel -> fallback neon
  assert.equal(
    skinAsset('/coach/img/art/ach/prs-1.webp', 'pixel', avail),
    '/coach/img/art/ach/prs-1.webp',
  );
  // Truyền tên file trần
  assert.equal(
    skinAsset('running_km-1.webp', 'pixel', avail),
    '/coach/img/ach/pixel/running_km-1.webp',
  );
  assert.equal(
    skinAsset('prs-1.webp', 'pixel', avail),
    '/coach/img/art/ach/prs-1.webp',
  );
  // Tài nguyên khác giữ nguyên neon
  assert.equal(
    skinAsset('/coach/img/art/tier/1-ca-phe.webp', 'pixel', avail),
    '/coach/img/art/tier/1-ca-phe.webp',
  );
});

test('PIXEL_LABELS chỉ chứa ký tự ASCII (dùng cho font Press Start 2P)', () => {
  const asciiOnly = /^[\x20-\x7E]+$/;
  const keys = Object.keys(PIXEL_LABELS);
  assert.ok(keys.length >= 6);
  for (const k of keys) {
    assert.ok(asciiOnly.test(PIXEL_LABELS[k]), `PIXEL_LABELS.${k} phải là ASCII thuần: ${PIXEL_LABELS[k]}`);
    assert.equal(pixelLabel(k), PIXEL_LABELS[k]);
  }
});

test('skinPickerHtml tạo 2 lựa chọn Neon và Pixel Arcade với aria-pressed đúng', () => {
  const htmlNeon = skinPickerHtml('neon');
  assert.match(htmlNeon, /id="skinPick"/);
  assert.match(htmlNeon, /data-skin-opt="neon" aria-pressed="true"/);
  assert.match(htmlNeon, /data-skin-opt="pixel" aria-pressed="false"/);
  const htmlPixel = skinPickerHtml('pixel');
  assert.match(htmlPixel, /data-skin-opt="pixel" aria-pressed="true"/);
});

test('coach/css/skin-pixel.css: mọi selector đều nằm dưới [data-skin="pixel"]', () => {
  const cssPath = path.join(ROOT, 'coach/css/skin-pixel.css');
  const raw = fs.readFileSync(cssPath, 'utf-8');
  // Bỏ comment /* ... */
  const noComments = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  // Bóc các khối @keyframes / @media để kiểm tra selector thật
  const extractSelectors = (src) => {
    const selectors = [];
    let i = 0;
    const len = src.length;
    while (i < len) {
      while (i < len && /\s/.test(src[i])) i++;
      if (i >= len) break;
      const open = src.indexOf('{', i);
      if (open < 0) break;
      const header = src.slice(i, open).trim();
      // Tìm dấu } khớp cấp
      let depth = 1;
      let j = open + 1;
      while (j < len && depth > 0) {
        if (src[j] === '{') depth++;
        else if (src[j] === '}') depth--;
        j++;
      }
      const body = src.slice(open + 1, j - 1);
      if (header.startsWith('@keyframes') || header.startsWith('@-webkit-keyframes')) {
        // Keyframe frames (0%, 100%, from, to) không phải DOM selector
      } else if (header.startsWith('@media') || header.startsWith('@supports')) {
        selectors.push(...extractSelectors(body));
      } else if (header.startsWith('@')) {
        // @font-face / @import không cho phép ở đây
        selectors.push(header);
      } else {
        for (const part of header.split(',')) {
          const s = part.trim();
          if (s) selectors.push(s);
        }
      }
      i = j;
    }
    return selectors;
  };

  const selectors = extractSelectors(noComments);
  assert.ok(selectors.length > 0, 'skin-pixel.css phải có ít nhất 1 selector');
  const bad = selectors.filter((s) => !s.startsWith('[data-skin="pixel"]'));
  assert.deepEqual(bad, [], `Có selector thiếu tiền tố [data-skin="pixel"]: ${bad.join(', ')}`);
});

test('Quét tĩnh các file view/lib: mọi phần tử .px-num / .px-label chỉ chứa ASCII (khi không có biểu thức động tiếng Việt)', () => {
  const jsRoot = path.join(ROOT, 'coach/js');
  const walk = (dir, out = []) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p, out);
      else if (ent.name.endsWith('.js')) out.push(p);
    }
    return out;
  };
  const files = walk(jsRoot);
  const nonAscii = /[^\x00-\x7F]/;
  const tagRe = /<([a-z0-9]+)([^>]*class="[^"]*\bpx-(?:num|label)\b[^"]*"[^>]*)>([\s\S]*?)<\/\1>/gi;
  const violations = [];
  for (const f of files) {
    const txt = fs.readFileSync(f, 'utf-8');
    let m;
    while ((m = tagRe.exec(txt)) !== null) {
      // Bỏ phần ${...} trước khi kiểm chữ tĩnh, nhưng kiểm chữ tĩnh quanh nó
      const innerStatic = m[3].replace(/\$\{[^}]*\}/g, '').replace(/<[^>]+>/g, '').trim();
      if (nonAscii.test(innerStatic)) {
        violations.push(`${path.relative(ROOT, f)}: "${innerStatic}"`);
      }
    }
  }
  assert.deepEqual(violations, [], `Phần tử .px-num/.px-label chứa ký tự ngoài ASCII:\n${violations.join('\n')}`);
});

test('pixelAudio: ánh xạ đủ các sự kiện coin, xong bài, fanfare, item get, level up, blip, hết giờ nghỉ', () => {
  assert.ok(PIXEL_PRESET_NAMES.length >= 8);
  assert.equal(resolvePixelPreset('ui-set-done'), 'coin');
  assert.equal(resolvePixelPreset('ui-ex-done'), 'ex_done');
  assert.equal(resolvePixelPreset('ui-session-done'), 'fanfare');
  assert.equal(resolvePixelPreset('eq-bus'), 'fanfare');
  assert.equal(resolvePixelPreset('badge-workouts'), 'item_get');
  assert.equal(resolvePixelPreset('tier-3'), 'level_up');
  assert.equal(resolvePixelPreset('timer-beep'), 'blip');
  assert.equal(resolvePixelPreset('timer-rest-end'), 'rest_end');
});

test('coach/fonts: đủ file woff2 và OFL.txt cho VT323 & Press Start 2P', () => {
  const req = [
    'coach/fonts/vt323-vietnamese.woff2',
    'coach/fonts/vt323-latin.woff2',
    'coach/fonts/press-start-2p-latin.woff2',
    'coach/fonts/VT323-OFL.txt',
    'coach/fonts/PressStart2P-OFL.txt',
  ];
  for (const rel of req) {
    const p = path.join(ROOT, rel);
    assert.ok(fs.existsSync(p), `Thiếu file font ${rel}`);
    assert.ok(fs.statSync(p).size > 100, `File font rỗng ${rel}`);
  }
});

test('Part C: đủ 48 hình thành tựu pixel <= 60KB và badgeImage chuyển đúng theo skin', () => {
  assert.equal(PIXEL_ACH_IMAGES.length, 48);
  assert.equal(ACH_LEVEL_IMAGES.length, 48);
  for (const fname of PIXEL_ACH_IMAGES) {
    const p = path.join(ROOT, 'coach/img/ach/pixel', fname);
    assert.ok(fs.existsSync(p), `Thiếu hình pixel ${fname}`);
    const sz = fs.statSync(p).size;
    assert.ok(sz > 0 && sz <= 60 * 1024, `Hình pixel ${fname} vượt 60KB (${sz})`);
  }
  for (const b of BADGES) {
    const neon = badgeImage(b, ACH_LEVEL_IMAGES, 'neon');
    const px = badgeImage(b, ACH_LEVEL_IMAGES, 'pixel');
    assert.match(neon, /^\/coach\/img\/art\/ach\/.+\.webp$/);
    assert.match(px, /^\/coach\/img\/ach\/pixel\/.+\.webp$/);
  }
});
