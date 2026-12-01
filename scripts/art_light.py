"""Tạo bản hình cho chế độ Sáng (DINO-022c, chỉnh ở 022d cho nét gọn, không lem).
Hình gốc: nét neon trên nền trong suốt. Bản Sáng: chỉ giữ LÕI nét (trừ quầng sáng), tô đỏ đậm → cam.
Chạy: python scripts/art_light.py coach/img/art
"""
import sys, glob, os
import numpy as np
from PIL import Image, ImageFilter

RED = np.array([168, 14, 30], float)     # #A80E1E
ORANGE = np.array([214, 70, 16], float)  # #D64610
LO, HI, DARK = 0.12, 0.45, 0.15

def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def convert(src, dst):
    im = np.asarray(Image.open(src).convert('RGBA')).astype(float)
    rgb, a = im[..., :3], im[..., 3] / 255.0
    vis = rgb * a[..., None]                                   # màu thấy được trên nền đen
    v = vis.max(axis=2) / 255.0                                # độ sáng nét
    halo = np.asarray(Image.fromarray((v * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(float) / 255.0
    core = np.clip(v - 0.55 * halo, 0, 1) / 0.6                # trừ quầng sáng → còn lõi nét
    alpha = smoothstep(LO, HI, core)
    t = np.clip(vis[..., 1] / (vis[..., 0] + 1) * 1.6, 0, 1)[..., None]   # vùng cam → cam, vùng đỏ → đỏ
    col = (RED * (1 - t) + ORANGE * t) * (1 - DARK * np.clip(core, 0, 1)[..., None])
    out = np.dstack([np.clip(col, 0, 255), alpha * 255]).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(dst, 'WEBP', quality=88, method=4)

def main(root):
    n = 0
    for f in sorted(glob.glob(os.path.join(root, '**', '*.webp'), recursive=True)):
        if f.endswith('.light.webp'):
            continue
        convert(f, f[:-5] + '.light.webp'); n += 1
    print('light variants:', n)

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'coach/img/art')
