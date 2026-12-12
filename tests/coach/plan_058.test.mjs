// DINO-058 — Unit tests cho scheme, tempo (nhịp), áp mẫu tất cả-hoặc-không, huỷ nháp, sinh tuần an toàn & migration 0031/0032
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generateWeek, suggestNextLoad } from '../../coach/js/lib/formulas.js';
import { generateWeeks, templateToTree, treeToTemplate, itemSummary, ruleKey, ruleFromKey, RULE_VI } from '../../coach/js/lib/plan.js';
import { RUNNING_VERSION, RUNNING_SW_VERSION, RUNNING_APP_VERSION } from '../../coach/js/lib/appUpdate.js';

test('DINO-058 §4: generateWeek xử lý type "scheme" theo tuần, giữ giá trị cuối khi vượt số tuần và không deload', () => {
  const base = { sets: 3, reps_min: 12, reps_max: 12, load_kg: 40, target_rpe: 7.5 };
  const rule = {
    type: 'scheme',
    weeks: [[3, 12], [3, 12], [4, 10], [4, 10], [4, 8], [4, 8]],
    upper_kg: 1,
    lower_kg: 2,
  };
  const expected = [
    [1, 3, 12],
    [2, 3, 12],
    [3, 4, 10],
    [4, 4, 10],
    [5, 4, 8],
    [6, 4, 8],
  ];
  for (const [w, s, r] of expected) {
    const out = generateWeek({ base, rule, week: w, totalWeeks: 6, deloadLastWeek: true });
    assert.equal(out.sets, s, `Tuần ${w} phải có ${s} hiệp`);
    assert.equal(out.reps_min, r, `Tuần ${w} phải có reps_min=${r}`);
    assert.equal(out.reps_max, r, `Tuần ${w} phải có reps_max=${r}`);
    assert.equal(out.target_rpe, 7.5, `Tuần ${w} có scheme không giảm RPE khi deload`);
  }
  // Tuần vượt độ dài weeks -> giữ phần tử cuối
  const w8 = generateWeek({ base, rule, week: 8, totalWeeks: 8, deloadLastWeek: true });
  assert.deepEqual([w8.sets, w8.reps_min, w8.reps_max], [4, 8, 8]);
});

test('DINO-058 §4: generateWeeks bỏ qua deload cho bài dùng scheme, vẫn deload bài double', () => {
  const w1 = [
    {
      day_no: 1,
      title: 'Full body A',
      session_type: 'strength',
      blocks: [
        {
          order_no: 1,
          block_type: 'straight',
          label: 'A',
          items: [
            {
              exercise_id: 'sq',
              order_no: 1,
              sets: 3,
              reps_min: 12,
              reps_max: 12,
              target_rpe: 7.5,
              tempo: '2/0/2',
              progression_rule: { type: 'scheme', weeks: [[3, 12], [3, 12], [4, 10], [4, 10], [4, 8], [4, 8]] },
            },
            {
              exercise_id: 'lu',
              order_no: 2,
              sets: 3,
              reps_min: 10,
              reps_max: 10,
              target_rpe: 7,
              progression_rule: { type: 'double', upper_kg: 1, lower_kg: 2 },
            },
          ],
        },
      ],
    },
  ];
  const gen = generateWeeks(w1, 6, { deload: true, phaseStart: '2026-12-14' });
  assert.equal(gen.length, 5);
  const w6 = gen.find((s) => s.week_no === 6);
  const main = w6.blocks[0].items[0];
  const acc = w6.blocks[0].items[1];
  assert.deepEqual([main.sets, main.reps_min, main.reps_max, main.target_rpe, main.tempo], [4, 8, 8, 7.5, '2/0/2']);
  assert.equal(acc.sets, 2); // 3 * 0.6 -> 2 sets deload
  assert.equal(acc.target_rpe, 5);
});

test('DINO-058 §4: suggestNextLoad hỗ trợ progression_rule.type === "scheme" như "double"', () => {
  const item = {
    reps_min: 10,
    reps_max: 10,
    load_kg: 20,
    progression_rule: { type: 'scheme', weeks: [[3, 12], [4, 10]], upper_kg: 1, lower_kg: 2 },
  };
  const topLogs = [
    { reps: 10, loadKg: 20, rpe: 7.5 },
    { reps: 10, loadKg: 20, rpe: 8 },
  ];
  assert.equal(suggestNextLoad({ item, logs: topLogs, primaryMuscles: ['quadriceps'] }).loadKg, 22);
  assert.equal(suggestNextLoad({ item, logs: topLogs, primaryMuscles: ['chest'] }).loadKg, 21);

  const defaultIncItem = { reps_min: 8, reps_max: 8, load_kg: 50, progression_rule: { type: 'scheme', weeks: [[4, 8]] } };
  const top8 = [{ reps: 8, loadKg: 50, rpe: 7 }, { reps: 8, loadKg: 50, rpe: 7.5 }];
  assert.equal(suggestNextLoad({ item: defaultIncItem, logs: top8, primaryMuscles: ['quadriceps'] }).loadKg, 55);
  assert.equal(suggestNextLoad({ item: defaultIncItem, logs: top8, primaryMuscles: ['chest'] }).loadKg, 52.5);
});

test('DINO-058 §4 & §5: ruleKey / ruleFromKey cho "scheme" và itemSummary hiển thị "nhịp" cạnh hiệp × lần', () => {
  assert.equal(RULE_VI.scheme, 'Theo tuần');
  assert.equal(ruleKey({ type: 'scheme', weeks: [[3, 12]] }, 1), 'scheme');
  assert.equal(ruleFromKey('scheme', 1).type, 'scheme');

  const sum = itemSummary({ sets: 3, reps_min: 12, reps_max: 12, tempo: '2/0/2', target_rpe: 7.5, rest_sec: 75 });
  assert.equal(sum, '3 × 12 · nhịp 2/0/2 · RPE 7.5 · nghỉ 1:15');

  const tpl = {
    name: 'NASM 6w',
    weeks: 6,
    sessions: [{
      day: 1,
      title: 'A',
      blocks: [{
        type: 'straight',
        label: 'A',
        items: [{
          exercise: 'Goblet squat',
          tempo: '2/0/2',
          progression_rule: { type: 'scheme', weeks: [[3, 12], [3, 12], [4, 10], [4, 10], [4, 8], [4, 8]] },
        }],
      }],
    }],
  };
  const exMap = new Map([['goblet squat', { id: 'ex1', name_vi: 'Goblet squat' }]]);
  const tree = templateToTree(tpl, exMap, (s) => s.toLowerCase());
  assert.equal(tree.phase.weeks, 6);
  assert.equal(tree.sessions[0].blocks[0].items[0].sets, 3);
  assert.equal(tree.sessions[0].blocks[0].items[0].tempo, '2/0/2');
  const back = treeToTemplate(tree.phase, tree.model, tree.sessions, new Map([['ex1', { id: 'ex1', name_vi: 'Goblet squat' }]]));
  assert.equal(back.sessions[0].blocks[0].items[0].progression_rule.type, 'scheme');
});

test('DINO-058 §1–3: planStore đảm bảo adhoc boolean + rollback + plan.js có nhãn sinh tuần, ghi đè & huỷ nháp', () => {
  const storeSrc = fs.readFileSync('coach/js/lib/planStore.js', 'utf8');
  assert.match(storeSrc, /if \('adhoc' in r\) r\.adhoc = Boolean\(r\.adhoc\)/, 'only() phải ép adhoc thành boolean để không vi phạm NOT NULL ở 0012');
  assert.match(storeSrc, /export async function deleteProgram\(id\)/);
  assert.match(storeSrc, /deleteSessions\(S\.map\(\(s\) => s\.id\)\)/, 'insertSessions phải xoá ngược sessions nếu blocks/items lỗi');

  const fakeSrc = fs.readFileSync('tests/coach/fake_supabase.js', 'utf8');
  assert.match(fakeSrc, /r\.adhoc===null/, 'fake_supabase phải giả lập ràng buộc NOT NULL của sessions.adhoc');

  const planSrc = fs.readFileSync('coach/js/views/coach/plan.js', 'utf8');
  assert.match(planSrc, /Huỷ chương trình nháp/);
  assert.match(planSrc, /Quay lại hồ sơ khách/);
  assert.match(planSrc, /Sinh tuần 2–\$\{phase\.weeks\} từ tuần 1/);
  assert.match(planSrc, /Ghi đè \$\{later\.length\} buổi đã soạn\?/);
  assert.match(planSrc, /Tuần cuối giảm tải \(deload\)/);
  assert.match(planSrc, /deleteProgram\(createdPr\.id\)/);
});

test('DINO-058 §6: migrations 0031, 0032 và đồng bộ phiên bản v84 / dcoach-v84 / 0.52', () => {
  const m31Docs = fs.readFileSync('docs/dino-coach/0031_rdl_and_nasm_template.sql', 'utf8');
  const m31Mig = fs.readFileSync('supabase/migrations/0031_rdl_and_nasm_template.sql', 'utf8');
  assert.equal(m31Mig, m31Docs, '0031 trong migrations phải khớp nguyên văn bản gốc trong docs');

  const m32Mig = fs.readFileSync('supabase/migrations/0032_nasm_template_scheme.sql', 'utf8');
  assert.match(m32Mig, /update public\.program_templates/i);
  assert.match(m32Mig, /"type":"scheme"/);

  const ver = JSON.parse(fs.readFileSync('coach/version.json', 'utf8'));
  assert.ok(Number(ver.version.replace(/^v/, '')) >= 84);
  assert.equal(RUNNING_VERSION, ver.version);
  assert.equal(RUNNING_SW_VERSION, ver.swVersion);
  assert.equal(RUNNING_APP_VERSION, ver.appVersion);

  const sw = fs.readFileSync('coach/sw.js', 'utf8');
  assert.match(sw, new RegExp(`const VERSION = '${ver.swVersion}';`));

  const cl = JSON.parse(fs.readFileSync('coach/changelog.json', 'utf8'));
  const entry84 = cl.find((e) => e.version === 'v84');
  assert.ok(entry84, 'changelog phải giữ mục v84');
  assert.ok(entry84.items.length >= 3 && entry84.items.length <= 5);
  for (const it of entry84.items) {
    assert.ok(it.text.trim().split(/\s+/).length <= 15, `Changelog quá 15 từ: ${it.text}`);
  }
});
