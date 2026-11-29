# DINOMET — Clip quảng cáo app (75–80s, dọc 9:16, tiếng Anh)

Phân công: Claude viết kịch bản (file này) · AG quay màn hình tự động + dựng · Dino tạo giọng đọc + nhạc, duyệt.

## Quy tắc
- Dữ liệu DEMO trong fake_supabase (tên giả, số đẹp), KHÔNG dùng dữ liệu khách thật, KHÔNG quay Supabase dashboard.
- Quay bằng Playwright: viewport 390×844, deviceScaleFactor 3, dark mode (trừ cảnh 10), record video từng cảnh, thao tác chậm rõ (chạm có vòng tròn chỉ điểm).
- Xuất 1080×1920, 30fps, H.264 (-preset veryfast), ≤ 40 MB.
- Chữ trên màn: tiếng Anh, Be Vietnam Pro / Barlow Condensed, đặt trong vùng an toàn (cách trên 250px, dưới 400px, phải 150px).
- Cắt nhanh theo nhịp nhạc, zoom nhẹ (1.0→1.08) vào chi tiết, chuyển cảnh flash đỏ-cam 3 khung.
- **Giọng đọc:** AG tự tạo bằng `edge-tts` (pip), giọng `en-US-AndrewMultilingualNeural` (dự phòng `en-US-GuyNeural`), rate +5%, mỗi câu 1 file rồi ghép, ngắt 0,35s. Lưu `promo/vo.mp3`.
- **Nhạc:** AG tự chọn 1 bài ngầu, nhịp nhanh (trap/phonk/sport, 120–150 BPM) trong `C:\Users\ADMIN\Documents\Dino Production\` (tìm *.mp3/*.wav ở các thư mục con, ưu tiên thư mục nhạc/kho). Ghi tên bài đã chọn vào báo cáo. Cắt nhạc theo phách (beat), drop rơi đúng cảnh 6.
- Nhạc giảm còn ~20% khi có giọng (ducking). Không commit file âm thanh.
- Tông: vui, tự tin, hơi "flex" — có hiệu ứng âm thanh nhỏ (whoosh khi chuyển, "ting" khi mở huy hiệu = lấy chính âm WebAudio của app ghi lại hoặc tổng hợp bằng ffmpeg sine).
- Phụ đề tiếng Anh burn-in theo đúng lời đọc.

## Kịch bản

| # | Thời gian | Hình (từ app) | Lời đọc (VO) | Chữ trên màn |
|---|---|---|---|---|
| 1 | 0–4s | Màn đăng nhập động DINOMETRIC, logo quét sáng | Every rep. Every meal. Every metric. | DINOMET |
| 2 | 4–9s | Màn Hôm nay: lời chào, thẻ buổi tập có banner | Meet DINOMET — your coach, in your pocket. | Your coach. In your pocket. |
| 3 | 9–16s | Check-in sẵn sàng: kéo thanh ngủ/đau cơ/stress/năng lượng → điểm xanh | Know how ready you are before you train. | Readiness score |
| 4 | 16–25s | Phiếu tập: nhập kg/rep, tick hiệp, đồng hồ nghỉ | Log every set in seconds. | Log in seconds |
| 5 | 25–31s | Bấm "Đổi bài" → bottom sheet → chọn bài khác | Machine taken? Swap it in one tap. Your coach still sees everything. | One-tap swap |
| 6 | 31–40s | MONTAGE quy đổi (drop nhạc): số tạ chạy lên, mỗi phách đổi hình eq/ — bao gạo → xe máy → con trâu → xe ba gác → xe bán tải → XE BUÝT nảy to + confetti | Finish strong — and see what you really lifted. Yeah… that's a whole bus. | 50 kg… 400 kg… 11,400 kg = 1 BUS |
| 6b | 40–45s | MONTAGE km: cầu Long Biên → Bến Thành → Hồ Tây → hải đăng Vũng Tàu → chữ S phát sáng | Run it all the way — from Long Biên bridge to the whole S-shape. | 1,700 km |
| 7 | 45–53s | Thành tựu: 6 cấp bậc bật lần lượt theo phách (cà phê sữa đá → bánh mì → xe máy → đèn lồng → Fansipan → TRỐNG ĐỒNG to rực), mỗi cấp 1 tiếng "ting" | Level up — from iced coffee… to the bronze drum. | 6 tiers |
| 7b | 53–58s | Lưới huy hiệu cuộn nhanh, 9 huy hiệu nhóm nhảy ra 3×3, modal "Badge unlocked" | Forty-eight badges to chase. Collect them all. | 48 badges |
| 8 | 58–65s | Tab Ăn: mục tiêu ngày, check bữa Đúng/Gần đúng (+ nếu 023 đã có: kho công thức lướt nhanh hình food/) | Eat to a plan built just for you. | Nutrition, personalised |
| 9 | 65–72s | Biểu đồ: e1RM tăng, cân nặng giảm, phase markers; Công cụ (tính tạ, pace, WOD ngẫu nhiên lăn xúc xắc) | Track your strength, your body, your pace — week by week. | Progress you can see |
| 10 | 72–76s | Đổi Tối ↔ Sáng nhanh 2 lần + đổi ảnh đại diện | Dark or light. Your look. Your call. | Dark / Light |
| 11 | 76–83s | Phía coach: hộp việc có cờ, danh sách khách có avatar, xem thành tựu khách | And your coach is always in the loop. | Real coach. Real feedback. |
| 12 | 83–90s | End card: logo DINOMET + nền động đăng nhập | DINOMET. Metric-driven coaching. Your move. | DINOMET · Coached by Dino · DM to join |

(Khi DINO-023 xong có thể chèn cảnh "350 healthy Vietnamese recipes" thay cảnh 10.)

## Lời đọc liền mạch (Dino dán vào công cụ tạo giọng)
Every rep. Every meal. Every metric.
Meet DINOMET — your coach, in your pocket.
Know how ready you are before you train.
Log every set in seconds.
Machine taken? Swap it in one tap. Your coach still sees everything.
Finish strong — and see what you really lifted. Yeah… that's a whole bus.
Run it all the way — from Long Biên bridge to the whole S-shape.
Level up — from iced coffee… to the bronze drum.
Forty-eight badges to chase. Collect them all.
Eat to a plan built just for you.
Track your strength, your body, your pace — week by week.
Dark or light. Your look. Your call.
And your coach is always in the loop.
DINOMET. Metric-driven coaching. Your move.

Giọng gợi ý: nam, trầm, tự tin, kiểu quảng cáo thể thao; tốc độ vừa, ngắt 0,5s giữa các câu.

## AG làm
1. `promo/capture.py`: quay 12 cảnh như bảng (dữ liệu demo), lưu `promo/clips/01.mp4…12.mp4`.
2. `promo/build.py` (ffmpeg): đo độ dài từng câu trong vo.mp3 (dò khoảng lặng) → khớp cảnh theo câu; ghép, zoom, flash, chữ, phụ đề, ducking nhạc → `promo/out/dinomet_promo.mp4` + 1 ảnh bìa `promo/out/cover.jpg`.
3. Nếu chưa có vo.mp3/music.mp3: dựng bản nháp theo thời gian trong bảng, không tiếng.
4. Không commit thư mục promo/clips, promo/out, file âm thanh.
