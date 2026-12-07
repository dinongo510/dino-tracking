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
