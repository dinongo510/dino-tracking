// DINO-033 — Unit tests: chế độ Sáng (tương phản màu nhấn mọi sắc độ, bất biến chế độ Tối) & rest_sec cho buổi AI
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PRESETS,
  computeLightAccentTokens,
  contrastRatio,
  hslToHex,
} from '../../coach/js/lib/theme.js';
import { aiRestSec, parseRepsSpec } from '../../coach/js/lib/aiCoach.js';
import { itemSummary } from '../../coach/js/lib/plan.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

test('DINO-033: aiRestSec chọn đúng thời gian nghỉ theo loại bài & bài tính giây', () => {
  // mobility / corrective -> 20s
  assert.equal(aiRestSec({ exercise: { category: 'mobility' }, item: { reps_min: 10, reps_max: 12 } }), 20);
  assert.equal(aiRestSec({ exercise: { category: 'corrective' }, item: { reps_min: 15, reps_max: 15 } }), 20);
  assert.equal(aiRestSec({ exercise: null, item: { reps_min: 10, reps_max: 12 }, sessionType: 'corrective' }), 20);

  // bài tính giây (duration_sec > 0) -> 20s bất kể category
  const p45 = parseRepsSpec('45s');
  assert.deepEqual(p45, { reps_min: null, reps_max: null, duration_sec: 45 });
  assert.equal(aiRestSec({ exercise: { category: 'core' }, item: p45 }), 20);
  assert.equal(aiRestSec({ exercise: { category: 'strength' }, item: p45 }), 20);

  // conditioning / hyrox / core -> 45s
  assert.equal(aiRestSec({ exercise: { category: 'conditioning' }, item: { reps_min: 15, reps_max: 20 } }), 45);
  assert.equal(aiRestSec({ exercise: { category: 'hyrox' }, item: { reps_min: 15, reps_max: 20 } }), 45);
  assert.equal(aiRestSec({ exercise: { category: 'core' }, item: { reps_min: 15, reps_max: 20 } }), 45);

  // strength nhẹ (<= 12 rep) -> 60s
  assert.equal(aiRestSec({ exercise: { category: 'strength' }, item: { reps_min: 8, reps_max: 10 } }), 60);
  assert.equal(aiRestSec({ exercise: { category: 'strength' }, item: { reps_min: 12, reps_max: 12 } }), 60);

  // còn lại giữ mặc định 90s
  assert.equal(aiRestSec({ exercise: { category: 'strength' }, item: { reps_min: 15, reps_max: 20 } }), 90);
  assert.equal(aiRestSec({ exercise: { category: 'power' }, item: { reps_min: 5, reps_max: 5 } }), 90);

  // itemSummary hiển thị "45\u00a0giây" và "nghỉ 0:20"
  assert.equal(itemSummary({ sets: 2, duration_sec: 45, rest_sec: 20 }), '2\u00a0hiệp · 45\u00a0giây · nghỉ 0:20');
});

test('DINO-033: computeLightAccentTokens bảo đảm tương phản >= 4.5:1 cho mọi hue, Trắng & Đen', () => {
  const huesToCheck = [...PRESETS.map(([, h]) => h), 0, 45, 55, 90, 142, 180, 217, 271, 320];
  for (const h of huesToCheck) {
    const t = computeLightAccentTokens(h, '');
    assert.equal(t.l, '46%');
    assert.ok(contrastRatio(t.tint, '#f0eeec') >= 4.5, `tint contrast on #f0eeec for hue ${h}: ${t.tint}`);
    assert.ok(contrastRatio(t.tint, '#ffffff') >= 4.5, `tint contrast on #ffffff for hue ${h}: ${t.tint}`);
    assert.ok(contrastRatio(t.btnFg, t.btn1) >= 4.5, `btnFg contrast on btn1 for hue ${h}`);
    assert.ok(contrastRatio(t.btnFg, t.btn2) >= 4.5, `btnFg contrast on btn2 for hue ${h}`);
  }

  const w = computeLightAccentTokens(355, 'white');
  assert.ok(contrastRatio(w.btnFg, w.btn1) >= 4.5);
  assert.ok(contrastRatio(w.tint, '#ffffff') >= 4.5);

  const b = computeLightAccentTokens(355, 'black');
  assert.ok(contrastRatio(b.btnFg, b.btn1) >= 4.5);
  assert.ok(contrastRatio(b.tint, '#ffffff') >= 4.5);
  assert.equal(hslToHex(0, 100, 50), '#ff0000');
});

test('DINO-033: coach.css gom biến [data-theme="light"], giữ nguyên :root Dark Mode, sw.js >= dcoach-v57', () => {
  const css = fs.readFileSync(path.join(ROOT, 'coach/css/coach.css'), 'utf8');
  assert.ok(css.includes('--l: 62%;'));
  assert.ok(css.includes('--bg: #08080b;'));
  assert.ok(css.includes('--text: #f4f4f5;'));
  assert.ok(css.includes('--muted: #a1a1aa;'));
  assert.ok(css.includes('--bg: #f5f3f1;'));
  assert.ok(css.includes('--text: #16161a;'));
  assert.ok(css.includes('backdrop-filter'));

  // Không có block biến [data-theme="light"] { ... } rời rạc trùng lặp ngoài khối chính
  const varBlockMatches = css.match(/^\[data-theme="light"\]\s*\{/gm) || [];
  assert.equal(varBlockMatches.length, 1, 'Chỉ có 1 khối biến [data-theme="light"] { ... }');

  const sw = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const m = sw.match(/const VERSION = 'dcoach-v(\d+)'/);
  assert.ok(m && Number(m[1]) >= 57, 'sw.js phải >= dcoach-v57');
});
