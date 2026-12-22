// DINO-073 — Bản tin hôm nay, xu hướng biểu đồ, xem nhanh khách, chạm biểu đồ
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMorningBrief, greetingVi, morningBriefHtml } from '../../coach/js/lib/brief.js';
import { linearFit, weightTrendEwma, weightRateVerdict, e1rmTrend, exercise1rmTrendSvg } from '../../coach/js/lib/charts.js';
import { nearestDot } from '../../coach/js/lib/chartTap.js';

const NOW = new Date('2026-12-22T01:00:00Z'); // 08:00 VN, thứ Ba
const clients = [{ id: 'a', full_name: 'Hoàng Phương', status: 'active' }, { id: 'b', full_name: 'Khách A', status: 'active' }];

test('greetingVi theo giờ Việt Nam', () => {
  assert.equal(greetingVi(new Date('2026-12-22T01:00:00Z')), 'Chào buổi sáng');
  assert.equal(greetingVi(new Date('2026-12-22T12:00:00Z')), 'Chào buổi tối');
});

test('buildMorningBrief: việc gấp lên đầu, có nút đúng chỗ', () => {
  const b = buildMorningBrief({
    now: NOW, coachName: 'Ngô Đức Anh', clients,
    groups: [{ clientId: 'a', clientName: 'Hoàng Phương', level: 'high', topItem: { label: 'Báo đau', rule: 'pain' } },
      { clientId: 'b', clientName: 'Khách A', level: 'low', topItem: { label: 'Ăn uống thiếu', rule: 'low_eat' } }],
    sessions: [{ id: 's1', client_id: 'a', scheduled_on: '2026-12-22', adhoc: false }, { id: 's2', client_id: 'b', scheduled_on: '2026-12-22', adhoc: false }],
    feedback: [{ session_id: 's2', completed: true }],
    unreadMsgs: 2, liftByClient: { a: { name: 'Goblet squat', delta: 2.5 } },
  });
  assert.equal(b.greeting, 'Chào buổi sáng, Anh');
  assert.equal(b.lines[0].tone, 'bad');
  assert.match(b.lines[0].text, /Phương \(báo đau\)/);
  assert.equal(b.lines[0].href, '#/coach/client/a');
  assert.ok(b.lines.some((l) => /2 tin chưa đọc/.test(l.text) && l.href === '#/coach/inbox'));
  assert.ok(b.lines.some((l) => /2 buổi theo lịch.*đã xong 1/.test(l.text)));
  assert.ok(b.lines.length <= 4);
  assert.match(b.headline, /1 việc gấp/);
  const html = morningBriefHtml(b);
  assert.ok(html.includes('id="morningBrief"') && html.includes('brief-cta'));
  assert.ok(!html.includes('<dialog'));
});

test('buildMorningBrief: ngày yên ổn', () => {
  const b = buildMorningBrief({ now: NOW, clients });
  assert.equal(b.allClear, true);
  assert.match(b.headline, /yên ổn/);
});

test('linearFit + weightTrendEwma + verdict', () => {
  const f = linearFit([{ x: '2026-12-01', y: 60 }, { x: '2026-12-08', y: 59 }]);
  assert.ok(Math.abs(f.slopePerDay * 7 + 1) < 1e-9);
  const ms = [];
  for (let i = 0; i < 28; i += 2) ms.push({ measured_on: `2026-11-${String(i + 1).padStart(2, '0')}`, weight_kg: 60 - i * 0.07 + (i % 4 ? 0.4 : -0.4) });
  const t = weightTrendEwma(ms);
  assert.ok(t.points.length === ms.length && t.ratePerWeek < 0);
  assert.equal(weightRateVerdict(-0.35, 53, 'fat_loss').tone, 'ok');
  assert.equal(weightRateVerdict(-0.8, 53, 'fat_loss').tone, 'warn');
  assert.equal(weightRateVerdict(0.3, 53, 'fat_loss').tone, 'warn');
  assert.equal(weightRateVerdict(null, 53, 'fat_loss'), null);
});

test('e1rmTrend: tăng → mốc kế tiếp + số tuần; svg có đường xu hướng', () => {
  const pts = [['2026-11-01', 50], ['2026-11-08', 51], ['2026-11-15', 52.5], ['2026-11-22', 53]].map(([x, y]) => ({ x, y, loadKg: 40, reps: 8 }));
  const series = { points: pts, latest: 53, prPoint: pts[3] };
  const tr = e1rmTrend(series, { today: '2026-11-23' });
  assert.ok(tr.perWeek > 0.9 && tr.perWeek < 1.2);
  assert.equal(tr.milestone, 55);
  assert.ok(tr.etaWeeks >= 1 && tr.etaWeeks <= 3);
  const svg = exercise1rmTrendSvg({ exerciseName: 'Goblet squat', series, trend: tr });
  assert.ok(svg.includes('trend-ln') && svg.includes('trend-ln--proj') && svg.includes('Mốc 55 kg'));
  assert.equal(e1rmTrend({ points: pts.slice(0, 2) }), null);
});

test('nearestDot chọn chấm gần nhất theo x', () => {
  assert.equal(nearestDot([{ cx: 10 }, { cx: 50 }, { cx: 90 }], 61).cx, 50);
  assert.equal(nearestDot([], 5), null);
});
