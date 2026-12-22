// DINO-074 — hình cơ thể mới: dữ liệu, mức sáng theo buổi, màu, file ảnh & SW
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { BODY_PATHS } from '../../coach/js/lib/bodyPaths.js';
import { MUSCLE_INFO } from '../../coach/js/lib/bodymap.js';
import { sessionMuscleLevels, hiddenTrainedMuscles, levelsFromSets, buildRamp, bodyFigureHtml, muscleThumbHtml } from '../../coach/js/lib/bodyFigure.js';

const ex = new Map([
  ['rdl', { id: 'rdl', name_en: 'RDL', primary_muscles: ['hamstrings'] }],
  ['row', { id: 'row', name_en: 'Row', primary_muscles: ['lats'] }],
  ['sq', { id: 'sq', name_en: 'Squat', primary_muscles: ['quadriceps'] }],
  ['x', { id: 'x', name_en: 'Zzz', primary_muscles: [] }],
]);

test('đủ 4 hình, slug khớp MUSCLE_INFO, có ảnh + giấy phép, có trong SW', () => {
  const sw = readFileSync('coach/sw.js', 'utf8');
  assert.deepEqual(Object.keys(BODY_PATHS).sort(), ['female-back', 'female-front', 'male-back', 'male-front']);
  for (const [k, p] of Object.entries(BODY_PATHS)) {
    assert.equal(Object.keys(p).length, 9, k);
    for (const m of Object.keys(p)) assert.ok(MUSCLE_INFO[m], m);
    const f = `coach/img/body/${k}.webp`;
    assert.ok(existsSync(f) && statSync(f).size < 90 * 1024, f);
    assert.ok(sw.includes(`/${f}`));
  }
  assert.match(readFileSync('coach/img/body/LICENSE.txt', 'utf8'), /MIT License/);
});

test('mức sáng theo buổi và chọn mặt trước / sau', () => {
  const b = sessionMuscleLevels([{ exercise_id: 'rdl', sets: 4 }, { exercise_id: 'row', sets: 2 }], ex);
  assert.equal(b.side, 'back');
  assert.equal(b.levels.hamstring, 3);
  assert.equal(b.levels['upper-back'], 2);
  assert.equal(sessionMuscleLevels([{ exercise_id: 'sq', sets: 3 }], ex).side, 'front');
  assert.equal(sessionMuscleLevels([{ exercise_id: 'x', sets: 3 }], ex), null);
  assert.equal(sessionMuscleLevels([], ex), null);
});

test('cơ không có trên hình vẫn hiện thành nút', () => {
  const h = hiddenTrainedMuscles({ adductor: { sets: 4 }, chest: { sets: 9 }, abductors: { sets: 0 } }, 'female');
  assert.deepEqual(h.map((m) => m.slug), ['adductor']);
});

test('4 mức theo số hiệp giữ như cũ; mức cao sáng hơn mức thấp ở cả 2 chế độ', () => {
  assert.deepEqual(levelsFromSets({ chest: { sets: 5 }, abs: { sets: 10 }, biceps: { sets: 11 } }), { chest: 1, abs: 2, biceps: 3 });
  const red = (l, o) => { const r = buildRamp(l, o); return r[150 * 3] - r[150 * 3 + 1]; };
  for (const light of [false, true]) assert.ok(red(3, { light }) > red(1, { light }) && red(1, { light }) > red(0, { light }));
  assert.match(bodyFigureHtml({ interactive: true, levels: { chest: 2 } }), /m-lvl-2" data-muscle="chest"/);
});

test('DINO-075: bản tin trên điện thoại không nhắc lại khách đã có ở thẻ Cần chú ý', async () => {
  const { buildMorningBrief, morningBriefHtml } = await import('../../coach/js/lib/brief.js');
  const o = {
    now: new Date('2026-12-22T01:30:00Z'), clients: [{ id: 'a', full_name: 'An', status: 'active' }],
    groups: [{ clientId: 'a', clientName: 'An', level: 'high', topItem: { label: 'Đau gối' } }],
  };
  assert.match(buildMorningBrief(o).lines[0].text, /cần xử lý ngay/);
  const phone = buildMorningBrief({ ...o, attentionBelow: true });
  assert.equal(phone.lines.length, 0);
  assert.match(phone.headline, /1 việc gấp/);
  const html = morningBriefHtml(phone);
  assert.doesNotMatch(html, /đúng nhịp|briefToggle/);
});

test('DINO-076: ô cơ cho bài chưa có ảnh, chọn đúng mặt; bài không rõ cơ thì để chữ', () => {
  assert.match(muscleThumbHtml(ex.get('rdl')), /data-bf-side="back"/);
  assert.match(muscleThumbHtml(ex.get('sq')), /data-bf-side="front"/);
  assert.equal(muscleThumbHtml(ex.get('x')), '');
});
