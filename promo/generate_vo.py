#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
promo/generate_vo.py
Tạo file giọng đọc tiếng Anh bằng edge-tts cho DINOMET Promo Video.
Xuất promo/vo.mp3 và promo/vo_timing.json
"""

import asyncio, os, json, subprocess
import edge_tts

HERE = os.path.dirname(os.path.abspath(__file__))
VO_DIR = os.path.join(HERE, 'vo_parts')
os.makedirs(VO_DIR, exist_ok=True)

VOICE = "en-US-GuyNeural"
RATE = "+5%"

LINES = [
    {"id": "01", "scene": "1", "text": "Every rep. Every meal. Every metric.", "card": "DINOMET"},
    {"id": "02", "scene": "2", "text": "Meet DINOMET — your coach, in your pocket.", "card": "Your coach. In your pocket."},
    {"id": "03", "scene": "3", "text": "Know how ready you are before you train.", "card": "Readiness score"},
    {"id": "04", "scene": "4", "text": "Log every set in seconds.", "card": "Log in seconds"},
    {"id": "05", "scene": "5", "text": "Machine taken? Swap it in one tap. Your coach still sees everything.", "card": "One-tap swap"},
    {"id": "06", "scene": "6", "text": "Finish strong — and see what you really lifted. Yeah… that's a whole bus.", "card": "50 kg… 400 kg… 11,400 kg = 1 BUS"},
    {"id": "07", "scene": "6b", "text": "Run it all the way — from Long Biên bridge to the whole S-shape.", "card": "1,700 km"},
    {"id": "08", "scene": "7", "text": "Level up — from iced coffee… to the bronze drum.", "card": "6 tiers"},
    {"id": "09", "scene": "7b", "text": "Forty-eight badges to chase. Collect them all.", "card": "48 badges"},
    {"id": "10", "scene": "8", "text": "Eat to a plan built just for you.", "card": "Nutrition, personalised"},
    {"id": "11", "scene": "9", "text": "Track your strength, your body, your pace — week by week.", "card": "Progress you can see"},
    {"id": "12", "scene": "10", "text": "Dark or light. Your look. Your call.", "card": "Dark / Light"},
    {"id": "13", "scene": "11", "text": "And your coach is always in the loop.", "card": "Real coach. Real feedback."},
    {"id": "14", "scene": "12", "text": "DINOMET. Metric-driven coaching. Your move.", "card": "DINOMET · Coached by Dino · DM to join"}
]

async def generate_line(item):
    out_file = os.path.join(VO_DIR, f"vo_{item['id']}.mp3")
    comm = edge_tts.Communicate(item["text"], voice=VOICE, rate=RATE)
    await comm.save(out_file)
    # Get exact duration via ffprobe
    res = subprocess.run([
        'ffprobe', '-v', 'error', '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1', out_file
    ], capture_output=True, text=True)
    dur = float(res.stdout.strip())
    item["file"] = out_file
    item["duration"] = dur
    print(f"Generated VO {item['id']} ({dur:.2f}s): \"{item['text']}\"")

async def main():
    print(f"Bắt đầu tạo giọng đọc bằng edge-tts ({VOICE}, rate={RATE})...")
    for item in LINES:
        await generate_line(item)
    
    # Tạo khoảng lặng 0.35s
    silence_file = os.path.join(VO_DIR, "silence_035.mp3")
    subprocess.run([
        'ffmpeg', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono',
        '-t', '0.35', '-q:a', '9', '-acodec', 'libmp3lame', silence_file
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    
    # Ghép toàn bộ vào promo/vo.mp3
    concat_list = os.path.join(VO_DIR, "concat.txt")
    with open(concat_list, "w", encoding="utf-8") as f:
        for idx, item in enumerate(LINES):
            f.write(f"file '{item['file'].replace('\\', '/')}'\n")
            if idx < len(LINES) - 1:
                f.write(f"file '{silence_file.replace('\\', '/')}'\n")
    
    combined_vo = os.path.join(HERE, "vo.mp3")
    subprocess.run([
        'ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', concat_list,
        '-c', 'copy', combined_vo
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    
    # Get total duration
    res = subprocess.run([
        'ffprobe', '-v', 'error', '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1', combined_vo
    ], capture_output=True, text=True)
    total_dur = float(res.stdout.strip())
    print(f"\n=> Đã tạo xong promo/vo.mp3 tổng thời lượng: {total_dur:.2f}s")
    
    # Tính timeline từng câu
    current_time = 0.0
    for idx, item in enumerate(LINES):
        item["start"] = current_time
        item["end"] = current_time + item["duration"]
        current_time += item["duration"] + (0.35 if idx < len(LINES) - 1 else 0.0)
    
    timing_file = os.path.join(HERE, "vo_timing.json")
    with open(timing_file, "w", encoding="utf-8") as f:
        json.dump(LINES, f, ensure_ascii=False, indent=2)
    print(f"=> Đã lưu timing: {timing_file}")

if __name__ == '__main__':
    asyncio.run(main())
