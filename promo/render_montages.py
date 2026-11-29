#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
promo/render_montages.py
Tạo 4 video montage hoạt họa 1080x1920 (30fps) từ bộ hình nghệ thuật DINOMET WebP:
- 06_tonnage.mp4: quy đổi tạ (bao gạo -> xe buýt 11,400 kg + confetti + counter)
- 06b_distance.mp4: quy đổi km (cầu Long Biên -> chữ S 1,700 km)
- 07_tiers.mp4: 6 cấp bậc (cà phê -> TRỐNG ĐỒNG)
- 07b_badges.mp4: lưới 48 huy hiệu + popup mở khóa
"""

import os, sys, math, random, subprocess
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))
CLIPS_DIR = os.path.join(HERE, 'clips')
ART_DIR = os.path.join(ROOT, 'coach', 'img', 'art')
os.makedirs(CLIPS_DIR, exist_ok=True)

W, H = 1080, 1920
FPS = 30

def load_art(rel_path):
    p = os.path.join(ART_DIR, f"{rel_path}.webp")
    if os.path.exists(p):
        return Image.open(p).convert('RGBA')
    return Image.new('RGBA', (512, 512), (0, 0, 0, 0))

def get_fonts():
    try:
        f_hero = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 72)
        f_sub = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 36)
        f_stat = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 96)
        f_tag = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 30)
    except:
        f_hero = f_sub = f_stat = f_tag = ImageFont.load_default()
    return f_hero, f_sub, f_stat, f_tag

F_HERO, F_SUB, F_STAT, F_TAG = get_fonts()

def base_canvas():
    bg = Image.new('RGB', (W, H), (8, 8, 11))
    draw = ImageDraw.Draw(bg)
    # Radial dark red gradient in center
    cx, cy = W // 2, H // 2 - 50
    for r in range(480, 0, -40):
        alpha = int(45 * (1 - r / 480))
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(alpha + 8, 8, 11))
    return bg

def render_frames_to_mp4(frames_generator, total_frames, out_mp4):
    proc = subprocess.Popen([
        'ffmpeg', '-y', '-f', 'rawvideo', '-vcodec', 'rawvideo',
        '-s', f'{W}x{H}', '-pix_fmt', 'rgb24', '-r', str(FPS),
        '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast',
        '-pix_fmt', 'yuv420p', '-r', str(FPS), out_mp4
    ], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    
    for f in frames_generator():
        proc.stdin.write(f.tobytes())
    proc.stdin.close()
    proc.wait()
    print(f"  ✓ Đã render: {os.path.basename(out_mp4)} ({total_frames / FPS:.2f}s)")

# ----------------------------------------------------
# 1. MONTAGE QUY ĐỔI TẠ (06_tonnage.mp4) ~8.0s
# ----------------------------------------------------
def gen_tonnage_frames():
    eq_items = [
        ('eq/bao-gao', '50 kg', 'Bao gạo'),
        ('eq/xe-may', '100 kg', 'Xe máy Honda Wave'),
        ('eq/con-trau', '400 kg', 'Con trâu khỏe'),
        ('eq/xe-ba-gac', '700 kg', 'Xe ba gác'),
        ('eq/xe-ban-tai', '2,000 kg', 'Xe bán tải Ford Ranger'),
        ('eq/xe-buyt', '11,400 kg', '1 XE BUÝT 45 CHỖ')
    ]
    art_imgs = [(load_art(path), kg, name) for path, kg, name in eq_items]
    
    total_frames = int(8.0 * FPS) # 240 frames
    drop_frame = int(4.2 * FPS)   # 126 frames -> XE BUÝT
    
    # Pre-generate confetti
    random.seed(42)
    confetti = [{'x': random.randint(50, W - 50), 'y': random.randint(-400, H), 'spd': random.uniform(8, 22), 'sz': random.randint(10, 20), 'col': random.choice([(255, 46, 65), (255, 107, 0), (255, 215, 0), (255, 255, 255)])} for _ in range(80)]

    for f in range(total_frames):
        canvas = base_canvas()
        draw = ImageDraw.Draw(canvas)
        
        # Tiêu đề trên
        draw.text((W // 2, 280), "WORKOUT VOLUME EQUIVALENT", fill=(255, 107, 0), font=F_TAG, anchor="mm")
        
        if f < drop_frame:
            # Giai đoạn 1: chuyển nhanh 5 mốc đầu
            step = int((f / drop_frame) * 5)
            step = min(4, step)
            img, kg, name = art_imgs[step]
            
            # Subtle bounce
            sub_progress = (f % (drop_frame // 5)) / (drop_frame // 5)
            scale = 1.0 + 0.08 * math.sin(sub_progress * math.pi)
            
            sz = int(460 * scale)
            thumb = img.resize((sz, sz), Image.Resampling.LANCZOS)
            canvas.paste(thumb, ((W - sz) // 2, (H - sz) // 2 - 80), thumb)
            
            # Số tạ
            draw.text((W // 2, H // 2 + 230), kg, fill=(255, 255, 255), font=F_STAT, anchor="mm")
            draw.text((W // 2, H // 2 + 300), f"= {name}", fill=(200, 200, 210), font=F_SUB, anchor="mm")
        else:
            # DROP: Xe buýt nảy to + confetti + counter chạy
            bus_f = f - drop_frame
            img, kg, name = art_imgs[5]
            
            # Popscale animation (0.3 -> 1.08 -> 1.0)
            t = min(1.0, bus_f / 15)
            if t < 0.6:
                scale = 0.3 + (1.08 - 0.3) * (t / 0.6)
            else:
                scale = 1.08 - 0.08 * ((t - 0.6) / 0.4)
            
            # Pulse glow after settle
            if t >= 1.0:
                pulse = math.sin((bus_f - 15) * 0.2) * 0.04
                scale += pulse
            
            sz = int(540 * scale)
            thumb = img.resize((sz, sz), Image.Resampling.LANCZOS)
            canvas.paste(thumb, ((W - sz) // 2, (H - sz) // 2 - 80), thumb)
            
            # Confetti rơi
            for c in confetti:
                cy = int(c['y'] + (bus_f * c['spd'])) % (H + 200) - 100
                draw.rectangle([c['x'], cy, c['x'] + c['sz'], cy + c['sz'] // 2], fill=c['col'])
            
            # Counter chạy lên 11,400
            counter_prog = min(1.0, bus_f / 35)
            curr_kg = int(counter_prog * 11400)
            draw.text((W // 2, H // 2 + 230), f"{curr_kg:,} kg", fill=(255, 46, 65), font=F_STAT, anchor="mm")
            draw.text((W // 2, H // 2 + 300), "YOU LIFTED A WHOLE BUS!", fill=(255, 215, 0), font=F_HERO, anchor="mm")
            draw.text((W // 2, H // 2 + 360), "11,400 kg · Single Workout Volume", fill=(220, 220, 230), font=F_SUB, anchor="mm")

        yield canvas

# ----------------------------------------------------
# 2. MONTAGE CỰ LY CHẠY (06b_distance.mp4) ~4.5s
# ----------------------------------------------------
def gen_distance_frames():
    dist_items = [
        ('eq/cau-long-bien', '2.3 km', 'Long Biên Bridge'),
        ('eq/cho-ben-thanh', '6.0 km', 'Bến Thành to Chợ Lớn'),
        ('eq/ho-tay', '17.0 km', 'West Lake Loop'),
        ('eq/hai-dang-vung-tau', '95 km', 'Saigon to Vũng Tàu'),
        ('eq/chu-s', '1,700 km', 'The Entire S-Shape Vietnam')
    ]
    art_imgs = [(load_art(path), km, name) for path, km, name in dist_items]
    
    total_frames = int(4.5 * FPS) # 135 frames
    s_frame = int(3.0 * FPS)      # Chữ S nảy lên ở giây thứ 3
    
    for f in range(total_frames):
        canvas = base_canvas()
        draw = ImageDraw.Draw(canvas)
        draw.text((W // 2, 280), "RUNNING DISTANCE EQUIVALENT", fill=(255, 107, 0), font=F_TAG, anchor="mm")
        
        if f < s_frame:
            step = int((f / s_frame) * 4)
            step = min(3, step)
            img, km, name = art_imgs[step]
            
            sz = 460
            thumb = img.resize((sz, sz), Image.Resampling.LANCZOS)
            canvas.paste(thumb, ((W - sz) // 2, (H - sz) // 2 - 80), thumb)
            
            draw.text((W // 2, H // 2 + 230), km, fill=(255, 255, 255), font=F_STAT, anchor="mm")
            draw.text((W // 2, H // 2 + 300), f"= {name}", fill=(200, 200, 210), font=F_SUB, anchor="mm")
        else:
            s_f = f - s_frame
            img, km, name = art_imgs[4] # Chữ S
            
            t = min(1.0, s_f / 12)
            scale = 0.4 + 0.65 * math.sin(t * math.pi / 2)
            sz = int(520 * scale)
            thumb = img.resize((sz, sz), Image.Resampling.LANCZOS)
            canvas.paste(thumb, ((W - sz) // 2, (H - sz) // 2 - 80), thumb)
            
            draw.text((W // 2, H // 2 + 230), "1,700 km", fill=(255, 46, 65), font=F_STAT, anchor="mm")
            draw.text((W // 2, H // 2 + 300), "DỌC TRỌN DẢI ĐẤT CHỮ S", fill=(255, 215, 0), font=F_HERO, anchor="mm")
            draw.text((W // 2, H // 2 + 360), "North to South Lifetime Milestone", fill=(220, 220, 230), font=F_SUB, anchor="mm")
        
        yield canvas

# ----------------------------------------------------
# 3. MONTAGE CẤP BẬC (07_tiers.mp4) ~6.5s
# ----------------------------------------------------
def gen_tier_frames():
    tier_items = [
        ('tier/1-ca-phe', 'TIER 1', 'Ly Cà Phê Sữa Đá', 'The Starting Spark'),
        ('tier/2-banh-mi', 'TIER 2', 'Ổ Bánh Mì', 'Fuel & Consistency'),
        ('tier/3-xe-may', 'TIER 3', 'Chiếc Xe Máy', 'Daily Commute Grind'),
        ('tier/4-den-long', 'TIER 4', 'Đèn Lồng Hội An', 'Shining Discipline'),
        ('tier/5-fansipan', 'TIER 5', 'Đỉnh Fansipan', 'Roof of Indochina'),
        ('tier/6-trong-dong', 'TIER 6', 'TRỐNG ĐỒNG ĐÔNG SƠN', 'The Ultimate Legend')
    ]
    art_imgs = [(load_art(path), tag, name, desc) for path, tag, name, desc in tier_items]
    
    total_frames = int(6.5 * FPS) # 195 frames
    frames_per_step = int(0.9 * FPS) # 27 frames each
    
    for f in range(total_frames):
        canvas = base_canvas()
        draw = ImageDraw.Draw(canvas)
        draw.text((W // 2, 280), "VIETNAMESE CULTURAL TIERS", fill=(255, 107, 0), font=F_TAG, anchor="mm")
        
        step = min(5, f // frames_per_step)
        sub_f = f % frames_per_step if step < 5 else (f - 5 * frames_per_step)
        img, tag, name, desc = art_imgs[step]
        
        # Pop scale on enter
        t = min(1.0, sub_f / 10)
        scale = 0.5 + 0.5 * math.sin(t * math.pi / 2)
        if step == 5:
            # Huge final drum with halo
            scale = 1.05 + 0.04 * math.sin(sub_f * 0.15)
        
        sz = int(480 * scale)
        thumb = img.resize((sz, sz), Image.Resampling.LANCZOS)
        canvas.paste(thumb, ((W - sz) // 2, (H - sz) // 2 - 80), thumb)
        
        draw.text((W // 2, H // 2 + 210), tag, fill=(255, 107, 0), font=F_TAG, anchor="mm")
        draw.text((W // 2, H // 2 + 280), name, fill=(255, 255, 255) if step < 5 else (255, 215, 0), font=F_HERO, anchor="mm")
        draw.text((W // 2, H // 2 + 350), desc, fill=(180, 180, 190), font=F_SUB, anchor="mm")
        
        # Dots progression
        dot_y = H // 2 + 420
        start_x = W // 2 - (6 * 30) // 2
        for d_idx in range(6):
            dx = start_x + d_idx * 30
            col = (255, 46, 65) if d_idx <= step else (60, 60, 70)
            rad = 7 if d_idx == step else 5
            draw.ellipse([dx - rad, dot_y - rad, dx + rad, dot_y + rad], fill=col)

        yield canvas

# ----------------------------------------------------
# 4. MONTAGE HUY HIỆU (07b_badges.mp4) ~5.0s
# ----------------------------------------------------
def gen_badge_frames():
    ach_names = [
        'ach/buoi-tap', 'ach/check-bua', 'ach/giam-can',
        'ach/tang-co', 'ach/pr', 'ach/chay-bo',
        'ach/check-in', 'ach/buoc-chan', 'ach/chuoi-lua'
    ]
    ach_imgs = [load_art(n) for n in ach_names]
    
    total_frames = int(5.0 * FPS) # 150 frames
    modal_frame = int(2.4 * FPS)  # 72 frames
    
    for f in range(total_frames):
        canvas = base_canvas()
        draw = ImageDraw.Draw(canvas)
        draw.text((W // 2, 280), "48 BADGES TO CHASE", fill=(255, 107, 0), font=F_TAG, anchor="mm")
        
        if f < modal_frame:
            # 3x3 Grid popping in
            grid_cx, grid_cy = W // 2, H // 2 - 20
            cell_gap = 210
            for i, a_img in enumerate(ach_imgs):
                row = i // 3 - 1
                col = i % 3 - 1
                x = grid_cx + col * cell_gap
                y = grid_cy + row * cell_gap
                
                # Staggered pop
                stagger = i * 4
                if f >= stagger:
                    t = min(1.0, (f - stagger) / 8)
                    scale = math.sin(t * math.pi / 2)
                    sz = max(1, int(180 * scale))
                    thumb = a_img.resize((sz, sz), Image.Resampling.LANCZOS)
                    canvas.paste(thumb, (x - sz // 2, y - sz // 2), thumb)
            
            draw.text((W // 2, H // 2 + 370), "9 Distinct Milestone Categories", fill=(200, 200, 210), font=F_SUB, anchor="mm")
        else:
            # Modal "THÀNH TỰU MỚI MỞ KHÓA" pop up
            m_f = f - modal_frame
            t = min(1.0, m_f / 12)
            scale = 0.5 + 0.5 * math.sin(t * math.pi / 2)
            
            # Modal card background
            mw, mh = int(720 * scale), int(640 * scale)
            mx = (W - mw) // 2
            my = (H - mh) // 2 - 50
            
            # Draw semi-transparent card
            draw.rectangle([mx, my, mx + mw, my + mh], fill=(20, 20, 28), outline=(255, 46, 65), width=3)
            
            # Badge icon
            pr_img = ach_imgs[4] # PR badge
            bsz = int(260 * scale)
            thumb = pr_img.resize((bsz, bsz), Image.Resampling.LANCZOS)
            canvas.paste(thumb, ((W - bsz) // 2, my + 60), thumb)
            
            draw.text((W // 2, my + bsz + 100), "THÀNH TỰU MỚI MỞ KHÓA!", fill=(255, 107, 0), font=F_TAG, anchor="mm")
            draw.text((W // 2, my + bsz + 170), "KỶ LỤC MỚI (PR)", fill=(255, 255, 255), font=F_HERO, anchor="mm")
            draw.text((W // 2, my + bsz + 230), "Vượt ngưỡng sức mạnh bản thân!", fill=(255, 215, 0), font=F_SUB, anchor="mm")

        yield canvas

def main():
    print("Bắt đầu render 4 video montage nghệ thuật...")
    render_frames_to_mp4(gen_tonnage_frames, int(8.0 * FPS), os.path.join(CLIPS_DIR, "06_tonnage.mp4"))
    render_frames_to_mp4(gen_distance_frames, int(4.5 * FPS), os.path.join(CLIPS_DIR, "06b_distance.mp4"))
    render_frames_to_mp4(gen_tier_frames, int(6.5 * FPS), os.path.join(CLIPS_DIR, "07_tiers.mp4"))
    render_frames_to_mp4(gen_badge_frames, int(5.0 * FPS), os.path.join(CLIPS_DIR, "07b_badges.mp4"))
    print("\n✓ Hoàn tất render 4 montage video!")

if __name__ == '__main__':
    main()
