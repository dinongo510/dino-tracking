import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VOICE_KEY, FS_COUNT_KEY, FS_MUSIC_KEY, voiceOn, setVoice, fsCountOn, setFsCount, fsMusicOn, setFsMusic, canSpeak, resolveVoiceClip, speak,
} from '../../coach/js/lib/voice.js';
import {
  hasBlockTimer, timerStations, timerPlan, cuesAt,
  createTimerState, elapsedSecAt, pauseTimerState, resumeTimerState, timerSnapshot,
} from '../../coach/js/lib/sessionLog.js';
import {
  ONBOARD_KEY, shouldShowOnboarding, markOnboarded,
} from '../../coach/js/views/client/onboarding.js';

function makeStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('voice.js respects soundOn & dcoach_fs_* toggles and resolves pre-recorded clips without speechSynthesis', () => {
  const store = makeStore();
  assert.equal(voiceOn(store), true);
  assert.equal(fsCountOn(store), true);
  assert.equal(fsMusicOn(store), true);
  setVoice(false, store);
  setFsCount(false, store);
  setFsMusic(false, store);
  assert.equal(store.getItem(VOICE_KEY), 'off');
  assert.equal(store.getItem(FS_COUNT_KEY), 'off');
  assert.equal(store.getItem(FS_MUSIC_KEY), 'off');
  assert.equal(voiceOn(store), false);
  // Migrates legacy dcoach_fs_tick='off' cleanly when dcoach_fs_count is unset
  assert.equal(fsCountOn(makeStore({ dcoach_fs_tick: 'off' })), false);
  assert.equal(canSpeak({ soundEnabled: false, voiceEnabled: true }), false);
  assert.equal(canSpeak({ soundEnabled: true, voiceEnabled: false }), false);
  assert.equal(canSpeak({ soundEnabled: true, voiceEnabled: true }), true);

  assert.equal(resolveVoiceClip('Bắt đầu'), 'bat-dau');
  assert.equal(resolveVoiceClip('Tiếp tục'), 'tiep-tuc');
  assert.equal(resolveVoiceClip('Đổi trạm: Sled Push'), 'doi-tram');
  assert.equal(resolveVoiceClip('Vòng 12'), 'vong-12');
  assert.equal(resolveVoiceClip('vong-cuoi'), 'vong-cuoi');

  let played = [];
  const muted = speak('Bắt đầu', { soundEnabled: false, voiceEnabled: true, playClip: (c) => played.push(c) });
  assert.equal(muted.spoken, false);
  assert.equal(played.length, 0);

  const okClip = speak('Còn mười giây', {
    soundEnabled: true,
    voiceEnabled: true,
    playClip: (c) => played.push(c),
  });
  assert.deepEqual(okClip, { spoken: true, mode: 'clip', clip: 'con-muoi-giay' });
  assert.deepEqual(played, ['con-muoi-giay']);
});

test('sessionLog timestamp timer & HYROX stations work without interval drift', () => {
  assert.equal(hasBlockTimer({ block_type: 'straight' }), false);
  assert.equal(hasBlockTimer({ block_type: 'emom' }), true);
  assert.equal(hasBlockTimer({ block_type: 'hyrox' }), true);
  assert.equal(hasBlockTimer({ block_type: 'run', items: [] }), false);
  assert.equal(hasBlockTimer({ block_type: 'run', items: [{ duration_sec: 1200 }] }), true);

  const hyrox = {
    block_type: 'hyrox',
    rounds: 2,
    work_sec: 60,
    rest_sec: 30,
    items: [
      { id: 'i1', exercise_id: 'e1' },
      { id: 'i2', exercise_id: 'e2' },
    ],
  };
  const exMap = new Map([
    ['e1', { name_en: 'SkiErg', name_vi: 'Kéo SkiErg' }],
    ['e2', { name_en: 'Sled Push', name_vi: 'Đẩy xe tạ' }],
  ]);
  const stations = timerStations(hyrox, exMap);
  assert.equal(stations.length, 4);
  assert.equal(stations[0].nameEn, 'SkiErg');
  assert.equal(stations[1].nameEn, 'Sled Push');

  const plan = timerPlan(hyrox);
  let st = createTimerState();
  st = resumeTimerState(st, 1000);
  assert.equal(elapsedSecAt(st, 6000), 5);
  st = pauseTimerState(st, 6000);
  assert.equal(elapsedSecAt(st, 99000), 5);
  st = resumeTimerState(st, 100000);
  const snap = timerSnapshot(plan, st, 156000); // 5 + 56 = 61s -> inside NGHỈ (round 1)
  assert.equal(snap.label, 'NGHỈ');
  assert.equal(snap.finished, false);
});

test('onboarding shows only for first-time clients', () => {
  const store = makeStore();
  assert.equal(shouldShowOnboarding({ role: 'coach', store }), false);
  assert.equal(shouldShowOnboarding({ role: 'client', store }), true);
  markOnboarded(store);
  assert.equal(store.getItem(ONBOARD_KEY), '1');
  assert.equal(shouldShowOnboarding({ role: 'client', store }), false);
});
