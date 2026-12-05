import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SFX_FILES, EQ_SOUND, TIER_SOUND, GROUP_SOUND, eqSound, tierSound, groupSound } from '../../coach/js/lib/sfx.js';
import { TONNAGE_MILESTONES, DISTANCE_MILESTONES } from '../../coach/js/lib/equivalents.js';
import { GROUPS, TIERS } from '../../coach/js/lib/achievements.js';
import { timerPlan, cuesAt } from '../../coach/js/lib/sessionLog.js';
import { VOICE_FILES, MUSIC_TRACKS } from '../../coach/js/lib/voice.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

test('DINO-030b: bản đồ âm thanh đầy đủ, không dùng chung file giữa EQ/GROUP/TIER và đúng dung lượng', () => {
  const sfxDir = path.join(ROOT, 'coach/sfx');
  const eqKeys = [...TONNAGE_MILESTONES, ...DISTANCE_MILESTONES].map((m) => m.key);
  const groupKeys = Object.keys(GROUPS);
  for (const k of eqKeys) assert.ok(eqSound(k)?.startsWith('eq-'), `missing eq sound for ${k}`);
  for (const g of groupKeys) assert.ok(groupSound(g)?.startsWith('badge-'), `missing badge sound for ${g}`);
  for (const t of TIERS) assert.ok(tierSound(t.level)?.startsWith('tier-'), `missing tier sound for ${t.level}`);

  const union = [...Object.values(EQ_SOUND), ...Object.values(GROUP_SOUND), ...Object.values(TIER_SOUND)];
  assert.equal(new Set(union).size, union.length, 'Mỗi sự kiện phải dùng file âm thanh riêng');
  assert.notEqual(EQ_SOUND.cart, EQ_SOUND.pickup);
  assert.notEqual(GROUP_SOUND.running_km, EQ_SOUND.long_bien);
  assert.notEqual(EQ_SOUND.west_lake, EQ_SOUND.sg_vt);

  for (const f of SFX_FILES) assert.ok(fs.existsSync(path.join(sfxDir, `${f}.mp3`)), `${f}.mp3 missing`);
  for (const v of VOICE_FILES) assert.ok(fs.existsSync(path.join(sfxDir, 'voice', `${v}.mp3`)), `voice/${v}.mp3 missing`);
  for (const m of MUSIC_TRACKS) assert.ok(fs.existsSync(path.join(ROOT, m.replace(/^\//, ''))), `${m} missing`);
  assert.ok(fs.existsSync(path.join(sfxDir, 'CREDITS.md')), 'CREDITS.md missing');

  // Tổng dung lượng non-music <= 1.5 MB, music <= 6 MB
  let nonMusicBytes = 0;
  let musicBytes = 0;
  for (const name of fs.readdirSync(sfxDir)) {
    const p = path.join(sfxDir, name);
    if (name === 'music') {
      for (const mf of fs.readdirSync(p)) if (mf.endsWith('.mp3')) musicBytes += fs.statSync(path.join(p, mf)).size;
    } else if (name === 'voice') {
      for (const vf of fs.readdirSync(p)) if (vf.endsWith('.mp3')) nonMusicBytes += fs.statSync(path.join(p, vf)).size;
    } else if (name.endsWith('.mp3')) {
      nonMusicBytes += fs.statSync(p).size;
    }
  }
  assert.ok(nonMusicBytes <= 1.5 * 1024 * 1024, `non-music too big: ${nonMusicBytes}`);
  assert.ok(musicBytes <= 6 * 1024 * 1024, `music too big: ${musicBytes}`);

  // sw.js = dcoach-v53 and does NOT precache music tracks
  const swSrc = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  assert.ok(swSrc.includes("const VERSION = 'dcoach-v53'"), 'sw.js must be dcoach-v53');
  assert.ok(!swSrc.includes('/coach/sfx/music/track-'), 'music must not be precached in SHELL');
});

test('DINO-030b: cuesAt — Circuit 3 vòng làm 40s / nghỉ 20s', () => {
  const plan = timerPlan({ block_type: 'circuit', rounds: 3, work_sec: 40, rest_sec: 20 });
  // Tổng = 40+20+40+20+40 = 160s
  const start = cuesAt(plan, -1, 0.1);
  assert.ok(start.some((c) => c.type === 'go' && c.sound === 'timer-whistle'));
  assert.ok(start.some((c) => c.type === 'voice' && c.voice === 'bat-dau'));

  const s10 = cuesAt(plan, 29.8, 30.1);
  assert.ok(s10.some((c) => c.type === 'tick'));
  assert.ok(s10.some((c) => c.voice === 'con-muoi-giay'));

  const cd = cuesAt(plan, 36.8, 39.2);
  assert.deepEqual(cd.filter((c) => c.type.startsWith('beep')).map((c) => c.type), ['beep3', 'beep2', 'beep1']);

  const toRest = cuesAt(plan, 39.8, 40.2);
  assert.ok(toRest.some((c) => c.type === 'beep0' && c.sound === 'timer-beep-hi'));
  assert.ok(toRest.some((c) => c.type === 'rest' && c.sound === 'timer-bell'));
  assert.ok(toRest.some((c) => c.voice === 'nghi'));

  const r2 = cuesAt(plan, 59.8, 60.2);
  assert.ok(r2.some((c) => c.type === 'go'));
  assert.ok(r2.some((c) => c.voice === 'vong-2'));

  const half = cuesAt(plan, 79.8, 80.2);
  assert.ok(half.some((c) => c.voice === 'nua-chang-roi'));

  const lastRound = cuesAt(plan, 119.8, 120.2);
  assert.ok(lastRound.some((c) => c.type === 'go'));
  assert.ok(lastRound.some((c) => c.voice === 'vong-cuoi'));

  const fin = cuesAt(plan, 159.8, 160.1);
  assert.ok(fin.some((c) => c.type === 'beep0'));
  assert.ok(fin.some((c) => c.voice === 'hoan-thanh'));
  assert.ok(!fin.some((c) => c.type === 'tick'));
});

test('DINO-030b: cuesAt — EMOM, AMRAP đếm lên & Timed Run', () => {
  // EMOM 3 phút
  const emom = timerPlan({ block_type: 'emom', time_cap_sec: 180 });
  assert.ok(cuesAt(emom, 59.8, 60.1).some((c) => c.voice === 'vong-2'));
  assert.ok(cuesAt(emom, 89.8, 90.1).some((c) => c.voice === 'nua-chang-roi'));
  assert.ok(cuesAt(emom, 119.8, 120.1).some((c) => c.voice === 'vong-cuoi'));

  // AMRAP đếm lên (với cap 600s và không cap)
  const amrapUp = { segments: [], countUp: true, cap: 600 };
  assert.ok(cuesAt(amrapUp, -1, 0.2).some((c) => c.voice === 'bat-dau'));
  assert.ok(cuesAt(amrapUp, 299.8, 300.2).some((c) => c.voice === 'nua-chang-roi'));
  assert.ok(cuesAt(amrapUp, 589.8, 590.2).some((c) => c.voice === 'con-muoi-giay'));
  assert.deepEqual(cuesAt(amrapUp, 596.8, 599.2).filter((c) => c.type.startsWith('beep')).map((c) => c.type), ['beep3', 'beep2', 'beep1']);
  assert.ok(cuesAt(amrapUp, 599.8, 600.1).some((c) => c.voice === 'hoan-thanh'));

  const amrapOpen = { segments: [], countUp: true, cap: null };
  assert.equal(cuesAt(amrapOpen, 0.8, 3.2).filter((c) => c.type === 'tick').length, 3);

  // Timed run 20 phút
  const runPlan = timerPlan({ block_type: 'run', items: [{ duration_sec: 1200 }] });
  assert.equal(runPlan.countUp, true);
  assert.equal(runPlan.cap, 1200);
  assert.ok(cuesAt(runPlan, 599.8, 600.2).some((c) => c.voice === 'nua-chang-roi'));
  assert.ok(cuesAt(runPlan, 1199.8, 1200.2).some((c) => c.voice === 'hoan-thanh'));
});
