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

test('DINO-030b / fix: bản đồ âm thanh đầy đủ, không còn timer-tick, có tiep-tuc, sw dcoach-v54', () => {
  const sfxDir = path.join(ROOT, 'coach/sfx');
  const eqKeys = [...TONNAGE_MILESTONES, ...DISTANCE_MILESTONES].map((m) => m.key);
  const groupKeys = Object.keys(GROUPS);
  for (const k of eqKeys) assert.ok(eqSound(k)?.startsWith('eq-'), `missing eq sound for ${k}`);
  for (const g of groupKeys) assert.ok(groupSound(g)?.startsWith('badge-'), `missing badge sound for ${g}`);
  for (const t of TIERS) assert.ok(tierSound(t.level)?.startsWith('tier-'), `missing tier sound for ${t.level}`);

  const union = [...Object.values(EQ_SOUND), ...Object.values(GROUP_SOUND), ...Object.values(TIER_SOUND)];
  assert.equal(new Set(union).size, union.length, 'Mỗi sự kiện phải dùng file âm thanh riêng');
  assert.equal(SFX_FILES.includes('timer-tick'), false, 'timer-tick removed');
  assert.equal(fs.existsSync(path.join(sfxDir, 'timer-tick.mp3')), false, 'timer-tick.mp3 removed from disk');
  assert.ok(VOICE_FILES.includes('tiep-tuc'));

  for (const f of SFX_FILES) assert.ok(fs.existsSync(path.join(sfxDir, `${f}.mp3`)), `${f}.mp3 missing`);
  for (const v of VOICE_FILES) assert.ok(fs.existsSync(path.join(sfxDir, 'voice', `${v}.mp3`)), `voice/${v}.mp3 missing`);
  for (const m of MUSIC_TRACKS) assert.ok(fs.existsSync(path.join(ROOT, m.replace(/^\//, ''))), `${m} missing`);
  assert.ok(fs.existsSync(path.join(sfxDir, 'CREDITS.md')), 'CREDITS.md missing');

  const swSrc = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const mVer = swSrc.match(/const VERSION = 'dcoach-v(\d+)'/);
  assert.ok(mVer && Number(mVer[1]) >= 54, 'sw.js must be >= dcoach-v54');
  assert.ok(!swSrc.includes('/coach/sfx/music/track-'), 'music must not be precached in SHELL');
});

test('DINO-030b fix: cuesAt pre-roll start và resume sinh đúng 3-2-1-0', () => {
  const startRoll = { preRoll: 'start' };
  const s3 = cuesAt(startRoll, -1, 0.05);
  const s2 = cuesAt(startRoll, 0.9, 1.05);
  const s1 = cuesAt(startRoll, 1.9, 2.05);
  const s0 = cuesAt(startRoll, 2.9, 3.05);
  assert.deepEqual(s3.map((c) => c.type), ['beep3']);
  assert.deepEqual(s2.map((c) => c.type), ['beep2']);
  assert.deepEqual(s1.map((c) => c.type), ['beep1']);
  assert.deepEqual(s0.map((c) => c.type), ['beep0', 'go', 'voice']);
  assert.equal(s0[2].voice, 'bat-dau');

  const resumeRoll = { preRoll: 'resume' };
  const rAll = cuesAt(resumeRoll, -1, 3.05);
  assert.deepEqual(rAll.map((c) => c.type), ['beep3', 'beep2', 'beep1', 'beep0', 'voice']);
  assert.equal(rAll[4].voice, 'tiep-tuc');
  assert.equal(rAll.some((c) => c.type === 'go'), false, 'Resume pre-roll has no whistle');
});

test('DINO-030b fix: cuesAt không còn tick ở mọi chế độ và giữ đúng 3 giây cuối mỗi chặng', () => {
  const plan = timerPlan({ block_type: 'circuit', rounds: 3, work_sec: 40, rest_sec: 20 });
  const wholeCircuit = cuesAt(plan, -1, 160.1);
  assert.equal(wholeCircuit.some((c) => c.type === 'tick'), false, 'no tick cue in circuit');
  const cd = cuesAt(plan, 36.8, 39.2);
  assert.deepEqual(cd.map((c) => c.type), ['beep3', 'beep2', 'beep1']);
  const toRest = cuesAt(plan, 39.8, 40.2);
  assert.ok(toRest.some((c) => c.type === 'beep0' && c.sound === 'timer-beep-hi'));
  assert.ok(toRest.some((c) => c.type === 'rest' && c.sound === 'timer-bell'));
  assert.ok(toRest.some((c) => c.voice === 'nghi'));

  const emom = timerPlan({ block_type: 'emom', time_cap_sec: 180 });
  assert.equal(cuesAt(emom, -1, 180.1).some((c) => c.type === 'tick'), false, 'no tick cue in emom');
  assert.ok(cuesAt(emom, 59.8, 60.1).some((c) => c.voice === 'vong-2'));

  const amrapUp = { segments: [], countUp: true, cap: 600 };
  assert.equal(cuesAt(amrapUp, -1, 600.1).some((c) => c.type === 'tick'), false, 'no tick cue in amrap');
  assert.deepEqual(cuesAt(amrapUp, 596.8, 599.2).map((c) => c.type), ['beep3', 'beep2', 'beep1']);

  const runPlan = timerPlan({ block_type: 'run', items: [{ duration_sec: 1200 }] });
  assert.equal(cuesAt(runPlan, -1, 1200.1).some((c) => c.type === 'tick'), false, 'no tick cue in timed run');
  assert.ok(cuesAt(runPlan, 1199.8, 1200.2).some((c) => c.voice === 'hoan-thanh'));
});
