#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
scripts/split_art_sheets.py
Cắt 9 tấm tranh minh họa DINOMET từ coach/img/art/sheet-*.png
Xuất file webp vuông 512x512 nền đen vào coach/img/art/<nhóm>/<tên>.webp
Tạo docs/dino-coach/art_preview.png ghép tất cả để duyệt.
"""

import os, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ART_DIR = os.path.join(ROOT, 'coach', 'img', 'art')
PREVIEW_PATH = os.path.join(ROOT, 'docs', 'dino-coach', 'art_preview.png')

SHEETS = [
    {
        'sheet': 'sheet-1.png',
        'cols': 3,
        'rows': 2,
        'names': [
            'eq/bao-gao', 'eq/xe-may', 'eq/con-trau',
            'eq/xe-ba-gac', 'eq/xe-ban-tai', 'eq/xe-buyt'
        ]
    },
    {
        'sheet': 'sheet-2.png',
        'cols': 3,
        'rows': 2,
        'names': [
            'eq/cau-long-bien', 'eq/cho-ben-thanh', 'eq/ho-tay',
            'eq/hai-dang-vung-tau', 'eq/chu-s', 'eq/huy-chuong'
        ]
    },
    {
        'sheet': 'sheet-3.png',
        'cols': 3,
        'rows': 2,
        'names': [
            'tier/1-ca-phe', 'tier/2-banh-mi', 'tier/3-xe-may',
            'tier/4-den-long', 'tier/5-fansipan', 'tier/6-trong-dong'
        ]
    },
    {
        'sheet': 'sheet-4.png',
        'cols': 3,
        'rows': 3,
        'names': [
            'ach/buoi-tap', 'ach/check-bua', 'ach/giam-can',
            'ach/tang-co', 'ach/pr', 'ach/chay-bo',
            'ach/check-in', 'ach/buoc-chan', 'ach/chuoi-lua'
        ]
    },
    {
        'sheet': 'sheet-5.png',
        'cols': 3,
        'rows': 2,
        'names': [
            'food/ga', 'food/bo', 'food/heo',
            'food/ca-haisan', 'food/trung', 'food/com'
        ]
    },
    {
        'sheet': 'sheet-6.png',
        'cols': 3,
        'rows': 2,
        'names': [
            'food/banhmi', 'food/nui', 'food/mi-bun-pho',
            'food/chay', 'food/salad', 'food/sinh-to'
        ]
    },
    {
        'sheet': 'sheet-7.png',
        'cols': 3,
        'rows': 2,
        'names': [
            'state/ai-coach', 'state/ngay-nghi', 'state/chua-co-lich',
            'state/chua-co-tin-nhan', 'state/mat-mang', 'state/chao-mung'
        ]
    },
    {
        'sheet': 'sheet-8.png',
        'cols': 3,
        'rows': 2,
        'names': [
            'type/suc-manh', 'type/chay-bo', 'type/wod',
            'type/phuc-hoi', 'type/tap-bu', 'type/khoa-goi'
        ]
    },
    {
        'sheet': 'sheet-9.png',
        'cols': 3,
        'rows': 2,
        'names': [
            'tool/tinh-ta', 'tool/pace', 'tool/wod-ngau-nhien',
            'tool/khoi-dong', 'tool/dinh-duong', 'tool/tim-mach'
        ]
    }
]

def crop_and_square(cell_img, target_size=512):
    # Loại bỏ viền lưới ngoài (16px)
    pad = 16
    w, h = cell_img.size
    inner = cell_img.crop((pad, pad, max(pad + 1, w - pad), max(pad + 1, h - pad)))
    
    # Tìm bounding box của chủ thể phát sáng
    gray = inner.convert('L')
    bbox = gray.point(lambda p: 255 if p > 25 else 0).getbbox()
    
    if bbox:
        bx1, by1, bx2, by2 = bbox
        bw = bx2 - bx1
        bh = by2 - by1
        # Thêm lề 8%
        mx = int(bw * 0.08)
        my = int(bh * 0.08)
        cx1 = max(0, bx1 - mx)
        cy1 = max(0, by1 - my)
        cx2 = min(inner.width, bx2 + mx)
        cy2 = min(inner.height, by2 + my)
        cropped = inner.crop((cx1, cy1, cx2, cy2))
    else:
        cropped = inner

    # Tạo canvas vuông 512x512 nền đen tuyền
    canvas = Image.new('RGB', (target_size, target_size), (0, 0, 0))
    cw, ch = cropped.size
    
    # Scale vừa khung 480x480 để thở nhẹ, không chạm sát mép
    max_dim = int(target_size * 0.94)
    scale = min(max_dim / max(1, cw), max_dim / max(1, ch))
    nw = max(1, int(cw * scale))
    nh = max(1, int(ch * scale))
    
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS).convert('RGB')
    ox = (target_size - nw) // 2
    oy = (target_size - nh) // 2
    canvas.paste(resized, (ox, oy))
    return canvas

def main():
    processed = []
    print("Bắt đầu cắt tranh từ các sheet...", flush=True)

    for cfg in SHEETS:
        sheet_file = cfg['sheet']
        sheet_path = os.path.join(ART_DIR, sheet_file)
        if not os.path.exists(sheet_path):
            print(f"Bỏ qua (không tìm thấy file): {sheet_path}")
            continue

        print(f"Xử lý {sheet_file}...", flush=True)
        with Image.open(sheet_path) as sheet_img:
            sw, sh = sheet_img.size
            cols = cfg['cols']
            rows = cfg['rows']
            cw = sw / cols
            ch = sh / rows
            names = cfg['names']

            idx = 0
            for r in range(rows):
                for c in range(cols):
                    if idx >= len(names):
                        break
                    rel_name = names[idx]
                    idx += 1

                    x1 = int(c * cw)
                    y1 = int(r * ch)
                    x2 = int((c + 1) * cw)
                    y2 = int((r + 1) * ch)

                    cell_raw = sheet_img.crop((x1, y1, x2, y2))
                    # Xóa ngôi sao watermark Gemini ✦ ở góc dưới-phải ô cuối mỗi sheet
                    if r == rows - 1 and c == cols - 1:
                        draw_cell = ImageDraw.Draw(cell_raw)
                        draw_cell.rectangle(
                            [cell_raw.width - 165, cell_raw.height - 165, cell_raw.width, cell_raw.height],
                            fill=(0, 0, 0)
                        )
                    out_img = crop_and_square(cell_raw, target_size=512)

                    out_path = os.path.join(ART_DIR, f"{rel_name}.webp")
                    os.makedirs(os.path.dirname(out_path), exist_ok=True)
                    out_img.save(out_path, 'WEBP', quality=85)
                    processed.append((rel_name, out_img))
                    print(f"  ✓ Đã xuất: {rel_name}.webp ({out_img.size})")

    print(f"Tổng cộng đã xuất {len(processed)} ảnh webp.", flush=True)

    # Ghép ảnh duyệt: art_preview.png
    if processed:
        print("Đang tạo ảnh ghép preview: docs/dino-coach/art_preview.png...", flush=True)
        cols_p = 6
        num_items = len(processed)
        rows_p = (num_items + cols_p - 1) // cols_p
        
        tile_size = 180
        label_h = 32
        cell_w = tile_size + 16
        cell_h = tile_size + label_h + 16

        pv_w = cols_p * cell_w + 32
        pv_h = rows_p * cell_h + 64

        preview = Image.new('RGB', (pv_w, pv_h), (12, 12, 16))
        draw = ImageDraw.Draw(preview)

        # Tiêu đề
        try:
            font_title = ImageFont.truetype("arial.ttf", 22)
            font_label = ImageFont.truetype("arial.ttf", 13)
        except:
            font_title = font_label = ImageFont.load_default()

        draw.text((32, 18), f"DINOMET ART SHEETS PREVIEW — TỔNG CỘNG {num_items} HÌNH", fill=(255, 60, 60), font=font_title)

        for i, (rel_name, pimg) in enumerate(processed):
            pr = i // cols_p
            pc = i % cols_p
            px = 32 + pc * cell_w
            py = 56 + pr * cell_h

            # Thẻ bo góc nền đen
            draw.rectangle([px, py, px + tile_size, py + tile_size], fill=(0, 0, 0), outline=(50, 20, 20), width=1)
            thumb = pimg.resize((tile_size - 4, tile_size - 4), Image.Resampling.LANCZOS)
            preview.paste(thumb, (px + 2, py + 2))

            # Nhãn tên
            lbl = rel_name.split('/')[-1]
            grp = rel_name.split('/')[0]
            draw.text((px + 2, py + tile_size + 4), f"{grp}/{lbl}", fill=(200, 200, 200), font=font_label)

        os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)
        preview.save(PREVIEW_PATH, 'PNG')
        print(f"✓ Đã lưu preview: {PREVIEW_PATH} ({preview.size})", flush=True)

if __name__ == '__main__':
    main()
