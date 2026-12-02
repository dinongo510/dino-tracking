import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VOICE_KEY, voiceOn, setVoice, canSpeak, pickViVoice, speak,
} from '../../coach/js/lib/voice.js';
import {
  hasBlockTimer, timerStations, timerPlan,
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

test('voice.js respects soundOn, dcoach_voice, picks vi-VN voice, and falls back to sfx', () => {
  const store = makeStore();
  assert.equal(voiceOn(store), true);
  setVoice(false, store);
  assert.equal(store.getItem(VOICE_KEY), 'off');
  assert.equal(voiceOn(store), false);
  assert.equal(canSpeak({ soundEnabled: false, voiceEnabled: true }), false);
  assert.equal(canSpeak({ soundEnabled: true, voiceEnabled: false }), false);
  assert.equal(canSpeak({ soundEnabled: true, voiceEnabled: true }), true);

  const vi = pickViVoice([{ lang: 'en-US', name: 'Sam' }, { lang: 'vi-VN', name: 'An' }]);
  assert.equal(vi.name, 'An');
  assert.equal(pickViVoice([{ lang: 'en-US' }]), null);

  let beepCount = 0;
  const muted = speak('Bắt đầu', { soundEnabled: false, voiceEnabled: true, sfxFallback: () => { beepCount++; } });
  assert.equal(muted.spoken, false);
  assert.equal(beepCount, 0);

  // Fallback to sfx when no vi-VN voice exists
  const fb = speak('Bắt đầu', {
    soundEnabled: true,
    voiceEnabled: true,
    synth: { getVoices: () => [{ lang: 'en-US' }], speak: () => {}, cancel: () => {} },
    UtteranceCtor: class { constructor(t) { this.text = t; } },
    sfxFallback: () => { beepCount++; },
  });
  assert.deepEqual(fb, { spoken: true, mode: 'sfx' });
  assert.equal(beepCount, 1);

  // Uses speechSynthesis when vi-VN exists
  let spokenText = '';
  const okSpeech = speak('Còn mười giây', {
    soundEnabled: true,
    voiceEnabled: true,
    synth: {
      getVoices: () => [{ lang: 'vi-VN', name: 'Linh' }],
      speak: (u) => { spokenText = u.text; },
      cancel: () => {},
    },
    UtteranceCtor: class { constructor(t) { this.text = t; } },
    sfxFallback: () => { beepCount++; },
  });
  assert.equal(okSpeech.mode, 'speech');
  assert.equal(spokenText, 'Còn mười giây');
  assert.equal(beepCount, 1);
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
