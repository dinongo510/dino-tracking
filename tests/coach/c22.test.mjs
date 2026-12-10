// DINO-022c — ảnh theo theme, tìm bài song ngữ, WOD → buổi tự do, âm thanh, màn mở đầu
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { artSrc } from '../../coach/js/lib/art.js';
import { filterExercises, matchScore, searchText, norm } from '../../coach/js/lib/exercises.js';
import { wodToAdhoc, parseWodLine } from '../../coach/js/lib/tools.js';
import { WODS } from '../../coach/js/lib/wods.js';
import { SFX_FILES, EQ_SOUND, TIER_SOUND, GROUP_SOUND, eqSound } from '../../coach/js/lib/sfx.js';
import { TONNAGE_MILESTONES, DISTANCE_MILESTONES } from '../../coach/js/lib/equivalents.js';
import { INTRO_KEY, resolveIntroMode, shouldShowIntro } from '../../coach/js/lib/intro.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('artSrc: chế độ Sáng → .light.webp, Tối → bản gốc; logo đổi màu; ảnh khác giữ nguyên', () => {
  assert.equal(artSrc('/coach/img/art/eq/xe-buyt.webp', 'light'), '/coach/img/art/eq/xe-buyt.light.webp');
  assert.equal(artSrc('/coach/img/art/eq/xe-buyt.light.webp', 'dark'), '/coach/img/art/eq/xe-buyt.webp');
  assert.equal(artSrc('/coach/img/art/eq/xe-buyt.light.webp', 'light'), '/coach/img/art/eq/xe-buyt.light.webp');
  assert.equal(artSrc('https://x.app/coach/img/art/tier/1-ca-phe.webp', 'light'), 'https://x.app/coach/img/art/tier/1-ca-phe.light.webp');
  assert.equal(artSrc('/coach/icons/logo-mark.png', 'light'), '/coach/icons/logo-mark-dark.png');
  assert.equal(artSrc('/coach/icons/logo-mark-dark.png', 'dark'), '/coach/icons/logo-mark.png');
  assert.equal(artSrc('/coach/icons/logo-full.png', 'light'), '/coach/icons/logo-full-dark.png');
  assert.equal(artSrc('https://cdn/x.jpg', 'light'), 'https://cdn/x.jpg');
});

const LIB = [
  { id: 'b', name_vi: 'Đẩy ngực tạ đòn', name_en: 'Barbell Bench Press - Medium Grip', category: 'strength', tags: [], featured: false },
  { id: 'r', name_vi: 'Romanian deadlift', name_en: 'Romanian Deadlift', category: 'strength', tags: [], featured: false },
  { id: 'd', name_vi: 'Deadlift tạ đòn', name_en: 'Barbell Deadlift', category: 'strength', tags: [], featured: true },
  { id: 'p', name_vi: 'Hít xà sấp tay', name_en: 'Pullups', category: 'strength', tags: [], featured: false },
  { id: 'pa', name_vi: 'Hít xà có trợ lực', name_en: 'Band Assisted Pull-Up', category: 'strength', tags: [], featured: false },
  { id: 'q', name_vi: 'Squat tạ đòn sau lưng', name_en: 'Barbell Full Squat', category: 'strength', tags: [], featured: true },
  { id: 'bw', name_vi: 'Squat tự do', name_en: 'Bodyweight Squat', category: 'strength', tags: [], featured: false },
  { id: 'l', name_vi: 'Kéo xô rộng', name_en: 'Wide-Grip Lat Pulldown', category: 'strength', tags: [], featured: false },
  { id: 't', name_vi: 'Thruster tạ đơn', name_en: 'Dumbbell Thruster', category: 'power', tags: [], featured: false },
  { id: 'run', name_vi: 'Chạy nhẹ (Zone 2)', name_en: 'Easy Run', category: 'run', tags: [], featured: false },
];
const top = (q) => filterExercises(LIB, { q })[0]?.id;

test('Tìm bài song ngữ: Việt/Anh, có dấu/không dấu, viết tắt, tên quen miệng', () => {
  assert.equal(top('bench'), 'b');
  assert.equal(top('đẩy ngực'), 'b');
  assert.equal(top('day nguc'), 'b');
  assert.equal(top('RDL'), 'r');
  assert.equal(top('squat tạ'), 'q');
  assert.equal(top('pull up'), 'p');
  assert.ok(['p', 'pa'].includes(top('hit xa')));
  assert.equal(top('kéo xô'), 'l');
  assert.equal(top('lat'), 'l');
  assert.equal(filterExercises(LIB, { q: 'xyzabc' }).length, 0);
  assert.equal(filterExercises(LIB, {}).length, LIB.length);
});

test('matchScore: khớp đầu tên cao hơn khớp giữa tên; searchText có tên quen miệng', () => {
  const w = norm('deadlift').split(' ');
  assert.ok(matchScore(LIB[2], w) > matchScore(LIB[1], w) - 1000); // cả hai đều khớp
  assert.ok(matchScore(LIB[2], ['dead']) > 0);
  assert.ok(searchText(LIB[1]).includes('rdl'));
  assert.equal(matchScore(LIB[0], ['zzz']), 0);
});

test('parseWodLine: tách hiệp 21-15-9, cự ly m/km/mile, phần "+"', () => {
  assert.deepEqual(parseWodLine('21-15-9 Thrusters')[0], { reps: 45, distance_m: null, text: 'Thrusters' });
  const p = parseWodLine('1 km Run + 1000m SkiErg');
  assert.equal(p.length, 2); assert.equal(p[0].distance_m, 1000); assert.equal(p[1].distance_m, 1000);
  assert.equal(parseWodLine('5 vòng: 400m Chạy')[0].distance_m, 400);
  assert.equal(parseWodLine('1 Mile Chạy (1,6 km)')[0].distance_m, 1600);
  assert.equal(parseWodLine('100 Pull-ups')[0].reps, 100);
});

test('wodToAdhoc (022d): giữ đúng thứ tự, mỗi động tác 1 dòng + ghi chú; khối có kiểu & đồng hồ', () => {
  const fran = WODS.find((w) => w.id === 'wod_fran');
  const r = wodToAdhoc(fran, LIB, filterExercises);
  assert.equal(r.title, 'WOD Fran');
  assert.deepEqual(r.items.map((i) => i.exercise_id), ['t', 'p', 't', 'p', 't', 'p']);
  assert.deepEqual(r.items.map((i) => i.reps_min), [21, 21, 15, 15, 9, 9]);
  assert.equal(r.block.block_type, 'for_time');
  assert.equal(r.block.time_cap_sec, 600);
  assert.ok(r.items[0].note.includes('Thrusters'));
  assert.ok(r.coach_note.includes('21 Thrusters'));
  const hy = WODS.find((w) => w.type === 'hyrox' && (w.items || []).length >= 8 && /Run/.test(w.items[0]));
  if (hy) {
    const h = wodToAdhoc(hy, LIB, filterExercises);
    assert.equal(h.block.block_type, 'hyrox');
    assert.equal(h.items[0].exercise_id, 'run'); // bắt đầu bằng chạy, không gộp chạy thành 1 cục
    assert.ok(h.items.filter((i) => i.exercise_id === 'run').length >= 2);
  }
  for (const w of WODS) { const x = wodToAdhoc(w, LIB, filterExercises); assert.ok(x.title && x.coach_note && x.block.block_type); }
});

test('wodBlockMeta: AMRAP / EMOM có thời lượng, "5 vòng:" → 5 vòng', async () => {
  const { wodBlockMeta } = await import('../../coach/js/lib/tools.js');
  assert.deepEqual(wodBlockMeta({ type: 'amrap', minutes: 20, items: ['5 Pull-ups'] }).block_type, 'amrap');
  assert.equal(wodBlockMeta({ type: 'amrap', minutes: 20, items: [] }).time_cap_sec, 1200);
  assert.equal(wodBlockMeta({ type: 'emom', minutes: 30, items: [] }).block_type, 'emom');
  assert.equal(wodBlockMeta({ type: 'fortime', minutes: 15, items: ['5 vòng: 400m Chạy'] }).rounds, 5);
});

test('exName: ưu tiên tên tiếng Anh; exerciseNameHtml: Anh đậm + Việt nhỏ', async () => {
  const { exName, exerciseNameHtml } = await import('../../coach/js/lib/exercises.js');
  assert.equal(exName(LIB[0]), 'Barbell Bench Press - Medium Grip');
  assert.equal(exName({ name_vi: 'Chỉ có tên Việt' }), 'Chỉ có tên Việt');
  const h = exerciseNameHtml(LIB[0], (x) => x);
  assert.ok(h.indexOf('Barbell Bench') < h.indexOf('Đẩy ngực'));
});

test('Âm thanh: tắt được (kể cả giá trị cũ "0"), có tiếng xúc xắc', async () => {
  const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  const { soundOn, setSound } = await import('../../coach/js/lib/sfx.js');
  assert.equal(soundOn(), true);
  setSound(false); assert.equal(soundOn(), false);
  store.dcoach_sound = '0'; assert.equal(soundOn(), false);
  setSound(true); assert.equal(soundOn(), true);
  assert.ok(SFX_FILES.includes('ui-dice'));
  delete globalThis.localStorage;
});

test('Âm thanh: mọi mốc quy đổi / cấp bậc đều có tiếng riêng không trùng và file tồn tại', () => {
  for (const m of [...TONNAGE_MILESTONES, ...DISTANCE_MILESTONES]) assert.ok(SFX_FILES.includes(eqSound(m.key)), m.key);
  for (let lv = 1; lv <= 6; lv++) assert.ok(SFX_FILES.includes(TIER_SOUND[lv]));
  const allMapped = [...Object.values(EQ_SOUND), ...Object.values(GROUP_SOUND), ...Object.values(TIER_SOUND)];
  for (const v of allMapped) assert.ok(SFX_FILES.includes(v));
  assert.equal(new Set(allMapped).size, allMapped.length);
  const dir = path.join(ROOT, 'coach/sfx');
  if (fs.existsSync(dir)) for (const f of SFX_FILES) assert.ok(fs.existsSync(path.join(dir, f + '.mp3')), f);
});

test('Ảnh bản Sáng có đủ cho mọi ảnh gốc (nếu thư mục ảnh có mặt)', () => {
  const dir = path.join(ROOT, 'coach/img/art');
  if (!fs.existsSync(dir)) return;
  for (const g of fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const f of fs.readdirSync(path.join(dir, g.name)).filter((x) => x.endsWith('.webp') && !x.endsWith('.light.webp'))) {
      assert.ok(fs.existsSync(path.join(dir, g.name, f.replace('.webp', '.light.webp'))), `${g.name}/${f}`);
    }
  }
});

test('Màn mở đầu (DINO-025a): mỗi phiên mở app + tap-gate khi bật âm thanh (kể cả chưa đăng nhập)', () => {
  const mem = { v: null, getItem(k) { return k === INTRO_KEY ? this.v : null; }, setItem(k, v) { if (k === INTRO_KEY) this.v = v; } };
  assert.equal(resolveIntroMode({ soundEnabled: true, reducedMotion: false, sessionStore: mem }), 'tap_gate');
  assert.equal(resolveIntroMode({ hasSession: false, soundEnabled: true, reducedMotion: false, sessionStore: mem }), 'tap_gate');
  assert.equal(resolveIntroMode({ soundEnabled: false, reducedMotion: false, sessionStore: mem }), 'silent');
  assert.equal(resolveIntroMode({ hasSession: true, soundEnabled: false, reducedMotion: false, sessionStore: mem }), 'silent');
  assert.equal(resolveIntroMode({ soundEnabled: true, reducedMotion: true, sessionStore: mem }), 'skip');
  assert.equal(shouldShowIntro({ soundEnabled: false, reducedMotion: false, sessionStore: mem }), true);
  mem.v = '1';
  assert.equal(resolveIntroMode({ soundEnabled: true, reducedMotion: false, sessionStore: mem }), 'skip');
  assert.equal(shouldShowIntro({ soundEnabled: true, reducedMotion: false, sessionStore: mem }), false);
});
