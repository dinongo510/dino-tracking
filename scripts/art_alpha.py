#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
scripts/art_alpha.py
Tách nền bộ hình nghệ thuật DINOMET (coach/img/art/**):
- Với mỗi webp: alpha = max(R,G,B) (chuẩn hóa, ngưỡng đen < 12 -> trong suốt hoàn toàn)
- Màu = RGB / alpha (un-premultiply) để giữ trọn vẹn quầng sáng neon khi hiển thị trên mọi nền (sáng/tối)
- Xuất webp có kênh alpha
- Cập nhật docs/dino-coach/art_preview.png
"""

import os, glob
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ART_DIR = os.path.join(ROOT, 'coach', 'img', 'art')

def process_file(path):
    im = Image.open(path).convert('RGB')
    arr = np.array(im, dtype=np.float32)
    R, G, B = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    M = np.maximum(np.maximum(R, G), B)

    # Ngưỡng đen < 12 -> trong suốt hoàn toàn
    mask = M >= 12
    alpha = np.zeros_like(M)
    # Chuẩn hóa alpha mượt từ ngưỡng 12 đến 255
    alpha[mask] = (M[mask] - 12.0) / (255.0 - 12.0)

    out_rgb = np.zeros_like(arr)
    # Un-premultiply để giữ nguyên màu gốc quầng neon
    out_rgb[mask, 0] = np.clip(np.round(R[mask] * 255.0 / M[mask]), 0, 255)
    out_rgb[mask, 1] = np.clip(np.round(G[mask] * 255.0 / M[mask]), 0, 255)
    out_rgb[mask, 2] = np.clip(np.round(B[mask] * 255.0 / M[mask]), 0, 255)

    out_a = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    rgba = np.dstack([out_rgb.astype(np.uint8), out_a])
    
    out_img = Image.fromarray(rgba, 'RGBA')
    out_img.save(path, 'WEBP', quality=90)

def generate_preview():
    webp_files = sorted(glob.glob(os.path.join(ART_DIR, '**', '*.webp'), recursive=True))
    if not webp_files:
        return
    
    cols = 8
    rows = (len(webp_files) + cols - 1) // cols
    cell_w, cell_h = 160, 160
    
    # Tạo preview trên nền kẻ ca-rô thể hiện độ trong suốt
    preview = Image.new('RGBA', (cols * cell_w, rows * cell_h), (20, 20, 24, 255))
    
    # Vẽ ca-rô
    from PIL import ImageDraw
    draw = ImageDraw.Draw(preview)
    check_sz = 16
    for y in range(0, rows * cell_h, check_sz):
        for x in range(0, cols * cell_w, check_sz):
            if ((x // check_sz) + (y // check_sz)) % 2 == 0:
                draw.rectangle([x, y, x + check_sz, y + check_sz], fill=(28, 28, 34, 255))

    for idx, f in enumerate(webp_files):
        r = idx // cols
        c = idx % cols
        x = c * cell_w + 10
        y = r * cell_h + 10
        thumb = Image.open(f).convert('RGBA').resize((140, 140), Image.Resampling.LANCZOS)
        preview.paste(thumb, (x, y), thumb)

    out_path = os.path.join(ROOT, 'docs', 'dino-coach', 'art_preview.png')
    preview.save(out_path, 'PNG')
    print(f"  ✓ Đã cập nhật {out_path}")

def main():
    webp_files = sorted(glob.glob(os.path.join(ART_DIR, '**', '*.webp'), recursive=True))
    print(f"Bắt đầu tách nền {len(webp_files)} hình webp trong coach/img/art/...")
    
    for f in webp_files:
        process_file(f)
        rel = os.path.relpath(f, ROOT)
        print(f"  ✓ {rel}")
        
    generate_preview()
    print("✓ Hoàn tất tách nền toàn bộ hình nghệ thuật!")

if __name__ == '__main__':
    main()
