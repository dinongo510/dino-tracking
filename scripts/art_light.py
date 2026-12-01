"""Tạo bản hình cho chế độ Sáng (DINO-022c).
Hình gốc: nét neon trên nền trong suốt. Bản Sáng: nét đỏ đậm → cam, nét đặc, bỏ quầng sáng.
Chạy: python scripts/art_light.py coach/img/art
"""
import sys, glob, os
import numpy as np
from PIL import Image

RED = np.array([184, 18, 34], float)     # #B81222
ORANGE = np.array([222, 78, 18], float)  # #DE4E12

def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def convert(src, dst):
    im = np.asarray(Image.open(src).convert('RGBA')).astype(float)
    rgb, a = im[..., :3], im[..., 3] / 255.0
    vis = rgb * a[..., None]                      # màu thấy được trên nền đen
    v = vis.max(axis=2) / 255.0                   # độ sáng nét
    alpha = smoothstep(0.10, 0.55, v)             # bỏ quầng mờ, nét đặc
    r, g = vis[..., 0] + 1, vis[..., 1]
    t = np.clip(g / r * 1.6, 0, 1)[..., None]     # vùng cam → cam, vùng đỏ → đỏ
    base = RED * (1 - t) + ORANGE * t
    col = base * (1 - 0.18 * v[..., None])        # lõi sáng nhất → đậm hơn
    out = np.dstack([np.clip(col, 0, 255), alpha * 255]).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(dst, 'WEBP', quality=88, method=6)

def main(root):
    n = 0
    for f in sorted(glob.glob(os.path.join(root, '**', '*.webp'), recursive=True)):
        if f.endswith('.light.webp'):
            continue
        convert(f, f[:-5] + '.light.webp'); n += 1
    print('light variants:', n)

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'coach/img/art')
