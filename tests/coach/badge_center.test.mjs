// DINO-037c — Kiểm tra căn giữa toàn bộ 144 hình thành tựu (Neon tối, Neon sáng .light, Pixel) + 18 hình nhóm
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

test('DINO-037c: 144 hình thành tựu (48 Neon tối, 48 .light, 48 Pixel) đều căn giữa: lệch tâm <= 3%, chênh lề <= 4%', () => {
  const pyCode = `
import glob, json, os, numpy as np
from PIL import Image
from tools.center_badges import measure_rgba, ALPHA_THRESH_NEON, ALPHA_THRESH_PIXEL

sets = [
    ('neon_dark', sorted(glob.glob('coach/img/art/ach/*-[0-9].webp')), ALPHA_THRESH_NEON),
    ('neon_light', sorted(glob.glob('coach/img/art/ach/*-[0-9].light.webp')), ALPHA_THRESH_NEON),
    ('pixel', sorted(glob.glob('coach/img/ach/pixel/*.webp')), ALPHA_THRESH_PIXEL),
]
out = {'counts': {}, 'bad': [], 'max_off': 0.0, 'max_asym': 0.0}
for kind, files, thresh in sets:
    out['counts'][kind] = len(files)
    for f in files:
        im = Image.open(f).convert('RGBA')
        m = measure_rgba(np.array(im), thresh)
        if not m:
            out['bad'].append({'file': f, 'reason': 'empty'})
            continue
        out['max_off'] = max(out['max_off'], m['off_pct'])
        out['max_asym'] = max(out['max_asym'], m['asym_pct'])
        if m['off_pct'] > 3.0 or m['asym_pct'] > 4.0:
            out['bad'].append({'file': f, 'off': round(m['off_pct'], 2), 'asym': round(m['asym_pct'], 2)})
print(json.dumps(out))
`;
  const pyBin = process.platform === 'win32' ? 'py' : 'python3';
  const raw = execFileSync(pyBin, ['-c', pyCode], { cwd: ROOT, encoding: 'utf-8' });
  const res = JSON.parse(raw.trim());
  assert.equal(res.counts.neon_dark, 48);
  assert.equal(res.counts.neon_light, 48);
  assert.equal(res.counts.pixel, 48);
  assert.deepEqual(res.bad, [], `Có hình lệch tâm > 3% hoặc chênh lề > 4%: ${JSON.stringify(res.bad)}`);
  assert.ok(res.max_off <= 3.0, `max_off=${res.max_off}`);
  assert.ok(res.max_asym <= 4.0, `max_asym=${res.max_asym}`);
});

test('CSS ô huy hiệu giữ object-fit: contain & object-position: center', () => {
  const css = fs.readFileSync(path.join(ROOT, 'coach/css/coach.css'), 'utf-8');
  assert.match(css, /object-fit:\s*contain/);
  assert.match(css, /object-position:\s*center/);
});

test('DINO-037d: bộ Neon tối giữ nguyên độ sáng & quầng sáng (sum_lum và bright_pixels chênh <= 3% so với gốc trước 037c)', () => {
  const pyCode = `
import json, os, numpy as np
from PIL import Image

with open('tests/coach/fixtures/badges_neon_dark_stats.json', encoding='utf-8') as f:
    ref = json.load(f)

bad = []
max_lum_diff = 0.0
max_px_diff = 0.0
for rel, orig in sorted(ref.items()):
    if not os.path.exists(rel):
        bad.append({'file': rel, 'reason': 'missing'})
        continue
    rgba = np.array(Image.open(rel).convert('RGBA'), dtype=np.float64)
    a = rgba[:, :, 3]
    lum = (0.2126 * rgba[:, :, 0] + 0.7152 * rgba[:, :, 1] + 0.0722 * rgba[:, :, 2]) * (a / 255.0)
    sum_lum = float(lum.sum())
    bright_px = int((lum > 12.0).sum())
    lum_diff = abs(sum_lum - orig['sum_lum']) / max(orig['sum_lum'], 1.0) * 100.0
    px_diff = abs(bright_px - orig['bright_pixels']) / max(orig['bright_pixels'], 1) * 100.0
    max_lum_diff = max(max_lum_diff, lum_diff)
    max_px_diff = max(max_px_diff, px_diff)
    if lum_diff > 3.0 or px_diff > 3.0:
        bad.append({'file': rel, 'lum_diff': round(lum_diff, 3), 'px_diff': round(px_diff, 3)})

print(json.dumps({'count': len(ref), 'bad': bad, 'max_lum_diff': round(max_lum_diff, 3), 'max_px_diff': round(max_px_diff, 3)}))
`;
  const pyBin = process.platform === 'win32' ? 'py' : 'python3';
  const raw = execFileSync(pyBin, ['-c', pyCode], { cwd: ROOT, encoding: 'utf-8' });
  const res = JSON.parse(raw.trim());
  assert.equal(res.count, 57);
  assert.deepEqual(res.bad, [], `Phát hiện hình Neon tối mất glow > 3%: ${JSON.stringify(res.bad)}`);
  assert.ok(res.max_lum_diff <= 3.0, `max_lum_diff=${res.max_lum_diff}%`);
  assert.ok(res.max_px_diff <= 3.0, `max_px_diff=${res.max_px_diff}%`);
});
