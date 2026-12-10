// DINO-045 — Unit tests: Logo chính thức DINOMET, manifest, SW SHELL, pixel 24x24, Light theme & Push icon
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { artSrc } from '../../coach/js/lib/art.js';
import { DINO_ICON_ROWS, dinoMarkSvg, dinoMarkUri, buildFullPixelLogoSvg } from '../../coach/js/lib/pixelArt.js';
import { RUNNING_VERSION, RUNNING_SW_VERSION, RUNNING_APP_VERSION } from '../../coach/js/lib/appUpdate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${filePath} phải là PNG hợp lệ`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('DINO-045 §1 & §3: manifest màu #0B0B0E, index.html theme-color #0B0B0E, icons tồn tại đúng kích thước', () => {
  const mf = JSON.parse(fs.readFileSync(path.join(ROOT, 'coach/manifest.json'), 'utf8'));
  assert.equal(mf.background_color, '#0B0B0E');
  assert.equal(mf.theme_color, '#0B0B0E');
  assert.ok(Array.isArray(mf.icons) && mf.icons.length >= 3);

  for (const ic of mf.icons) {
    const rel = ic.src.replace(/^\//, '');
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Thiếu manifest icon ${rel}`);
    const [expW, expH] = String(ic.sizes || '').split('x').map(Number);
    const { width, height } = readPngSize(full);
    assert.equal(width, expW, `${rel} width`);
    assert.equal(height, expH, `${rel} height`);
  }

  const indexHtml = fs.readFileSync(path.join(ROOT, 'coach/index.html'), 'utf8');
  assert.match(indexHtml, /<meta\s+name="theme-color"\s+content="#0B0B0E">/);

  for (const srcRel of [
    'coach/icons/source/dinomet-mark.svg',
    'coach/icons/source/dinomet-mark-dark.svg',
    'coach/icons/source/master-icon-1024.png',
    'coach/icons/logo-full-dark.png',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, srcRel)), `Thiếu file ${srcRel}`);
  }
});

test('DINO-045 §2 & §5: artSrc light trả logo-full-dark.png và CSS không còn brightness(0) cho logo-full', () => {
  assert.equal(artSrc('/coach/icons/logo-full.png', 'light', 'neon'), '/coach/icons/logo-full-dark.png');
  assert.equal(artSrc('/coach/icons/logo-full-dark.png', 'dark', 'neon'), '/coach/icons/logo-full.png');
  assert.equal(artSrc('/coach/icons/logo-mark.png', 'light', 'neon'), '/coach/icons/logo-mark-dark.png');

  const css = fs.readFileSync(path.join(ROOT, 'coach/css/coach.css'), 'utf8');
  assert.ok(!/img\[src="\/coach\/icons\/logo-full\.png"\]\s*\{\s*filter:\s*brightness\(0\)/i.test(css));
  assert.ok(!css.includes('brightness(0)'), 'Không còn rule brightness(0) trong coach.css');
});

test('DINO-045 §4: DINO_ICON_ROWS là lưới 24x24 gồm R/U/., dinoMarkSvg/Uri & logo-pixel cập nhật', () => {
  assert.equal(DINO_ICON_ROWS.length, 24);
  for (const row of DINO_ICON_ROWS) {
    assert.equal(row.length, 24);
    assert.match(row, /^[RU.]+$/);
  }
  assert.match(dinoMarkSvg(), /viewBox="0 0 24 24"/);
  const uriSvg = decodeURIComponent(dinoMarkUri().replace('data:image/svg+xml;utf8,', ''));
  assert.match(uriSvg, /viewBox="0 0 24 24"/);

  const svgLogo = fs.readFileSync(path.join(ROOT, 'coach/img/logo-pixel.svg'), 'utf8');
  assert.equal(svgLogo, buildFullPixelLogoSvg());
  const pngSize = readPngSize(path.join(ROOT, 'coach/img/logo-pixel-512.png'));
  assert.deepEqual(pngSize, { width: 512, height: 512 });
});

test('DINO-045 §6 & §9: SW >= dcoach-v76, SHELL đủ file logo/icon và tồn tại, push icon-192 + badge logo-mark', () => {
  const swText = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const mVer = swText.match(/const VERSION = 'dcoach-v(\d+)'/);
  assert.ok(mVer && Number(mVer[1]) >= 76, 'SW VERSION phải từ dcoach-v76 trở lên');
  const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'coach/version.json'), 'utf8'));
  assert.equal(RUNNING_VERSION, ver.version);
  assert.equal(RUNNING_SW_VERSION, ver.swVersion);
  assert.equal(RUNNING_APP_VERSION, ver.appVersion);
  assert.equal(`dcoach-${ver.version}`, ver.swVersion);
  assert.ok(swText.includes(`const VERSION = '${ver.swVersion}'`));

  const shellMatch = swText.match(/const SHELL = \[([\s\S]*?)\];/);
  assert.ok(shellMatch);
  const entries = [...shellMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const requiredLogos = [
    '/coach/icons/icon-192.png',
    '/coach/icons/icon-512.png',
    '/coach/icons/icon-maskable-512.png',
    '/coach/icons/apple-touch-icon.png',
    '/coach/icons/favicon-32.png',
    '/coach/icons/logo-mark.png',
    '/coach/icons/logo-mark-dark.png',
    '/coach/icons/logo-wordmark.png',
    '/coach/icons/logo-wordmark-dark.png',
    '/coach/icons/logo-full.png',
    '/coach/icons/logo-full-dark.png',
    '/coach/img/logo-pixel.svg',
    '/coach/img/logo-pixel-512.png',
  ];
  for (const req of requiredLogos) {
    assert.ok(entries.includes(req), `SHELL thiếu ${req}`);
  }
  for (const entry of entries) {
    assert.ok(!entry.includes('/coach/icons/source/'), `Không precache source: ${entry}`);
    if (entry === '/coach' || entry === '/coach/') continue;
    const rel = entry.replace(/^\//, '');
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `SHELL entry không tồn tại: ${entry}`);
  }

  assert.match(swText, /icon:\s*'\/coach\/icons\/icon-192\.png'/);
  assert.match(swText, /badge:\s*'\/coach\/icons\/logo-mark\.png'/);
  const pushText = fs.readFileSync(path.join(ROOT, 'coach/js/lib/push.js'), 'utf8');
  assert.match(pushText, /icon:\s*'\/coach\/icons\/icon-192\.png'/);
  assert.match(pushText, /badge:\s*'\/coach\/icons\/logo-mark\.png'/);
});
