import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  sortWithFavorites, effectiveVideo, validateVideoUrl, videoEmbedUrl,
} from '../../coach/js/lib/exercisePrefs.js';
import {
  BADGES, GROUPS, ACH_LEVEL_IMAGES, badgeImage,
} from '../../coach/js/lib/achievements.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

test('DINO-031: migration 0025, sw dcoach-v55, và ACH_LEVEL_IMAGES mặc định rỗng', () => {
  const mig = fs.readFileSync(path.join(ROOT, 'supabase/migrations/0025_client_exercise_prefs.sql'), 'utf8');
  assert.ok(mig.includes('create table if not exists public.client_exercise_prefs'));
  assert.ok(mig.includes('cep_own_rw'));
  assert.ok(mig.includes('cep_coach_read'));

  const sw = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const mVer = sw.match(/const VERSION = 'dcoach-v(\d+)'/);
  assert.ok(mVer && Number(mVer[1]) >= 55, 'sw.js must be >= dcoach-v55');
  assert.ok(sw.includes('/coach/js/lib/exercisePrefs.js'));
  assert.ok(sw.includes('/coach/js/views/client/library.js'));

  assert.deepEqual(ACH_LEVEL_IMAGES, []);
});

test('DINO-031: sortWithFavorites đưa bài yêu thích lên đầu và giữ nguyên thứ tự còn lại', () => {
  const list = [
    { id: 'e1', name_en: 'Air Squat' },
    { id: 'e2', name_en: 'Barbell Bench Press' },
    { id: 'e3', name_en: 'Deadlift' },
    { id: 'e4', name_en: 'Push-up' },
  ];
  const prefsMap = new Map([
    ['e2', { favorite: true }],
    ['e4', { favorite: true }],
    ['e3', { favorite: false }],
  ]);
  const sorted = sortWithFavorites(list, prefsMap);
  assert.deepEqual(sorted.map((x) => x.id), ['e2', 'e4', 'e1', 'e3']);

  const sortedObj = sortWithFavorites(list, { e3: { favorite: true } });
  assert.deepEqual(sortedObj.map((x) => x.id), ['e3', 'e1', 'e2', 'e4']);
  assert.deepEqual(list.map((x) => x.id), ['e1', 'e2', 'e3', 'e4'], 'does not mutate input');
});

test('DINO-031: effectiveVideo chọn clip riêng mặc định và hỗ trợ chuyển về clip gốc', () => {
  const ex = { id: 'e1', video_url: 'https://youtu.be/orig111' };
  const pref = { favorite: false, note: '', video_url: 'https://vt.tiktok.com/abc' };

  assert.deepEqual(effectiveVideo(ex, null), {
    url: 'https://youtu.be/orig111', isCustom: false, hasCustom: false, hasOriginal: true,
  });
  assert.deepEqual(effectiveVideo(ex, pref, false), {
    url: 'https://vt.tiktok.com/abc', isCustom: true, hasCustom: true, hasOriginal: true,
  });
  assert.deepEqual(effectiveVideo(ex, pref, true), {
    url: 'https://youtu.be/orig111', isCustom: false, hasCustom: true, hasOriginal: true,
  });
});

test('DINO-031: validateVideoUrl chỉ nhận https từ YouTube, TikTok, Instagram, Facebook, Google Drive', () => {
  assert.deepEqual(validateVideoUrl(''), { ok: true, url: null });
  assert.deepEqual(validateVideoUrl(null), { ok: true, url: null });

  assert.equal(validateVideoUrl('http://youtu.be/abc1234').ok, false);
  assert.equal(validateVideoUrl('https://evil.example.com/v.mp4').ok, false);
  assert.equal(validateVideoUrl('javascript:alert(1)').ok, false);

  for (const good of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://youtube.com/shorts/abcDEF123',
    'https://www.tiktok.com/@user/video/12345',
    'https://vt.tiktok.com/ZSabc/',
    'https://www.instagram.com/reel/abc123/',
    'https://fb.watch/abc123/',
    'https://drive.google.com/file/d/1AbCdEfGhI/view',
  ]) {
    const r = validateVideoUrl(good);
    assert.equal(r.ok, true, `should accept ${good}: ${r.error}`);
  }

  assert.equal(
    videoEmbedUrl('https://drive.google.com/file/d/1AbCdEfGhI/view'),
    'https://drive.google.com/file/d/1AbCdEfGhI/preview'
  );
});

test('DINO-031: badgeImage ưu tiên hình cấp khi có trong danh sách, mặc định trả hình nhóm', () => {
  const run1 = BADGES.find((b) => b.code === 'run_5');
  const run6 = BADGES.find((b) => b.code === 'run_1700');

  assert.equal(badgeImage(run1), GROUPS.running_km.image);
  assert.equal(badgeImage(run6), GROUPS.running_km.image);

  const mockFiles = ['running_km-1.webp', 'running_km-6.webp'];
  assert.equal(badgeImage(run1, mockFiles), '/coach/img/art/ach/running_km-1.webp');
  assert.equal(badgeImage(run6, mockFiles), '/coach/img/art/ach/running_km-6.webp');
});
