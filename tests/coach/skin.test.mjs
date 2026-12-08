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
  PIXEL_BASE_PALETTE,
  PIXEL_ZONES,
  zoneForPath,
  momentForPath,
  getSkin,
  setSkin,
  skinAsset,
  skinPickerHtml,
} from '../../coach/js/lib/skin.js';
import { BADGES, ACH_LEVEL_IMAGES, badgeImage } from '../../coach/js/lib/achievements.js';
import {
  resolvePixelPreset,
  PIXEL_PRESET_NAMES,
  buildPixelBadgeNotes,
  CHIPTUNE_TRACKS,
} from '../../coach/js/lib/pixelAudio.js';
import { SFX_FILES } from '../../coach/js/lib/sfx.js';
import { contrastRatio } from '../../coach/js/lib/theme.js';
import { nbUnit as nbUnitFormulas } from '../../coach/js/lib/formulas.js';
import { resolvePixelArtSrc, PIXEL_SPRITE_KEYS } from '../../coach/js/lib/pixelArt.js';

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

test('pixelAudio: ánh xạ đủ toàn bộ SFX_FILES + thao tác UI mới + 9 nhóm huy hiệu × 6 cấp + 3 nhạc chiptune', () => {
  assert.ok(PIXEL_PRESET_NAMES.length >= 25);
  assert.equal(resolvePixelPreset('ui-set-done'), 'coin');
  assert.equal(resolvePixelPreset('ui-ex-done'), 'ex_done');
  assert.equal(resolvePixelPreset('ui-session-done'), 'fanfare');
  assert.equal(resolvePixelPreset('eq-bus'), 'eq-bus');
  assert.equal(resolvePixelPreset('badge-workouts'), 'badge-workouts');
  assert.equal(resolvePixelPreset('tier-3'), 'tier-3');
  assert.equal(resolvePixelPreset('timer-beep'), 'blip');
  assert.equal(resolvePixelPreset('timer-rest-end'), 'rest_end');
  for (const name of SFX_FILES) {
    const k = resolvePixelPreset(name);
    assert.ok(k && PIXEL_PRESET_NAMES.includes(k), `Thiếu preset 8-bit cho sfx '${name}'`);
  }
  for (const ev of ['ui-meal-check', 'ui-checkin', 'ui-chat-send', 'ui-wrapped-open', 'ui-pr']) {
    const k = resolvePixelPreset(ev);
    assert.ok(k && PIXEL_PRESET_NAMES.includes(k), `Thiếu preset 8-bit cho '${ev}'`);
  }
  const motifs = new Set();
  for (const grp of ['running_km', 'workouts', 'meal_streak', 'weight_loss', 'muscle_gain', 'prs', 'checkin_streak', 'freestyle', 'swap_master']) {
    const lv1 = buildPixelBadgeNotes(grp, 1);
    const lv6 = buildPixelBadgeNotes(grp, 6);
    assert.ok(lv1.length >= 3 && lv6.length >= lv1.length);
    assert.ok(lv6[0].f > lv1[0].f, `Nhóm ${grp} cấp cao hơn phải cao độ hơn`);
    motifs.add(lv1.map((n) => Math.round(n.f || 0)).join(','));
  }
  assert.equal(motifs.size, 9, 'Cả 9 nhóm huy hiệu phải có giai điệu riêng khác nhau');
  assert.ok(CHIPTUNE_TRACKS.length >= 2);
  for (const tr of CHIPTUNE_TRACKS) {
    assert.ok(tr.bpm >= 120 && tr.bpm <= 150, `Chiptune ${tr.name} BPM phải trong 120-150`);
    assert.ok(tr.lead.length === 16 && tr.bass.length === 16);
  }
});

test('DINO-037b: bảng màu Pixel đa khu vực đủ token và tương phản chữ/nền >= 4.5:1 cả Tối & Sáng', () => {
  assert.ok(Object.keys(PIXEL_BASE_PALETTE.accents).length >= 12);
  for (const mode of ['dark', 'light']) {
    const base = PIXEL_BASE_PALETTE[mode];
    assert.ok(contrastRatio(base.ink, base.surface) >= 4.5, `${mode} ink/surface < 4.5`);
    assert.ok(contrastRatio(base.muted, base.surface) >= 4.5, `${mode} muted/surface < 4.5`);
    for (const [z, tok] of Object.entries(PIXEL_ZONES[mode])) {
      const textCr = contrastRatio(tok.tint, base.surface);
      const btnCr = contrastRatio(tok.btnFg, tok.btnBg);
      const borderCr = contrastRatio(tok.accent, base.bg);
      assert.ok(textCr >= 4.5, `${mode}/${z} tint contrast=${textCr.toFixed(2)} < 4.5`);
      assert.ok(btnCr >= 4.5, `${mode}/${z} btn contrast=${btnCr.toFixed(2)} < 4.5`);
      assert.ok(borderCr >= 3.0, `${mode}/${z} border contrast=${borderCr.toFixed(2)} < 3.0`);
    }
  }
  assert.equal(zoneForPath('/client/eat'), 'eat');
  assert.equal(zoneForPath('/client/dash'), 'prog');
  assert.equal(zoneForPath('/client/ai'), 'ai');
  assert.equal(zoneForPath('/client/checkin'), 'chat');
  assert.equal(zoneForPath('/client/profile'), 'profile');
  assert.equal(zoneForPath('/coach'), 'coach');
  assert.equal(zoneForPath('/coach/client/a1'), 'coach');
  assert.equal(zoneForPath('/coach/client/a1/plan'), 'train');
  assert.equal(zoneForPath('/coach/session/s1'), 'train');
  assert.equal(zoneForPath('/coach/nutrition/a1'), 'eat');
  assert.equal(zoneForPath('/coach/inbox'), 'chat');
  assert.equal(momentForPath('/client'), 'calm');
  assert.equal(momentForPath('/client/eat'), 'calm');
  assert.equal(momentForPath('/client/achievements'), 'arcade');
  assert.equal(momentForPath('/coach/achievements/a1'), 'arcade');
  assert.equal(momentForPath('/login'), 'arcade');
});

test('DINO-037c: Pixel nhẹ giữ Be Vietnam Pro cho thân bài, màn thường không shadow khối thừa', () => {
  const css = fs.readFileSync(path.join(ROOT, 'coach/css/skin-pixel.css'), 'utf-8');
  assert.match(css, /--font:\s*"Be Vietnam Pro"/);
  assert.match(css, /\[data-skin="pixel"\]\[data-moment="arcade"\] body/);
  assert.match(css, /\[data-skin="pixel"\] \.card,[\s\S]*?box-shadow:\s*none\s*!important/);
});

test('DINO-037b: format số + đơn vị chèn non-breaking space & logo/minh họa pixel tồn tại', () => {
  assert.equal(nbUnitFormulas(70, 'kg'), '70\u00A0kg');
  assert.ok(PIXEL_SPRITE_KEYS.length >= 20);
  const aiUri = resolvePixelArtSrc('/coach/img/art/state/ai-coach.webp');
  assert.ok(aiUri && aiUri.startsWith('data:image/svg+xml'));
  assert.equal(resolvePixelArtSrc('/coach/icons/logo-full.png'), '/coach/img/logo-pixel.svg');
  const svgLogo = fs.readFileSync(path.join(ROOT, 'coach/img/logo-pixel.svg'), 'utf-8');
  assert.match(svgLogo, /crispEdges/);
  assert.match(svgLogo, /<rect /);
  const pngLogo = fs.readFileSync(path.join(ROOT, 'coach/img/logo-pixel-512.png'));
  assert.ok(pngLogo.length > 500);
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

test('Part C: đủ 54 hình thành tựu pixel <= 60KB và badgeImage chuyển đúng theo skin', () => {
  assert.equal(PIXEL_ACH_IMAGES.length, 54);
  assert.equal(ACH_LEVEL_IMAGES.length, 54);
  for (const fname of PIXEL_ACH_IMAGES) {
    const p = path.join(ROOT, 'coach/img/ach/pixel', fname);
    assert.ok(fs.existsSync(p), `Thiếu hình pixel ${fname}`);
    const sz = fs.statSync(p).size;
    assert.ok(sz >= 3072 && sz <= 60 * 1024, `Hình pixel ${fname} ngoài [3KB..60KB]: ${sz}`);
  }
  for (const b of BADGES) {
    const neon = badgeImage(b, ACH_LEVEL_IMAGES, 'neon');
    const px = badgeImage(b, ACH_LEVEL_IMAGES, 'pixel');
    assert.match(neon, /^\/coach\/img\/art\/ach\/.+\.webp$/);
    assert.match(px, /^\/coach\/img\/ach\/pixel\/.+\.webp$/);
  }
});
