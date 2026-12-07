"""DINO-037c — Căn giữa toàn bộ hình thành tựu (Neon tối, Neon sáng .light, Pixel).
Chạy từ gốc repo: py tools/center_badges.py [--dry-run] [--sheet docs/dino-coach/reports/037c_shots/badges_before_after.png]
"""
import argparse
import glob
import json
import os
import sys
import numpy as np
from PIL import Image, ImageDraw

ALPHA_THRESH_NEON = 18
ALPHA_THRESH_PIXEL = 128


def measure_rgba(rgba: np.ndarray, thresh: int = 18):
    h, w = rgba.shape[:2]
    a = rgba[:, :, 3]
    ys, xs = np.where(a > thresh)
    if len(ys) == 0:
        return None
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    cx = (x0 + x1) / 2.0 / w
    cy = (y0 + y1) / 2.0 / h
    left_m = x0 / w * 100.0
    right_m = (w - 1 - x1) / w * 100.0
    top_m = y0 / h * 100.0
    bot_m = (h - 1 - y1) / h * 100.0
    off_pct = max(abs(cx - 0.5), abs(cy - 0.5)) * 100.0
    asym_pct = max(abs(left_m - right_m), abs(top_m - bot_m))
    return {
        'bbox': (x0, y0, x1, y1),
        'off_pct': off_pct,
        'asym_pct': asym_pct,
        'margins': (left_m, top_m, right_m, bot_m),
        'cx': cx,
        'cy': cy,
    }


def center_neon(im: Image.Image, target_margin_ratio: float = 0.08) -> Image.Image:
    im = im.convert('RGBA')
    w, h = im.size
    rgba = np.array(im)
    m = measure_rgba(rgba, ALPHA_THRESH_NEON)
    if not m:
        return im
    x0, y0, x1, y1 = m['bbox']
    # Giữ thêm 2px viền hào quang mềm nếu nằm trong ảnh gốc mà không phá đối xứng
    crop = im.crop((x0, y0, x1 + 1, y1 + 1))
    cw, ch = crop.size
    pad = int(round(w * target_margin_ratio))
    max_inner = max(16, w - 2 * pad)
    scale = min(1.0, max_inner / max(cw, ch))
    if scale < 1.0:
        nw = max(1, int(round(cw * scale)))
        nh = max(1, int(round(ch * scale)))
        crop = crop.resize((nw, nh), Image.Resampling.LANCZOS)
        m2 = measure_rgba(np.array(crop), ALPHA_THRESH_NEON)
        if m2:
            rx0, ry0, rx1, ry1 = m2['bbox']
            crop = crop.crop((rx0, ry0, rx1 + 1, ry1 + 1))
    nw, nh = crop.size
    canvas = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    px = (w - nw) // 2
    py = (h - nh) // 2
    canvas.paste(crop, (px, py), crop)
    return canvas


def center_pixel(im: Image.Image, block: int = 8) -> Image.Image:
    im = im.convert('RGBA')
    w, h = im.size
    gw_full = max(8, w // block)
    gh_full = max(8, h // block)
    # Lấy đại diện ở tâm mỗi khối pixel 8x8 để không lệch lưới
    rgba = np.array(im)
    grid_rgba = rgba[block // 2::block, block // 2::block][:gh_full, :gw_full]
    a = grid_rgba[:, :, 3]
    ys, xs = np.where(a > ALPHA_THRESH_PIXEL)
    if len(ys) == 0:
        return im
    gx0, gx1 = int(xs.min()), int(xs.max())
    gy0, gy1 = int(ys.min()), int(ys.max())
    cw = gx1 - gx0 + 1
    ch = gy1 - gy0 + 1
    small = Image.fromarray(grid_rgba, mode='RGBA')
    crop = small.crop((gx0, gy0, gx1 + 1, gy1 + 1))

    # Lề ~8% trên lưới 64 -> ~5 khối (tối đa 54x54)
    target_pad = max(3, int(round(gw_full * 0.08)))
    max_inner = gw_full - 2 * target_pad
    if max(cw, ch) > max_inner:
        scale = max_inner / max(cw, ch)
        nw = max(1, int(round(cw * scale)))
        nh = max(1, int(round(ch * scale)))
        crop = crop.resize((nw, nh), Image.Resampling.NEAREST)
    else:
        nw, nh = cw, ch

    grid_out = Image.new('RGBA', (gw_full, gh_full), (0, 0, 0, 0))
    px = (gw_full - nw) // 2
    py = (gh_full - nh) // 2
    grid_out.paste(crop, (px, py), crop)
    return grid_out.resize((w, h), Image.Resampling.NEAREST)


def save_pixel_webp(im: Image.Image, path: str):
    im.save(path, 'WEBP', quality=98, method=6)
    sz = os.path.getsize(path)
    if sz < 3072:
        im.save(path, 'WEBP', lossless=True, method=6)
        if os.path.getsize(path) < 3072:
            im.save(path, 'WEBP', quality=96, method=6)
    elif sz > 60 * 1024:
        im.save(path, 'WEBP', quality=90, method=6)


def collect_targets(root: str):
    neon_all = sorted(glob.glob(os.path.join(root, 'coach', 'img', 'art', 'ach', '*.webp')))
    pixel_all = sorted(glob.glob(os.path.join(root, 'coach', 'img', 'ach', 'pixel', '*.webp')))
    return neon_all, pixel_all


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--sheet', default='')
    args = parser.parse_args()

    root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
    neon_all, pixel_all = collect_targets(root)
    pixel_set = set(pixel_all)
    all_files = neon_all + pixel_all

    records = []
    worst_before_thumbs = []

    for fpath in all_files:
        is_px = fpath in pixel_set
        im = Image.open(fpath).convert('RGBA')
        thresh = ALPHA_THRESH_PIXEL if is_px else ALPHA_THRESH_NEON
        before_m = measure_rgba(np.array(im), thresh)
        before_off = before_m['off_pct'] if before_m else 0.0
        before_asym = before_m['asym_pct'] if before_m else 0.0

        centered = center_pixel(im) if is_px else center_neon(im)
        after_m = measure_rgba(np.array(centered), thresh)
        after_off = after_m['off_pct'] if after_m else 0.0
        after_asym = after_m['asym_pct'] if after_m else 0.0

        if not args.dry_run:
            if is_px:
                save_pixel_webp(centered, fpath)
            else:
                centered.save(fpath, 'WEBP', quality=92, method=6)

        rel = os.path.relpath(fpath, root).replace('\\', '/')
        records.append({
            'file': rel,
            'kind': 'pixel' if is_px else ('neon_light' if fpath.endswith('.light.webp') else 'neon_dark'),
            'before_off': round(before_off, 2),
            'before_asym': round(before_asym, 2),
            'after_off': round(after_off, 2),
            'after_asym': round(after_asym, 2),
        })
        worst_before_thumbs.append((before_off, rel, im.copy(), centered.copy()))

    max_before_off = max(r['before_off'] for r in records)
    max_after_off = max(r['after_off'] for r in records)
    max_before_asym = max(r['before_asym'] for r in records)
    max_after_asym = max(r['after_asym'] for r in records)

    print(f'Processed {len(records)} images (dry_run={args.dry_run})')
    print(f'Max center offset: before={max_before_off:.2f}% -> after={max_after_off:.2f}%')
    print(f'Max margin asym:   before={max_before_asym:.2f}% -> after={max_after_asym:.2f}%')

    if args.sheet:
        # Chup top 12 hinh lech nhieu nhat (4 neon dark + 4 neon light + 4 pixel)
        by_kind = {'neon_dark': [], 'neon_light': [], 'pixel': []}
        for rec, tup in zip(records, worst_before_thumbs):
            by_kind[rec['kind']].append((tup[0], tup[1], tup[2], tup[3], rec))
        picks = []
        for k in ('neon_dark', 'neon_light', 'pixel'):
            by_kind[k].sort(key=lambda x: x[0], reverse=True)
            picks.extend(by_kind[k][:4])

        cell = 132
        pad = 12
        rows = 4
        cols = 3  # 3 cap/hang -> 6 o ngang? Lam 2 cot cap [TRUOC | SAU] cho 12 item -> 6 hang x 2 cap
        cols_pairs = 2
        rows_pairs = (len(picks) + cols_pairs - 1) // cols_pairs
        pair_w = cell * 2 + 12
        w_tot = cols_pairs * (pair_w + pad) + pad
        h_tot = rows_pairs * (cell + 26 + pad) + pad + 24
        sheet = Image.new('RGB', (w_tot, h_tot), (22, 26, 46))
        draw = ImageDraw.Draw(sheet)
        draw.text((pad, 6), f'BADGE CENTERING (12 worst): max_off {max_before_off:.1f}% -> {max_after_off:.1f}%', fill=(255, 236, 39))

        for i, (_, rel, im_b, im_a, rec) in enumerate(picks):
            r, c = divmod(i, cols_pairs)
            x0 = pad + c * (pair_w + pad)
            y0 = pad + 24 + r * (cell + 26 + pad)
            bg_col = (244, 240, 230) if rec['kind'] == 'neon_light' else (15, 21, 48)
            for slot, img_s in ((x0, im_b), (x0 + cell + 12, im_a)):
                draw.rectangle([slot, y0, slot + cell, y0 + cell], fill=bg_col, outline=(200, 210, 235), width=1)
                # Ve duong thap chu thap (+) nhe o tam de thay lech tam ro rang
                mid_x, mid_y = slot + cell // 2, y0 + cell // 2
                draw.line([mid_x, y0 + 2, mid_x, y0 + cell - 2], fill=(255, 0, 77) if slot == x0 else (0, 228, 54), width=1)
                draw.line([slot + 2, mid_y, slot + cell - 2, mid_y], fill=(255, 0, 77) if slot == x0 else (0, 228, 54), width=1)
                resamp = Image.Resampling.NEAREST if rec['kind'] == 'pixel' else Image.Resampling.LANCZOS
                th = img_s.resize((cell - 8, cell - 8), resamp)
                sheet.paste(th, (slot + 4, y0 + 4), th)
            short = os.path.basename(rel)
            lbl = f"{short}: {rec['before_off']:.1f}% -> {rec['after_off']:.1f}%"
            draw.text((x0, y0 + cell + 4), lbl, fill=(235, 240, 255))

        os.makedirs(os.path.dirname(args.sheet), exist_ok=True)
        sheet.save(args.sheet)
        print(f'Saved sheet: {args.sheet}')


if __name__ == '__main__':
    main()
