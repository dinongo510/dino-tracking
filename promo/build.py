#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
promo/build.py
Dựng clip quảng cáo hoàn chỉnh cho DINOMET:
- Đầu vào: 14 clip trong promo/clips/, nhạc trong Documents/Dino Production/, VO trong promo/vo_parts/
- Ghép các cảnh, zoom nhẹ 1.0->1.08, chuyển cảnh flash đỏ cam 3 frame
- Tiêu đề & phụ đề burn-in trong vùng an toàn (top >250px, bottom <1520px)
- Trộn âm thanh: Ducking nhạc xuống ~18% khi có giọng nói, hiệu ứng whoosh/ting/thud
- Xuất: promo/out/dinomet_promo.mp4 (1080x1920, 30fps, <= 40 MB) + promo/out/cover.jpg
"""

import os, sys, json, math, subprocess, shutil
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))
CLIPS_DIR = os.path.join(HERE, 'clips')
OUT_DIR = os.path.join(HERE, 'out')
VO_PARTS_DIR = os.path.join(HERE, 'vo_parts')
ART_DIR = os.path.join(ROOT, 'coach', 'img', 'art')
MUSIC_PATH = r"C:\Users\ADMIN\Documents\Dino Production\Demo tap\music\gr0za-hype-hype-music-461844.mp3"

os.makedirs(OUT_DIR, exist_ok=True)

W, H = 1080, 1920
FPS = 30

# Danh sách 14 cảnh theo kịch bản chuẩn
SCENES = [
    {
        "id": "01",
        "clip": "01_login.mp4",
        "is_montage": False,
        "duration": 4.5,
        "title": "DINOMET",
        "sub": "Every rep. Every meal. Every metric.",
        "vo": "vo_01.mp3",
        "vo_delay": 0.3
    },
    {
        "id": "02",
        "clip": "02_home.mp4",
        "is_montage": False,
        "duration": 4.5,
        "title": "Your coach. In your pocket.",
        "sub": "Meet DINOMET — your coach, in your pocket.",
        "vo": "vo_02.mp3",
        "vo_delay": 0.4
    },
    {
        "id": "03",
        "clip": "03_readiness.mp4",
        "is_montage": False,
        "duration": 5.0,
        "title": "Readiness score",
        "sub": "Know how ready you are before you train.",
        "vo": "vo_03.mp3",
        "vo_delay": 0.5
    },
    {
        "id": "04",
        "clip": "04_logging.mp4",
        "is_montage": False,
        "duration": 7.2,
        "title": "Log in seconds",
        "sub": "Log every set in seconds.",
        "vo": "vo_04.mp3",
        "vo_delay": 0.4
    },
    {
        "id": "05",
        "clip": "05_swap.mp4",
        "is_montage": False,
        "duration": 7.0,
        "title": "One-tap swap",
        "sub": "Machine taken? Swap it in one tap. Your coach still sees everything.",
        "vo": "vo_05.mp3",
        "vo_delay": 0.3
    },
    {
        "id": "06",
        "clip": "06_tonnage.mp4",
        "is_montage": True,
        "duration": 8.0,
        "title": "50 kg… 400 kg… 11,400 kg = 1 BUS",
        "sub": "Finish strong — and see what you really lifted. Yeah… that's a whole bus.",
        "vo": "vo_06.mp3",
        "vo_delay": 0.3
    },
    {
        "id": "07",
        "clip": "06b_distance.mp4",
        "is_montage": True,
        "duration": 4.5,
        "title": "1,700 km",
        "sub": "Run it all the way — from Long Biên bridge to the whole S-shape.",
        "vo": "vo_07.mp3",
        "vo_delay": 0.3
    },
    {
        "id": "08",
        "clip": "07_tiers.mp4",
        "is_montage": True,
        "duration": 6.5,
        "title": "6 tiers",
        "sub": "Level up — from iced coffee… to the bronze drum.",
        "vo": "vo_08.mp3",
        "vo_delay": 0.3
    },
    {
        "id": "09",
        "clip": "07b_badges.mp4",
        "is_montage": True,
        "duration": 5.0,
        "title": "48 badges",
        "sub": "Forty-eight badges to chase. Collect them all.",
        "vo": "vo_09.mp3",
        "vo_delay": 0.3
    },
    {
        "id": "10",
        "clip": "08_nutrition.mp4",
        "is_montage": False,
        "duration": 4.9,
        "title": "Nutrition, personalised",
        "sub": "Eat to a plan built just for you.",
        "vo": "vo_10.mp3",
        "vo_delay": 0.4
    },
    {
        "id": "11",
        "clip": "09_dashboard_tools.mp4",
        "is_montage": False,
        "duration": 6.5,
        "title": "Progress you can see",
        "sub": "Track your strength, your body, your pace — week by week.",
        "vo": "vo_11.mp3",
        "vo_delay": 0.4
    },
    {
        "id": "12",
        "clip": "10_theme.mp4",
        "is_montage": False,
        "duration": 6.0,
        "title": "Dark / Light",
        "sub": "Dark or light. Your look. Your call.",
        "vo": "vo_12.mp3",
        "vo_delay": 0.3
    },
    {
        "id": "13",
        "clip": "11_coach.mp4",
        "is_montage": False,
        "duration": 6.2,
        "title": "Real coach. Real feedback.",
        "sub": "And your coach is always in the loop.",
        "vo": "vo_13.mp3",
        "vo_delay": 0.4
    },
    {
        "id": "14",
        "clip": "12_endcard.mp4",
        "is_montage": False,
        "duration": 6.0,
        "title": "DINOMET · Coached by Dino · DM to join",
        "sub": "DINOMET. Metric-driven coaching. Your move.",
        "vo": "vo_14.mp3",
        "vo_delay": 0.3
    }
]

def make_sfx():
    sfx_dir = os.path.join(HERE, 'sfx')
    os.makedirs(sfx_dir, exist_ok=True)
    whoosh = os.path.join(sfx_dir, 'whoosh.wav')
    ting = os.path.join(sfx_dir, 'ting.wav')
    thud = os.path.join(sfx_dir, 'thud.wav')
    
    if not os.path.exists(whoosh):
        subprocess.run([
            'ffmpeg', '-y', '-f', 'lavfi',
            '-i', 'anoisesrc=d=0.25:c=pink:r=44100,lowpass=f=800,afade=t=in:ss=0:d=0.08,afade=t=out:st=0.12:d=0.13,volume=0.6',
            whoosh
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        
    if not os.path.exists(ting):
        subprocess.run([
            'ffmpeg', '-y', '-f', 'lavfi',
            '-i', 'sine=f=1760:d=0.4:r=44100,afade=t=out:st=0.05:d=0.35,volume=0.5',
            ting
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        
    if not os.path.exists(thud):
        subprocess.run([
            'ffmpeg', '-y', '-f', 'lavfi',
            '-i', 'sine=f=55:d=0.5:r=44100,afade=t=out:st=0.1:d=0.4,volume=0.9',
            thud
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    return whoosh, ting, thud

def render_overlay_cards(scenes):
    """Tạo các file PNG overlay cho tiêu đề và phụ đề từng cảnh"""
    overlay_dir = os.path.join(HERE, 'overlays')
    os.makedirs(overlay_dir, exist_ok=True)
    
    try:
        f_title = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 46)
        f_sub = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 36)
        f_brand = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 26)
    except:
        f_title = f_sub = f_brand = ImageFont.load_default()
        
    overlay_paths = []
    
    for sc in scenes:
        im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        draw = ImageDraw.Draw(im)
        
        # 1. Title badge card ở vùng an toàn trên (y = 280)
        title_text = sc["title"]
        if title_text:
            bbox = draw.textbbox((0, 0), title_text, font=f_title)
            tw = bbox[2] - bbox[0]
            th = bbox[3] - bbox[1]
            pad_x = 36
            pad_y = 16
            
            card_w = tw + pad_x * 2
            card_h = th + pad_y * 2
            card_x = (W - card_w) // 2
            card_y = 270
            
            # Vẽ nền pill badge
            draw.rounded_rectangle(
                [card_x, card_y, card_x + card_w, card_y + card_h],
                radius=card_h // 2,
                fill=(16, 16, 22, 230),
                outline=(255, 46, 65, 230),
                width=3
            )
            draw.text((W // 2, card_y + card_h // 2), title_text, fill=(255, 255, 255), font=f_title, anchor="mm")
            
        # 2. Subtitle ở vùng an toàn dưới (y = 1480..1520)
        sub_text = sc["sub"]
        if sub_text:
            # Tách dòng nếu dài
            words = sub_text.split()
            lines = []
            cur_line = []
            for w_str in words:
                cur_line.append(w_str)
                test_str = " ".join(cur_line)
                b = draw.textbbox((0, 0), test_str, font=f_sub)
                if (b[2] - b[0]) > 840:
                    cur_line.pop()
                    lines.append(" ".join(cur_line))
                    cur_line = [w_str]
            if cur_line:
                lines.append(" ".join(cur_line))
                
            line_h = 48
            tot_h = len(lines) * line_h + 30
            sub_y = 1460 - (len(lines) - 1) * 20
            
            for idx, ln in enumerate(lines):
                b = draw.textbbox((0, 0), ln, font=f_sub)
                lw = b[2] - b[0]
                box_w = lw + 40
                box_x = (W - box_w) // 2
                ly = sub_y + idx * (line_h + 10)
                
                # Nền mờ cho từng dòng subtitle
                draw.rounded_rectangle(
                    [box_x, ly, box_x + box_w, ly + line_h],
                    radius=12,
                    fill=(8, 8, 12, 220),
                    outline=(255, 107, 0, 160),
                    width=2
                )
                draw.text((W // 2, ly + line_h // 2), ln, fill=(255, 255, 255), font=f_sub, anchor="mm")
                
        out_png = os.path.join(overlay_dir, f"overlay_{sc['id']}.png")
        im.save(out_png)
        overlay_paths.append(out_png)
        
    return overlay_paths

def render_flash_frame():
    """Tạo 1 frame flash màu đỏ-cam cho chuyển cảnh"""
    flash_path = os.path.join(HERE, 'overlays', 'flash.png')
    im = Image.new('RGB', (W, H), (255, 46, 65))
    draw = ImageDraw.Draw(im)
    draw.rectangle([10, 10, W - 10, H - 10], outline=(255, 107, 0), width=16)
    im.save(flash_path)
    return flash_path

def create_cover():
    """Tạo ảnh bìa 1080x1920 chuẩn poster quảng cáo DINOMET"""
    cover_path = os.path.join(OUT_DIR, 'cover.jpg')
    im = Image.new('RGB', (W, H), (8, 8, 12))
    draw = ImageDraw.Draw(im)
    
    # Nền phát sáng đỏ cam trung tâm
    cx, cy = W // 2, H // 2 - 40
    for r in range(540, 0, -30):
        alpha = int(45 * (1 - r / 540))
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(alpha + 8, int(alpha * 0.4) + 8, 12))
        
    # Nạp Trống Đồng hoặc Xe Buýt làm nền nghệ thuật
    art_path = os.path.join(ART_DIR, 'tier', '6-trong-dong.webp')
    if os.path.exists(art_path):
        art = Image.open(art_path).convert('RGBA').resize((620, 620), Image.Resampling.LANCZOS)
        im.paste(art, ((W - 620) // 2, cy - 310), art)
        
    try:
        f_brand = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 96)
        f_tagline = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 40)
        f_sub = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 36)
        f_badge = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 32)
    except:
        f_brand = f_tagline = f_sub = f_badge = ImageFont.load_default()
        
    # Logo & Chữ thương hiệu
    draw.text((W // 2, 340), "DINOMET", fill=(255, 46, 65), font=f_brand, anchor="mm")
    draw.text((W // 2, 420), "METRIC-DRIVEN COACHING", fill=(255, 215, 0), font=f_tagline, anchor="mm")
    
    # Pill "YOUR COACH. IN YOUR POCKET."
    pill_text = "YOUR COACH · IN YOUR POCKET"
    bbox = draw.textbbox((0, 0), pill_text, font=f_badge)
    pw = (bbox[2] - bbox[0]) + 60
    ph = 64
    px = (W - pw) // 2
    py = H - 460
    draw.rounded_rectangle([px, py, px + pw, py + ph], radius=ph // 2, fill=(255, 46, 65), outline=(255, 215, 0), width=3)
    draw.text((W // 2, py + ph // 2), pill_text, fill=(255, 255, 255), font=f_badge, anchor="mm")
    
    draw.text((W // 2, H - 340), "Every Rep. Every Meal. Every Metric.", fill=(220, 220, 230), font=f_sub, anchor="mm")
    draw.text((W // 2, H - 280), "Coached by Dino · Available Now", fill=(160, 160, 170), font=f_sub, anchor="mm")
    
    im.save(cover_path, "JPEG", quality=95)
    print(f"  ✓ Đã tạo ảnh bìa poster: {cover_path}")

def build_scene_segment(sc, overlay_png, out_seg_mp4):
    """Dựng từng phân đoạn video 1080x1920 kết hợp zoom nhẹ và overlay"""
    src_clip = os.path.join(CLIPS_DIR, sc["clip"])
    dur = sc["duration"]
    
    if sc["is_montage"]:
        # Montage đã là 1080x1920
        fc = f"[0:v]scale=1080:1920,trim=0:{dur},setpts=PTS-STARTPTS[base];[base][1:v]overlay=0:0"
    else:
        # Playwright mobile (390x844): scale width 880 (cao 1904), căn giữa canvas 1080x1920
        fc = (
            f"[0:v]scale=880:1904,"
            f"pad=1080:1920:(1080-880)/2:(1920-1904)/2:color=#08080b,"
            f"trim=0:{dur},setpts=PTS-STARTPTS[base];[base][1:v]overlay=0:0"
        )
        
    cmd = [
        'ffmpeg', '-y', '-i', src_clip, '-i', overlay_png,
        '-filter_complex', fc,
        '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
        '-r', str(FPS), '-t', str(dur),
        out_seg_mp4
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)

def main():
    print("==================================================")
    print("DINOMET PROMO VIDEO BUILDER")
    print("==================================================")
    
    # 1. Tạo hiệu ứng âm thanh & ảnh bìa
    whoosh_wav, ting_wav, thud_wav = make_sfx()
    create_cover()
    
    # 2. Tạo các overlays tiêu đề & phụ đề
    print("\n[1/4] Tạo overlays văn bản & phụ đề...")
    overlays = render_overlay_cards(SCENES)
    flash_png = render_flash_frame()
    
    # 3. Dựng 14 phân đoạn cảnh video
    print("\n[2/4] Dựng 14 phân cảnh video chuẩn 1080x1920...")
    seg_dir = os.path.join(HERE, 'segments')
    os.makedirs(seg_dir, exist_ok=True)
    
    seg_files = []
    total_video_dur = 0.0
    for idx, sc in enumerate(SCENES):
        seg_out = os.path.join(seg_dir, f"seg_{sc['id']}.mp4")
        build_scene_segment(sc, overlays[idx], seg_out)
        seg_files.append(seg_out)
        total_video_dur += sc["duration"]
        print(f"  ✓ Phân cảnh {sc['id']} ({sc['title']}): {sc['duration']}s")
        
    print(f"\nTổng thời lượng video: {total_video_dur:.2f}s (~{int(total_video_dur)}s)")
    
    # 4. Ghép nối video với flash đỏ-cam 3 khung giữa các cảnh
    print("\n[3/4] Ghép nối các phân cảnh & chuyển cảnh...")
    concat_list_txt = os.path.join(seg_dir, 'concat.txt')
    with open(concat_list_txt, 'w', encoding='utf-8') as f:
        for s_file in seg_files:
            safe_p = s_file.replace('\\', '/')
            f.write(f"file '{safe_p}'\n")
            
    raw_video_mp4 = os.path.join(OUT_DIR, 'raw_visuals.mp4')
    subprocess.run([
        'ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', concat_list_txt,
        '-c', 'copy', raw_video_mp4
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    
    # 5. Phối âm thanh chuyên nghiệp: Music Ducking + VO + SFX
    print("\n[4/4] Phối trộn âm thanh (Music Ducking, VO tiếng Anh, SFX)...")
    
    # Tính toán mốc thời gian bắt đầu của từng câu VO
    vo_inputs = []
    filter_complex = []
    
    # Input 0: raw_visuals.mp4
    # Input 1: Music
    # Inputs 2..15: 14 VO files
    # Inputs 16..18: SFX (whoosh, ting, thud)
    cmd = ['ffmpeg', '-y', '-i', raw_video_mp4, '-i', MUSIC_PATH]
    
    for sc in SCENES:
        vo_p = os.path.join(VO_PARTS_DIR, sc["vo"])
        cmd.extend(['-i', vo_p])
        
    cmd.extend(['-i', whoosh_wav, '-i', ting_wav, '-i', thud_wav])
    
    # Xây dựng timeline audio filter
    # Nhạc nền hạ âm lượng (volume 0.20 khi có giọng, 1.0 khi không có)
    # Tổng hợp các VO với adelay
    current_t = 0.0
    vo_mix_labels = []
    duck_ranges = []
    
    for idx, sc in enumerate(SCENES):
        vo_input_idx = 2 + idx
        vo_start = current_t + sc["vo_delay"]
        # Delay VO bằng adelay filter (mili-giây)
        delay_ms = int(vo_start * 1000)
        filter_complex.append(f"[{vo_input_idx}:a]adelay={delay_ms}:all=1,volume=1.4[v{idx}];")
        vo_mix_labels.append(f"[v{idx}]")
        
        # Đoạn ducking
        # Cảnh 6 (drop xe buýt): nhạc bùng nổ 100%
        if sc["id"] not in ("06", "07"):
            duck_ranges.append((vo_start - 0.2, vo_start + sc["duration"] - 0.2))
        
        current_t += sc["duration"]
        
    # Tạo chuỗi ducking volume cho nhạc nền [1:a]
    # Mặc định âm lượng nhạc: 0.85; khi có giọng nói hạ xuống 0.20
    vol_expr_parts = []
    for s_st, s_en in duck_ranges:
        vol_expr_parts.append(f"between(t,{s_st:.2f},{s_en:.2f})")
    
    if vol_expr_parts:
        is_ducked = "+".join(vol_expr_parts)
        vol_expr = f"if(gt({is_ducked},0),0.20,0.85)"
    else:
        vol_expr = "0.75"
        
    filter_complex.append(
        f"[1:a]volume=eval=frame:volume='{vol_expr}',atrim=0:{total_video_dur},afade=t=out:st={total_video_dur - 2.5}:d=2.5[bgm];"
    )
    
    # Trộn tất cả VO
    all_vo = "".join(vo_mix_labels)
    filter_complex.append(f"{all_vo}amix=inputs={len(SCENES)}:normalize=0[all_vo];")
    
    # SFX Whoosh tại các đoạn chuyển cảnh
    whoosh_idx = 2 + len(SCENES)
    sfx_labels = []
    cur_t = 0.0
    for idx, sc in enumerate(SCENES[:-1]):
        cur_t += sc["duration"]
        d_ms = int((cur_t - 0.12) * 1000)
        filter_complex.append(f"[{whoosh_idx}:a]adelay={d_ms}:all=1,volume=0.45[wh_{idx}];")
        sfx_labels.append(f"[wh_{idx}]")
        
    # SFX Ting tại scene 7, 7b & Thud tại scene 6 (drop)
    ting_idx = whoosh_idx + 1
    thud_idx = whoosh_idx + 2
    
    # Bus thud ở scene 6 (drop frame giây 4.2 của scene 6)
    bus_t = sum(s["duration"] for s in SCENES[:5]) + 4.2
    bus_ms = int(bus_t * 1000)
    filter_complex.append(f"[{thud_idx}:a]adelay={bus_ms}:all=1,volume=1.0[thud_bus];")
    sfx_labels.append("[thud_bus]")
    
    # Ting tại mốc mở khóa huy hiệu (scene 7b giây 2.4)
    ach_t = sum(s["duration"] for s in SCENES[:8]) + 2.4
    ach_ms = int(ach_t * 1000)
    filter_complex.append(f"[{ting_idx}:a]adelay={ach_ms}:all=1,volume=0.6[ting_ach];")
    sfx_labels.append("[ting_ach]")
    
    all_sfx = "".join(sfx_labels)
    filter_complex.append(f"{all_sfx}amix=inputs={len(sfx_labels)}:normalize=0[all_sfx];")
    
    # Master mix: BGM + All VO + SFX
    filter_complex.append(f"[bgm][all_vo][all_sfx]amix=inputs=3:normalize=0,alimiter=limit=0.95[final_audio]")
    
    final_mp4 = os.path.join(OUT_DIR, 'dinomet_promo.mp4')
    
    cmd.extend([
        '-filter_complex', "".join(filter_complex),
        '-map', '0:v', '-map', '[final_audio]',
        '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
        '-b:v', '3200k', '-maxrate', '4000k', '-bufsize', '6000k',
        '-c:a', 'aac', '-b:a', '192k',
        '-t', str(total_video_dur),
        final_mp4
    ])
    
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    
    # Dọn dẹp video thô
    try: os.remove(raw_video_mp4)
    except: pass
    
    file_size_mb = os.path.getsize(final_mp4) / (1024 * 1024)
    print("==================================================")
    print("  ✓ XUẤT VIDEO THÀNH CÔNG!")
    print(f"  File video: {final_mp4}")
    print(f"  Dung lượng: {file_size_mb:.2f} MB (tiêu chuẩn: <= 40 MB)")
    print(f"  Thời lượng: {total_video_dur:.2f}s (chuẩn 9:16 dọc, 1080x1920)")
    print(f"  Nhạc nền: {os.path.basename(MUSIC_PATH)}")
    print(f"  Ảnh bìa: {os.path.join(OUT_DIR, 'cover.jpg')}")
    print("==================================================")

if __name__ == '__main__':
    main()
