# PROMPT BÀN GIAO — DINO COACH ONLINE (phiên 23/11/2026)

> Dán toàn bộ khối này vào phiên mới (Claude, ChatGPT hoặc Antigravity) để tiếp tục đúng chỗ.

## Bối cảnh
Tôi là Dino (Ngô Đức Anh), Head Coach. Tôi xây **DINO Coach Online**: công cụ coaching online miễn phí cho < 10 khách, là **phần 2 trong repo `dino-tracking`** (thư mục `/coach/`), tách khỏi app tracking cá nhân ở thư mục gốc. Stack: vanilla HTML/CSS/JS (không rebuild) + Supabase Free (Auth, Postgres + RLS, Storage, Realtime). Agent code: Antigravity. Tôi là UAT. Quy trình: PROPOSED → AUTHORIZED → IMPLEMENTING → IMPLEMENTED → VERIFIED → UAT → LOCKED; commit/push/merge/deploy tách riêng.
Nguyên tắc: hiểu hệ thống trước; nghiệp vụ trước sở thích kỹ thuật; thay đổi nhỏ nhất; kiểm chứng trước khi báo xong. Hệ thống chỉ GỢI Ý (TDEE, macro, corrective, tăng tải) — Coach duyệt.

## Tài liệu (Project "Chuyên môn" + `dino-coach-handoff.zip`)
- Đặc tả: Claude Doc "DINO Coach Online — Đặc tả quy trình & sản phẩm" (9 mục).
- Brief: `DINO-006` … `DINO-010`, `DINO-011-013`.
- Migration (thứ tự chạy): `0001_dino_coach_schema` → `0002_exercise_library_seed` → `0003_dino_core_exercises` → `0004_nutrition_library`  → `0005_exercise_images` → `0006_program_templates` → `0007_alerts` (010) → `0008_checkins_reviews` (012) → `0009_tracked_lifts` (013) → `0010_packages` (014).
- Code: `formulas.js` + `formulas.test.mjs` (13 test pass).
- Nội dung khách: `DINO_Coach_noi_dung_khach.md` (hồ sơ, 7 câu sàng lọc, check-in, tin nhắn mẫu).
- Kho duyệt: `DINO_Coach_Kho_bai_tap_va_meal_plan.xlsx`; bộ sinh lại SQL: `generator/` (`exercises_data.py`, `foods_data.py`, `programs_data.py`, `build.py`).

## FINAL (đã chốt)
- Hướng: mở rộng DINO Tracking + Supabase, không dùng app thương mại / AppSheet.
- Chung repo, 2 phần: `/` cá nhân (LocalStorage, giữ nguyên) · `/coach/` dạy khách (manifest + service worker riêng).
- Supabase project MỚI, không dùng lại project cũ bị pause. Tắt sign-up; mời khách qua Dashboard; khách mới tự gán cho coach duy nhất.
- MVP = DINO-006 → 010. Thứ tự: 006 → (007 ‖ 008) → 009 → 010 → 011 → 012 → 013.
- AG gọi `formulas.js`, không tự viết lại công thức.
- Hồ sơ khách bám phiếu giấy BFS "Thông tin cá nhân của khách hàng" + 7 câu sàng lọc (đã thêm cột vào 0001, chạy lại toàn bộ test pass). Đề xuất bổ sung 7 câu sàng lọc vào phiếu giấy BFS.

## Đã kiểm chứng (Postgres 16 local, giả lập auth Supabase)
- 0001: khách không xem/ghi dữ liệu của nhau, không tạo giáo án, không tự nâng role; coach thấy khách của mình; set role coach từ SQL Editor được.
- 0002–0004, 0006: nạp được; 171 bài tập, 89 thực phẩm, 32 mẫu bữa, 6 thực đơn ngày, 3 mẫu giáo án; không tham chiếu hỏng.
- `formulas.js`: 13/13 test.
- Code `coach/` (DINO-006 + phần lớn DINO-007): test trình duyệt 15/15 với Supabase giả lập; chưa test link mời, RLS thật, PWA trên điện thoại. Còn thiếu ở 007: ảnh tiến trình + ảnh phiếu InBody.
- Ghi chú nội bộ coach chuyển sang bảng riêng `coach_notes` (0001) — khách không đọc được kể cả gọi API (test Postgres pass).

## PROPOSED (chờ tôi duyệt)
Toàn bộ brief 006–013, migration 0001–0006, `formulas.js`, nội dung khách, kho bài tập / thực phẩm / mẫu bữa / giáo án.

## OPEN
1. Hosting: Vercel Hobby có thể cấm dùng thương mại → kiểm tra điều khoản; phương án thay: Cloudflare Pages.
2. Tên thương hiệu hiển thị cho khách.
3. Giá trị dinh dưỡng là ước tính, **chưa tra từng món** — tôi đối chiếu Bảng TPTP Việt Nam trước khi dùng.
4. Tên Anh bài tập chưa đối chiếu danh sách thật free-exercise-db → bài không khớp sẽ thiếu ảnh.
5. Video bài tập: đang là link tìm YouTube, thay dần bằng video của tôi.
6. Thông báo đẩy cho khách: sau MVP.

## Việc tiếp theo
- Tôi: duyệt đặc tả + nội dung khách; sửa kho trong Excel; chốt OPEN 1–2.
- Antigravity (khi rảnh): nhận `DINO-006_brief.md` + thư mục `coach/` (code DINO-006 Claude đã viết, 8/8 test giao diện pass với Supabase giả lập — xem `coach/README_DINO-006.md`) + lệnh `DINO-006 AUTHORIZED` → review, tích hợp, UAT với Supabase thật.
- Phiên Claude kế tiếp: hỗ trợ tôi làm 7 bước Supabase của DINO-006 (từng bước, có vị trí nút), review báo cáo AG, sinh lại SQL khi tôi sửa Excel.

## DINO-009 — Giáo án theo chu kỳ — DEPLOYED production 28/11/2026 (dcoach-v10, Dino UAT đạt)
- File mới: `coach/js/lib/plan.js` (hàm thuần: ngày buổi tập, sinh tuần 2…N qua `formulas.generateWeek` + deload tuần cuối, mẫu ↔ cây, corrective từ OHSA 4 bước, chèn chạy compromised HYROX), `coach/js/lib/planStore.js` (đọc/ghi Supabase; lưu buổi theo kiểu chỉ sửa phần thay đổi, giữ id để set_logs của DINO-010 không bị xóa dây chuyền), `views/coach/plan.js` (chương trình → giai đoạn → lưới tuần × buổi; áp mẫu, sinh tuần, chép tuần, phát hành/thu hồi, lưu thành mẫu, đổi ngày bắt đầu tự dời lịch), `views/coach/session.js` (soạn buổi: 9 loại khối, chọn bài từ thư viện, kg/%1RM/RPE, quy tắc tăng tải, ↑↓✕), `views/client/plan.js` (tab "Lịch tập" theo tuần + xem buổi chỉ đọc).
- Sửa: `app.js` (4 route), `sw.js` v8, trang chi tiết khách (nút "Giáo án tập luyện →"), trang khách (tab Lịch tập + buổi hôm nay).
- Không cần migration mới (dùng bảng có sẵn từ 0001 + 0006).
- Test: plan.test.mjs 7/7, e2e_plan.py 28/28; chạy lại 006–008: 13+6+15+5+17+16 đều đạt (tổng 107/107).
- Giới hạn đã biết: khách gọi thẳng API vẫn đọc được giai đoạn nháp (app chỉ lọc ở truy vấn) — chấp nhận ở MVP. Ghi kết quả từng hiệp = DINO-010.
- Sau UAT: nút "Lưu thành mẫu" dùng hộp nhập trong app (Chrome hay chặn `prompt()` im lặng); lưu mẫu xong tự tải lại danh sách mẫu.

## DINO-010 — Phiếu buổi tập + chat + Hộp việc — DEPLOYED production 28/11/2026 (dcoach-v12, merge a8cee96; Claude UAT trên Preview với Supabase thật: đạt)
- Migration `0007_alerts.sql`: bảng `alerts` (khách chỉ đọc, coach ghi; chống trùng theo `client_id, kind, ref_key`); trigger trên `session_feedback` tự tạo cảnh báo đau và RPE ≥ 9,5 hai buổi liên tiếp; trigger trên `messages` ép tác giả = người đăng nhập và chỉ cho sửa `read_at`. Đã test trên Postgres 16 local (RLS: khách không tự tạo/đóng cảnh báo, không giả danh coach, B không thấy dữ liệu A).
- File mới: `lib/sessionLog.js` (hàm thuần: dòng ghi điền sẵn mục tiêu, so mục tiêu đạt/vượt/hụt, thống kê buổi + e1RM, gợi ý tải qua `formulas.suggestNextLoad`, hàng chờ mất mạng, đồng hồ khối), `lib/logStore.js` (Supabase: set_logs upsert theo `block_item_id,set_no`, hàng chờ `dcoach_pending_logs`, feedback, tin nhắn + Realtime, cảnh báo, áp dụng tải cho buổi sau), `views/client/log.js` (phiếu khách: ✓ từng hiệp, RPE, bài chạy tự tính pace, đồng hồ nghỉ + đồng hồ circuit/EMOM/AMRAP, hoàn thành buổi có vùng đau 1–5), `views/coach/review.js` (mục tiêu vs thực tế tô màu, khối lượng, e1RM Epley, gợi ý + "Áp dụng", "Đã xem"), `views/coach/inbox.js` (Hộp việc: cảnh báo → tin chưa đọc → buổi chưa xem; tự tính bỏ buổi tuần trước + km chạy > 110% TB 4 tuần), `views/shared/chat.js` (chat theo buổi, Realtime).
- Sửa: `app.js` (route /coach/inbox, /coach/review/:id; phiếu khách chuyển sang log.js; tự đồng bộ khi có mạng), `sw.js` v11, `coach.css` (`[hidden]` luôn ẩn), tab Hộp việc bật, link "Xem kết quả khách ghi" ở màn soạn buổi, Lịch tập khách có ✓ Đã tập + số tin mới.
- Quyết định: điền sẵn `reps_min` (không phải max) để khách không sửa số thì không kích hoạt tăng tải. RPE từng hiệp dùng ô chọn 6–10 (gọn hơn nút trên điện thoại).
- Test: sessionLog 7/7, e2e_log 31/31 (2 tab realtime, mất mạng, gợi ý +5 kg, cảnh báo, bảo mật API); toàn bộ: 146/146.
- Sau UAT: sửa gửi chat bằng Ctrl+Enter (`requestSubmit()` không có submitter làm nút null).

## DINO-011 — Dinh dưỡng — DEPLOYED production 28/11/2026 (dcoach-v14, merge e374abd; Claude UAT trên Preview: đạt)
- Không cần migration: dùng `foods`, `nutrition_targets`, `meal_slots`, `meal_options`, `meal_checks` (0001) + `meal_templates`, `day_plan_templates`, unique `foods.name_vi` (0004). RLS có sẵn: coach ghi mục tiêu/thực đơn, khách chỉ đọc; khách ghi `meal_checks`; ảnh bữa ăn ở `progress/<client_id>/meals/`.
- File mới: `lib/nutrition.js` (hàm thuần: cân/FFM mới nhất, đề xuất mục tiêu qua `formulas.bmrAuto/tdee/nutritionTargets`, carb tự tính, mục tiêu từng bữa, tổng/✓✗ qua `optionTotals/optionFits`, gợi ý 3 phương án đạm + tinh bột + rau bước 0,5, áp thực đơn mẫu nhân hệ số làm tròn 0,5, đọc CSV, tuân thủ), `lib/nutritionStore.js`, `views/coach/nutrition.js` (mục tiêu → duyệt; thực đơn: áp mẫu cả ngày, tạo 4 bữa, % kcal, + phương án tay, gợi ý, từ mẫu bữa; nhật ký ăn 7 ngày có ảnh), `views/coach/foods.js` (kho món: tìm, thêm/sửa/xóa, dán CSV xem trước, trùng tên = cập nhật), `views/client/eat.js` (tab Ăn: mục tiêu ngày, tuân thủ 7 ngày, mỗi bữa chọn phương án + Đúng/Gần đúng/Lệch + ảnh + ghi chú, xem ngày trước).
- Sửa: `app.js` (3 route), `sw.js` v13, tab "Ăn" cho khách, nút "Dinh dưỡng →" ở trang khách, link "Kho món ăn" ở Thư viện.
- Kiểm tay 3 khách mẫu (nutrition.test.mjs): Nam 30t/175/80 giảm mỡ ×1,375 → BMR 1749, TDEE 2405, 1980 kcal P176 C175 F64; Nữ 28t/160/55 tăng cơ ×1,55 → 1249/1936/2080; FFM 60 recomp ×1,725 → Katch 1666/2874/2870.
- Test: nutrition 7/7, e2e_nutrition 24/24; toàn bộ 177/177.
- Sau UAT: nhãn ✗ ghi rõ lý do lệch khung (`fitReason`: thừa/thiếu % kcal, thiếu đạm).

## DINO-011b — Giao diện "kính tối ánh màu" + Buổi kế tiếp — DEPLOYED production 28/11/2026 (dcoach-v16, merge be80d61)
- Bản mẫu Dino chốt: https://claude.ai/artifact/Xt1McUsfGyJnfKH7Pu2odm (4 màn hình, chọn màu bằng chấm + thanh kéo).
- Nguyên tắc: nền đen nhám, thẻ kính có viền gradient mảnh, vệt màu loang cố định phía sau; KHÔNG khối màu đặc — nút chính / tab đang chọn / ✓ / "Đúng" dùng lớp `.btn--primary` / `.soft` = nền tối + ánh màu nhạt bên trong + viền gradient + chữ sáng cùng tông + quầng sáng mờ. Font Be Vietnam Pro.
- Màu: mọi màu suy ra từ 1 biến CSS `--h` (sắc độ 0–359): `--a1` nhấn, `--a2` (+38°), `--a3` (−34°, nhạt), `--tint` chữ ánh màu, trạng thái `--ok/--warn/--danger` cùng tông, phân biệt bằng độ đậm + ký hiệu (✓ ≈ ✕, ↑ ↓, ⚠). Người dùng chọn ở Hồ sơ (khách) / trang chủ (coach): 5 màu nhanh + thanh kéo; lưu `localStorage.dcoach_hue` (từng máy), áp trước khi vẽ bằng script nhỏ trong `index.html`.
- File: mới `lib/theme.js`; viết lại `css/coach.css`; `ui.js` thanh tab nổi có biểu tượng (tab đang chọn hiện chữ; mục `also` để phiếu tập sáng tab Lịch tập); bỏ màu gán cứng ở review/nutrition/inbox/plan/log/eat/chat (sửa luôn lỗi `var(--accent)` không tồn tại làm bong bóng chat trong suốt).
- Trang Hôm nay (khách) viết lại: thẻ BUỔI HÔM NAY / TẬP BÙ / BUỔI KẾ TIẾP theo `plan.pickNext` (ưu tiên buổi hôm nay → buổi lỡ trong tuần → buổi sắp tới), nhắc tập bù, 3 ô Tập 7 ngày / Ăn 7 ngày / Cân TB tuần (↓↑), thẻ Ăn hôm nay, tin mới của coach. `planStore.publishedSessions`.
- Test: plan 8/8 (+pickNext), e2e_theme 12/12 (mới); sửa e2e_plan/e2e_log/e2e_nutrition theo trang Hôm nay mới; toàn bộ 42 + 151 = 193/193. `sw.js` v15.
- Sau UAT: tab Thư viện sáng cả ở Kho món ăn; thẻ Ăn "đủ bữa hôm nay ✓"; `sw.js` v16.

## DINO-012 — Check-in tuần + đề xuất kcal + báo cáo giai đoạn — Claude UAT trên Preview: đạt (28/11/2026, commit 47a8b1a, dcoach-v17); migration 0008 đã chạy
- Migration `0008_checkins_reviews.sql` (test Postgres 16 local): `weekly_checkins` + `sessions_pct, eat_pct, replied_at, updated_at`; `phase_reviews` + `coach_agreed_at, client_agreed_at, updated_at`. Trigger: khách không ghi `coach_reply`; coach không sửa câu trả lời của khách; mỗi bên chỉ ghi phần mình trong báo cáo; đủ 2 bên đồng ý → `status='agreed'`; coach sửa tóm tắt/quyết định sau khi khách đồng ý → khách đồng ý lại (khách sửa nhận xét KHÔNG làm mất đồng ý của coach).
- File mới: `lib/checkin.js` (hàm thuần: tuần cần check-in T7/CN tuần này, T2/T3 tuần trước; cân TB từng tuần qua `formulas.weeklyAvg`; % buổi/% ăn tuần; đề xuất kcal qua `formulas.kcalAdjustment` + mục tiêu mới (carb tự tính); `phaseReport` đầu–cuối cân/eo/mông/SMM/PBF/FFM, ảnh chính diện 2 mốc, top 3 tăng 1RM (tuần 1–2 vs 2 tuần cuối), km, buổi xong/đến hạn, ăn TB, nhắc thiếu dữ liệu cuối giai đoạn), `lib/checkinStore.js` (+ `createNextPhase`: chép tuần 1, sinh tuần sau, bản nháp), `views/client/checkin.js`, `views/coach/checkin.js` (+ danh sách check-in của 1 khách), `views/shared/phaseReport.js` (route `/phase/:id` cho cả 2 vai).
- Sửa: chat dùng chung theo ngữ cảnh (`session` / `checkin` / `phase`); Hôm nay khách có thẻ CHECK-IN TUẦN, "Coach đã trả lời", BÁO CÁO GIAI ĐOẠN; Lịch tập khách + Giáo án coach có nút báo cáo; trang khách của coach có "Check-in tuần"; Hộp việc có "Check-in chờ trả lời" + "Tin khác chưa đọc"; `sw.js` v17.
- Kịch bản UAT brief đã test: cân đứng 2 tuần + ăn ≥ 80% → −150 kcal (1900 → 1750, C 191); ăn 70% → "Cần trao đổi", không đề xuất.
- Test: checkin 4/4, e2e_checkin 24/24; toàn bộ 46 + 175 = 221/221.

## DINO-013 — Dashboard + bảng tổng nhóm + xuất CSV — DEPLOYED production 28/11/2026 (dcoach-v19, merge 5dbbd16). DINO-012 DEPLOYED (merge c2d6db0, dcoach-v17)
- Quyết định: biểu đồ SVG tự vẽ (`lib/charts.js`) thay Chart.js qua CDN — không phụ thuộc mạng/CDN (PWA chạy offline, test chạy offline), màu ăn theo `--h`, nhẹ hơn ~200 KB. Không tạo view/RPC: < 10 khách → tính phía máy từ các bảng có sẵn, RLS áp dụng bình thường (thay mục 5 của brief).
- Migration `0009_tracked_lifts.sql` (test Postgres 16 local, chạy 2 lần không lỗi): bảng bài "theo dõi" — coach ghi, khách chỉ đọc, khách khác không thấy.
- File mới: `lib/charts.js` (đường theo ngày + cột theo tuần, cộng dồn/cạnh nhau, đường dọc mốc giai đoạn, điểm mang số liệu thô `data-v`), `lib/dashboard.js` (hàm thuần: bộ lọc Giai đoạn này / 3 tháng / Toàn bộ, cân + TB 7 ngày, eo/mông, SMM/FFM/PBF, 1RM Epley cao nhất mỗi tuần, khối lượng tạ theo nhóm cơ, km + pace easy (vùng tim ≤ 2), % buổi + % ăn theo tuần, dòng bảng tổng nhóm + sắp "cần chú ý", CSV BOM UTF-8, zip không nén), `lib/dashboardStore.js`, `views/shared/dashboard.js` (`#/dash/:id` coach, `#/client/dash` khách).
- Sửa: trang chủ coach thành bảng tổng nhóm (cảnh báo → tuân thủ < 70% → lâu chưa check-in; tạm dừng/kết thúc xuống cuối; mỗi dòng: giai đoạn + tuần, % tập/ăn 7 ngày, xu hướng cân 2 tuần ▲▼—, lý do cần chú ý, nút Tiến độ); trang khách của coach có "Tiến độ & biểu đồ"; tab Cơ thể của khách có "Xem biểu đồ tiến độ →"; `coach.css` thêm ô số / chip / biểu đồ; `sw.js` v18.
- Coach: "Chọn bài theo dõi" (tối đa 5, chưa chọn thì tự lấy 3 bài có tạ được ghi nhiều nhất); "Xuất CSV (.zip)" = 23 bảng của 1 khách.
- Test: dashboard 8/8, e2e_dash 27/27; toàn bộ 54 + 202 = 256/256.
- Sau UAT (dữ liệu thật Khách A: cân 84/83 → TB 83,5; 1RM goblet squat 12×12 = 16,8; khối lượng 432; xuất 23 bảng; khách bị chặn ở dashboard khách khác + không tự sửa bài theo dõi): đường TB 7 ngày chỉ 1 điểm vẫn hiện chấm; biểu đồ 1RM luôn ghi tên bài kể cả khi chỉ 1 bài; `sw.js` v19.

## DINO-014 + DINO-015 — Gói tập + Readiness & Khởi động — DEPLOYED production 28/11/2026 (dcoach-v22, merge ef6bbc5; Claude UAT trên Preview đạt; migration 0010 + 0011 đã chạy)
- DINO-014: Gói tập (buổi / thời hạn), trừ buổi PT tại chỗ, khóa app sau 3 ngày hết hạn, chế độ "Tập của tôi" cho coach.
- DINO-015: Readiness trước buổi tập (score 0–100, green/yellow/red, gợi ý điều chỉnh), Khởi động chỉnh tư thế NASM CEx 4 bước (Inhibit, Lengthen, Activate, Integrate) theo OHSA và vùng đau, bấm giờ từng bước, nhãn "Readiness thấp" trong Hộp việc.
- Sửa sau UAT: "Tập của tôi" không bị bắt điền hồ sơ khách; lưu readiness giữ nguyên trạng thái đã xem; khoảng trắng nhãn inbox; `sw.js` v22.

## DINO-016 — Tab Công cụ, sơ đồ cơ, bảng PR, âm báo nghỉ — Antigravity viết code + test (28/11/2026, dcoach-v23)
- Không có migration database.
- File mới:
  * `coach/js/lib/tools.js`: hàm thuần đổi pace ⇄ km/h, format m:ss, Riegel dự đoán giải chạy (5K, 10K, HM 21,1K, FM 42,2K), tính 1RM (Epley & Brzycki) kèm bảng % tạ (100% đến 50%), máy tính lắp đĩa tạ (đòn 20kg/15kg, đĩa 25, 20, 15, 10, 5, 2.5, 1.25 kg, báo phần dư), chọn WOD ngẫu nhiên hỗ trợ rng cố định.
  * `coach/js/lib/wods.js`: kho 51 benchmark WOD kinh điển port từ `CROSSFIT_WOD_DATABASE` (Girls, Heroes, Hyrox & Chippers) kèm phân loại, thời lượng, bài tập và tải chuẩn Rx.
  * `coach/js/views/shared/tools.js`: màn hình `#/tools` gồm 4 thẻ tương tác (Pace & Dự đoán giải chạy, 1RM & Bảng % tạ, Máy tính lắp đĩa tạ, WOD ngẫu nhiên roulette).
  * `tests/coach/tools.test.mjs`: 8 unit test kiểm thử các công thức thuần.
  * `tests/coach/e2e_tools.py`: 23 kiểm thử E2E (cổng 8781).
- Sửa:
  * `coach/js/lib/dashboard.js`: hàm `muscleSets` (nhóm chính 1 hiệp, nhóm phụ 0,5 hiệp), `frequencyMatrix14` (ma trận 10 nhóm cơ × 14 ngày), `personalRecords` (top 10 PR sức mạnh & chạy, cờ `isNew` trong 14 ngày).
  * `coach/js/views/shared/dashboard.js`: sơ đồ nhóm cơ nhiệt SVG (mặt trước & mặt sau, màu loang theo `--h` và mật độ hiệp/tuần, chạm hiện số hiệp), ma trận tần suất 14 ngày dạng bảng chấm sáng, bảng PR top 10 có nhãn "Mới".
  * `coach/js/views/client/log.js`: đồng hồ nghỉ `startRest` phát tiếng bíp ngắn (Web Audio API) + rung khi hết giờ; nút bật/tắt âm `🔔`/`🔕` lưu `localStorage.dcoach_sound`.
  * `coach/js/app.js`: đăng ký route `#/tools` (auth).
  * Điều hướng & liên kết: tab Thư viện coach (`coach/js/views/coach/library.js`, `coach/js/views/coach/home.js`) và Hồ sơ khách (`coach/js/views/client/body.js`, `coach/js/views/client/home.js`) có link "Công cụ hỗ trợ →", thanh tab sáng tương ứng.
  * `coach/sw.js`: nâng version lên `dcoach-v23`, thêm các file tools vào SHELL.
- Test: unit tests 76/76 PASS; e2e 23/23 PASS (`e2e_tools.py`); hồi quy toàn bộ e2e cũ đạt 100% (`e2e_readiness.py`, `e2e_packages.py`, `e2e_dash.py`, `e2e_log.py`).

## DINO-016b — Sửa ô nhập công cụ + sơ đồ cơ giải phẫu mới — Antigravity (28/11/2026, commit 2f66566 nhánh feature/dino-coach-016-tools, dcoach-v24)
- A1. Sửa ô nhập Công cụ:
  * Chiều rộng tối thiểu 64px, `text-align: center`, không cắt số ("42,2", "59").
  * Hiển thị dấu phẩy kiểu Việt Nam ("10,9 km/h", "21,1 km"), ô nhập chấp nhận cả `,` và `.`.
- A2. Sơ đồ cơ giải phẫu mới:
  * Port dữ liệu đa giác cơ từ `react-body-highlighter` (MIT License, lưu trong `docs/dino-coach/THIRD_PARTY.md` và `coach/js/lib/bodymap.js`).
  * SVG dáng người giải phẫu chi tiết (mặt trước + mặt sau), viewBox 0 0 1000 2220.
  * Thang màu theo `--h` với 5 mức độ (0, 1–5, 6–10, 11–15, >15 hiệp/tuần), glow nhẹ mức cao, chú thích thang màu `#bodymapLegend`.
  * Chạm bó cơ hiển thị nhãn số hiệp/tuần và số buổi, chạm chỗ trống bỏ chọn.
  * Bảng ánh xạ cơ `MUSCLE_INFO` trong `bodymap.js`.
- Service worker: nâng lên `dcoach-v24`.
- Test: `e2e_tools.py` 26/26 PASS (kiểm tra scrollWidth <= clientWidth, dấu phẩy, sơ đồ cơ, thang màu, tương tác chạm).

## DINO-017 — Buổi tập ngoài lịch (khách & coach) — Antigravity (28/11/2026, nhánh feature/dino-coach-017-adhoc, dcoach-v25)
- Nhánh `feature/dino-coach-017-adhoc` tạo từ nhánh `feature/dino-coach-016-tools`.
- B2. Migration `supabase/migrations/0012_adhoc_sessions.sql` (PROPOSED, chưa chạy):
  * `sessions.adhoc boolean not null default false`, `sessions.created_by uuid default auth.uid()`.
  * `alter column phase_id drop not null`, ràng buộc `check (adhoc = true or phase_id is not null)`.
  * RLS: khách insert/update/delete buổi `adhoc = true and mode = 'self'` của chính mình; khách ghi `session_blocks` và `block_items` của buổi ngoài lịch mình; chặn khách sửa buổi giáo án, chặn tạo buổi PT, chặn tạo cho khách khác. Kèm khối test SQL cho Claude Auditor.
- B3. Giao diện khách:
  * Nút "+ Buổi tự do" trên Hôm nay (luôn hiện, kể cả khi chưa có giáo án) và trên Lịch tập.
  * Màn tạo nhanh `#/client/adhoc/new` và sửa `#/client/adhoc/:id/edit` (`coach/js/views/client/adhoc.js`): ngày, tên mặc định "Buổi tự do dd/mm", loại buổi tập, tìm bài tập không dấu qua `loadExercises()`, sets/reps/kg hoặc distance/duration, nút "Báo coach thêm bài".
  * Lưu buổi ngoài lịch chuyển thẳng sang phiếu ghi `#/client/session/:id`.
  * Cho phép sửa/xóa buổi ngoài lịch khi chưa hoàn thành.
  * Hôm nay hiện thẻ riêng "BUỔI TỰ DO HÔM NAY". Lịch tập liệt kê mục "Buổi tự do tuần này".
- B4. Coach được biết:
  * Hộp việc (`coach/js/views/coach/inbox.js`): mục "Buổi tự tập ngoài lịch (n)" liệt kê các buổi tạo trong 7 ngày có `coach_reviewed = false`, bấm vào mở trang review, có nút "Đã xem" (kể cả chưa bấm hoàn thành).
  * Trang giáo án khách (`coach/js/views/coach/plan.js`): hiển thị mục "Buổi ngoài lịch" theo tuần, nút "+ Buổi ngoài lịch".
  * Trang chi tiết khách (`coach/js/views/coach/client.js`): nút "+ Buổi ngoài lịch" mở form tạo buổi PT tại chỗ cho khách. Khi coach ghi kết quả hoàn thành, tự động trừ 1 buổi trong gói qua `ptDeduct.js`.
  * "Tập của tôi" (coach tự tập): tạo buổi tự do bình thường.
- B5. Tách biệt số liệu:
  * `% buổi hoàn thành` (`last7`, `weekStats`, `publishedSessions`) bỏ qua `adhoc = true` — không bị kéo giảm tuân thủ.
  * Khối lượng tạ, km, pace, 1RM, PR, sơ đồ cơ giải phẫu, ma trận tần suất tính đầy đủ buổi ngoài lịch.
  * Buổi ngoài lịch không bị đánh "bỏ lỡ" (`missedLastWeek` bỏ qua `adhoc`).
- Kỹ thuật & Service Worker:
  * `coach/sw.js` nâng lên `dcoach-v25`, thêm `views/client/adhoc.js` vào SHELL.
  * `tests/coach/fake_supabase.js`: hỗ trợ RLS insert/update/delete/upsert cho adhoc sessions và blocks/items của client.
  * `tests/coach/adhoc.test.mjs`: unit test kiểm tra `dayNoFromDate`, `defaultAdhocTitle`, lọc adherence bỏ adhoc, `missedLastWeek` bỏ adhoc (81/81 test pass).
  * `tests/coach/e2e_adhoc.py` (cổng 8782): 20/20 checks PASS.
  * Hồi quy toàn bộ test suites: 81 unit tests + 11 test suites E2E đạt 100% PASS.


## DINO-018 — Thương hiệu DINOMET (tên app + logo + icon điện thoại + màu đỏ mặc định) — Antigravity (28/11/2026, nhánh feature/dino-coach-017-adhoc, dcoach-v26)
- Không migration, không đụng app cá nhân.
- Tài sản thương hiệu trong `coach/icons/`:
  * `icon-192.png`, `icon-512.png` (cập nhật), `icon-maskable-512.png`, `apple-touch-icon.png` (180px), `favicon-32.png`.
  * `logo-mark.png` (logo D trắng trong suốt, 24px ở đầu trang khách & coach), `logo-wordmark.png`, `logo-full.png` (dùng ở trang Đăng nhập / Quên MK / Đặt MK).
- Cấu hình & Giao diện:
  * `coach/manifest.json`: `name` = "DINOMET", `short_name` = "DINOMET", `background_color` = "#120306", `theme_color` = "#7a0c16", 3 icons (192, 512, maskable 512).
  * `coach/index.html`: `<title>DINOMET</title>`, favicon, apple-touch-icon, apple-mobile-web-app-title, theme-color `#7a0c16`, inline script áp hue mặc định 355.
  * `coach/css/coach.css`: `:root { --h: 355; }`.
  * `coach/js/lib/theme.js`: `DEFAULT_HUE = 355`, `PRESETS` có 'Đỏ DINOMET' đứng đầu (6 swatches).
  * `coach/js/views/auth.js`: thay chữ "DINO Coach" bằng ảnh `logo-full.png` có `alt="DINOMET"`.
  * `coach/js/views/client/home.js` & `coach/js/views/coach/home.js`: logo-mark 24px cạnh lời chào, văn bản hướng dẫn đổi thành "thêm DINOMET vào màn hình chính".
  * `coach/sw.js`: nâng version lên `dcoach-v26`, thêm đầy đủ 8 file icon/logo vào SHELL cache.
- Kiểm thử:
  * `tests/coach/theme.test.mjs`: kiểm tra DEFAULT_HUE 355, 6 presets, clampHue, manifest.json và các file icon tồn tại (86/86 unit test pass).
  * `tests/coach/e2e_theme.py`: kiểm tra logo login, manifest DINOMET, default hue 355, 6 swatches, logo-mark đầu trang (16/16 checks pass).


## DINO-019 — Giao diện DINOMET v2 (UI/UX) + icon mới — Antigravity (29/11/2026, nhánh feature/dino-coach-019-ui-v2, dcoach-v27)
- Không migration, không đổi logic hay dữ liệu, không đụng app cá nhân.
- Tài sản icon & font:
  * 6 icon mới do Claude đặt sẵn trong `coach/icons/`: `apple-touch-icon.png`, `favicon-32.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `logo-mark.png` (cập nhật).
  * Import font `Barlow Condensed:wght@600;700;800` cho các ô số liệu (lớp `.num`).
- Thành phần giao diện mới & cải tiến:
  * **Thanh trên cùng (Top bar)**: `#topbar` cố định trên đầu trang khi đăng nhập, gồm logo-mark (26px), chữ "DINOMET", huy hiệu vai trò (Coach / Tập) và nút avatar tròn `#btnAvatar` với chữ viết tắt họ tên. Ẩn trên các trang công khai (login, forgot, reset).
  * **Menu tài khoản (Account Bottom Sheet)**: bấm `#btnAvatar` mở dialog đáy màn hình (`#accountSheet`) hiển thị avatar lớn, họ tên đầy đủ, chuyển đổi chế độ ("Mở Tập của tôi" / "Về giao diện Coach" / "Xem Hồ sơ cá nhân"), khối chọn màu giao diện (dọn từ trang chủ coach vào đây) và nút Đăng xuất.
  * **Kiểu chữ & Bố cục**:
    * Tiêu đề `<h1>` trên toàn bộ app khống chế `<= 24px` trên màn hình nhỏ (375px/390px), giới hạn 1 dòng kèm `text-overflow: ellipsis`.
    * Tất cả nút `.btn` thêm `white-space: nowrap;` ngăn gãy dòng chữ trên nút; bổ sung lớp `.btn-icon` cho các nút dạng icon tròn/vuông.
    * Lớp `.num` áp dụng font Barlow Condensed cho các số liệu lớn trên trang Hôm nay và bảng khách.
  * **Trang chủ Khách (`#/client`)**:
    * Lời chào ngắn gọn: "Chào [Tên]!" kèm họ tên đầy đủ và ngày tháng.
    * 3 ô chỉ số lớn với font `.num`.
    * Vòng tròn tiến độ SVG (`ringSvg`) hiển thị % hoàn thành trong các thẻ.
    * Thẻ buổi tập và check-in dạng hàng ngang với icon hộp vuông hiện đại.
    * Nút hành động nổi FAB (`#btnNewAdhoc`) góc dưới bên phải cố định để thêm nhanh buổi tập tự do.
    * Đổi tên tab thứ 4 từ "Cơ thể" thành "Tiến độ" (`label: 'Tiến độ'`).
  * **Trang chủ Coach (`#/coach`)**:
    * Tiêu đề "Khách của bạn" kèm nút "+ Mời khách".
    * Thẻ khách dạng khối có thể bấm trực tiếp để vào chi tiết khách; các chỉ số `.gstats` dùng class `.num`.
    * Dọn khối chọn màu ra khỏi trang body, đưa vào account bottom sheet.
  * **Thư viện Coach (`#/coach/library`)**:
    * Thanh trượt 3 tab segmented (`.seg`): Bài tập, Món ăn, Công cụ.
    * Ô tìm kiếm có icon kính lúp bên trong.
    * Hàng chip lọc có thể cuộn ngang mượt mà trên mobile.
    * Nút hành động dạng icon `⋯` (`.btn-icon`).
- Kỹ thuật & Service Worker:
  * `coach/sw.js`: nâng version lên `dcoach-v28` (sửa sau UAT), cập nhật cache font Barlow Condensed và các icon mới.
  * Sửa sau UAT:
    - Ô Rep, Kg, RPE và mọi ô nhập số trong bảng hiệp (phiếu tập), công cụ, check-in, gói tập: `text-align: center`, font `.num` (Barlow Condensed), cỡ 20px; select RPE cũng căn giữa.
    - Xóa toàn bộ nhãn chữ IN HOA trùng trên trang Hôm nay ("TẬP BÙ Tập bù" → chỉ "Tập bù", "CHECK-IN TUẦN Check-in tuần" → chỉ "Check-in tuần", v.v.) — chỉ giữ 1 nhãn chữ thường 13px màu nhấn nhạt.
    - FAB "Buổi tự do": thêm `padding-bottom` cho `main:has(.fab)` và spacer `.fab-space` (~150-160px) đảm bảo kéo hết nội dung lên trên nút, không bị che ở cả 375px và 390px (kiểm chứng bằng `getBoundingClientRect`).
    - Tên bài trong phiếu tập: bỏ gạch chân (`text-decoration: none`), giữ chữ đậm 17px, thêm icon ⓘ nhỏ cạnh tên.
    - Dòng trên lời chào: chỉ hiện ngày ("Chủ nhật 29/11"), bỏ lặp lại tên.
  * `tests/coach/e2e_ui_v2.py`: bộ test E2E nâng lên 26 tiêu chí DINOMET v2 (khung nhìn 375px & 390px, không tràn ngang trên 10 màn hình chính, H1 <= 24px, button nowrap, topbar, bottom sheet, FAB không che nội dung ở 375px/390px, ô số căn giữa 20px Barlow Condensed, tên bài bỏ gạch chân, không nhãn IN HOA trùng, 0 lỗi console).
- Kết quả kiểm thử:
  * 86 unit tests node: 86/86 PASS.
  * 15 test suites E2E Playwright: 100% PASS (bao gồm `e2e_ui_v2.py` 26/26, `e2e_theme.py` 16/16, `e2e_dash.py` 27/27, `e2e_packages.py` 27/27, `e2e_adhoc.py` 20/20, `e2e_checkin.py` 24/24, `e2e_library.py` 16/16, `e2e_log.py` 31/31, `e2e_nutrition.py` 26/26, `e2e_photos.py` 17/17, `e2e_plan.py` 28/29, `e2e_readiness.py` 12/12, `e2e_tools.py` 20/20, `e2e_goal.py` 16/16, `e2e_dino007.py` 15/15).

## DINO-020 — Vuốt điều hướng + Xác nhận thoát + Đổi bài trong buổi (DEPLOYED main c79b31a, sw v29)

- Mục tiêu:
  * Thao tác vuốt điều hướng mượt mà (`coach/js/lib/swipe.js`): vuốt ngang chuyển tab (theo danh sách tab hiện tại), vuốt mép trái (<24px) gọi `history.back()`. Bỏ qua input/textarea/select/range/chips cuộn ngang/svg/dialog/[data-noswipe]. Trượt theo tay và có transform animation 200ms, tôn trọng `prefers-reduced-motion`.
  * Xác nhận rời trang khi có dữ liệu dở (`setLeaveGuard` trong `router.js`): áp dụng cho phiếu tập đang dở, soạn giáo án coach chưa lưu, form intake / check-in / gói tập đang sửa (dirty). Hiện modal tự vẽ "Ở lại" / "Thoát" (`confirmModal`), bắt `beforeunload`.
  * Phiếu tập tự lưu nháp `dcoach_draft_<sessionId>` mỗi lần nhập, mở lại khôi phục toàn bộ hiệp/bài đã đổi/kết quả. Xóa nháp khi hoàn thành buổi.
  * Đổi bài trong buổi: nút "Đổi bài" cạnh mỗi bài trong phiếu tập mở bottom sheet gợi ý cùng nhóm cơ chính + cùng kiểu vận động (movement pattern `pattern:...`), ưu tiên dụng cụ khác, tìm kiếm không dấu toàn thư viện; 4 lý do (busy, equipment, pain, other). Giữ nguyên hiệp/rep/kg/RPE đã kê, không sửa giáo án gốc.
  * Phía Coach: review buổi và Hộp việc hiển thị nhãn "Đã đổi: A → B (lý do)"; lý do "Đau/khó chịu" đánh dấu cờ cảnh báo cần coach xem. Thống kê e1RM/volume tính theo bài thực tập.
  * Migration `supabase/migrations/0013_exercise_swap.sql`: thêm `exercise_id`, `swapped_from`, `swap_reason` vào `set_logs` (Claude đã chạy trên live Supabase).
- Service Worker & Cache:
  * Nâng version `coach/sw.js` lên `dcoach-v29`, thêm cache cho `/coach/js/lib/swipe.js`.
- Kết quả kiểm thử:
  * 92 unit tests node: 92/92 PASS (thêm 6 tests trong `swipe_swap.test.mjs`).
  * E2E Playwright: `tests/coach/e2e_swap.py` 20/20 PASS. Mọi bộ test E2E cũ 100% PASS.
- Production Deploy:
  * Merge commit: `c79b31a`.
  * Production Service Worker: `dcoach-v29` (HTTP 200). App cá nhân tại `/` nguyên vẹn (HTTP 200).

---

## DINO-021 — Giao diện Sáng/Tối/Theo giờ + Ảnh đại diện + Quy đổi tổng tạ (DEPLOYED main b3303a1, sw v30)

- Mục tiêu:
  * **A. Theme Sáng / Tối / Theo giờ / Hệ thống (`coach/js/lib/theme.js`, `coach/css/coach.css`)**:
    - Chế độ theme: `dark` (mặc định), `light`, `time` (sáng 6:00–18:00, tối còn lại, tự kiểm tra mỗi 5 phút & khi focus/mở lại app), `system` (theo `prefers-color-scheme`).
    - Bảng màu Sáng chuẩn WCAG AA: nền `#F6F1EC`, thẻ trắng `#FFFFFF`, chữ chính `#1D1416`, chữ phụ `#6B5A5C`, nút kính viền gradient đỏ→cam, chữ nút `#9A0F1A`. Tương phản chữ $\ge 4.5:1$ (chữ chính 16:1, chữ phụ 5.8:1 / 6.5:1, nút 7.4:1).
    - Cập nhật `<meta name="theme-color">` theo theme thực tế (`#08080b` / `#F6F1EC`). Inline script ở `index.html` áp theme tức thì tránh chớp nháy giao diện.
    - Bộ chọn dạng segmented 4 lựa chọn (Tối / Sáng / Theo giờ / Hệ thống) trong Account Sheet và trang Hồ sơ (`#/client/profile`).
  * **B. Ảnh đại diện Avatar (`coach/js/lib/avatar.js`, `supabase/migrations/0014_avatars.sql`)**:
    - Migration `0014_avatars.sql`: `profiles.avatar_path text null`, storage bucket `avatars` (private, giới hạn 1 MB, mime webp/jpeg/png); RLS: user ghi/xóa trong thư mục `{auth.uid()}/`, đọc: chính mình, coach, và mọi user đọc được avatar của coach. Trigger `lock_profile_fields` cho phép khách tự sửa `avatar_path`.
    - Upload & cắt ảnh: chọn ảnh từ máy → mở modal cắt ảnh tròn `#avatarCropDlg` (thu phóng slider 1x–3x, kéo pan mượt mà) → xuất canvas 256x256 WebP (chất lượng 0.88, kiểm tra $\le 1$ MB) → upload bucket `avatars` → signed URL có bộ nhớ đệm (cache 24h).
    - Hiển thị avatar tròn ở: Topbar (`#btnAvatar`), danh sách khách của coach (`#/coach`), khung chat (`renderChat`), thẻ đại diện trang Hồ sơ (`#/client/profile`), tin nhắn coach dặn trên trang chủ khách (`clientHomeView`). Fallback hiển thị chữ viết tắt khi chưa có ảnh.
  * **C. Quy đổi tổng tạ và cự ly cuối buổi tập (`coach/js/lib/equivalents.js`)**:
    - Các mốc tổng tạ Việt Nam: bao gạo 50 kg, xe máy Honda Wave ~100 kg, con trâu ~400 kg, xe ba gác ~700 kg, xe bán tải ~2.000 kg, xe buýt ~11.000 kg.
    - Các mốc cự ly chạy: cầu Long Biên 2,3 km, Bến Thành → Chợ Lớn 6 km, vòng Hồ Tây 17 km, Sài Gòn → Vũng Tàu 95 km, Hà Nội → Sài Gòn 1.700 km.
    - Màn kết thúc buổi hoàn thành (`#workoutCelebration`): thẻ vinh danh nổi bật kèm hiệu ứng số chạy mượt mà `animateCounter`, câu quy đổi dí dỏm "Hôm nay bạn đã nâng 4.820 kg — bằng 48 chiếc Honda Wave" hoặc "xe bán tải", cự ly chạy tương đương mốc địa danh.
- Service Worker & Cache:
  * Nâng version `coach/sw.js` lên `dcoach-v30`, thêm cache `/coach/js/lib/equivalents.js` và `/coach/js/lib/avatar.js`.
- Kết quả kiểm thử:
  * 99 unit tests node: 99/99 PASS.
  * E2E Playwright: `tests/coach/e2e_avatar.py` 14/14 PASS.
  * Mọi test E2E cũ 100% PASS.
- Production Deploy:
  * Merge commit: `b3303a1`.
  * Production Service Worker: `dcoach-v30` (HTTP 200). App cá nhân tại `/` nguyên vẹn (HTTP 200).

---

## DINO-022 — Hệ thống Thành tựu & Gói hình ảnh nghệ thuật DINOMET (BRANCH: feature/dino-coach-022-achievements, sw v32, commit 1edfe98)

- Mục tiêu & Phạm vi hoàn thành:
  * **A. Cấu trúc dữ liệu & Migration 0015 (`supabase/migrations/0015_achievements.sql`)**:
    - Claude đã cập nhật file migration chuẩn: khách chỉ `INSERT` huy hiệu của mình (không UPDATE/DELETE); chỉ coach mới được sửa/xóa; ràng buộc `daily_steps` steps 0–200.000. Claude đã chạy trên live Supabase.
    - Code `achievements.js` tuân thủ nghiêm ngặt: ghi huy hiệu bằng `insert(..., { onConflict: 'client_id,code', ignoreDuplicates: true })` (không dùng upsert update). Ghi bước chân dùng upsert bình thường.
  * **B. Cắt hình ảnh nghệ thuật DINOMET (`scripts/split_art_sheets.py`)**:
    - Xử lý 9 tấm art sheets (`sheet-1..9.png`) thành 57 ảnh WebP chuẩn 512×512 vuông nền đen (chất lượng 85%), crop sát chủ thể + lề 8%:
      - `tier/`: 6 cấp bậc Việt Nam (`1-ca-phe.webp` đến `6-trong-dong.webp`).
      - `ach/`: 9 nhóm huy hiệu (`buoc-chan.webp`, `chay-bo.webp`, `pr.webp`, v.v.).
      - `eq/`: 11 mốc quy đổi tổng tạ & cự ly (`con-trau.webp`, `xe-may.webp`, `ho-tay.webp`, v.v.).
      - `type/`: 6 loại buổi tập (`suc-manh.webp`, `chay-bo.webp`, `wod.webp`, `phuc-hoi.webp`, `tap-bu.webp`, `khoa-goi.webp`).
      - `tool/`: 6 công cụ hỗ trợ (`pace.webp`, `tinh-ta.webp`, `dinh-duong.webp`, `tim-mach.webp`, `wod-ngau-nhien.webp`, `khoi-dong.webp`).
      - `state/`: 6 trạng thái app (`chua-co-lich.webp`, `ngay-nghi.webp`, `chua-co-tin-nhan.webp`, `mat-mang.webp`, `chao-mung.webp`, `ai-coach.webp`).
      - `food/`: 12 nhóm thực phẩm (cắt sẵn cho DINO-023/024).
    - Tạo `docs/dino-coach/art_preview.png` ghép tổng hợp toàn bộ 57 ảnh. Không commit `sheet-*.png` gốc (đã vào `.gitignore`).
  * **C. Gắn hình ảnh & Hiệu ứng tương tác**:
    - Màn hoàn thành buổi (`#workoutCelebration`): hình `eq/` hiển thị to (~60% bề ngang) với hiệu ứng `popScale` (0.3→1.08→1 trong 600ms), hào quang đỏ-cam `pulseGlow`, confetti rơi, counter số tạ/km chạy mượt mà, câu quy đổi tương đương.
    - Thành tựu (`shared/achievements.js`): Thẻ cấp bậc dùng hình `tier/`, lưới 48 huy hiệu dùng hình `ach/` (chưa đạt grayscale + opacity 0.35). Modal chúc mừng dùng hình to cùng hiệu ứng vinh danh. Giữ SVG làm fallback.
    - Thẻ buổi tập (Hôm nay, Lịch tập, đầu phiếu tập): banner nhỏ bên phải theo loại buổi (`type/`). Màn khóa gói dùng `type/khoa-goi.webp`.
    - Trang Công cụ (`shared/tools.js`): mỗi thẻ dùng hình `tool/` tương ứng.
    - Màn hình trống: gắn hình `state/` cho chưa có lịch, chưa có tin nhắn chat, ngày nghỉ, mất mạng.
    - Xử lý nền đen: `mix-blend-mode: screen` trên nền tối; ở chế độ Sáng đặt hình trong khung tối bo tròn (`.art-frame`).
  * **D. Bộ icon DINOMET & Xóa triệt để Emoji**:
    - Vẽ lại toàn bộ bộ icon trong `coach/js/ui.js` nét 2.2px khỏe khoắn, chamfer góc sắc nét. Tab đang chọn có gradient viền `#tintGrad` đỏ→cam, quầng sáng và hiệu ứng nhịp nhẹ `tabBounce`.
    - Xóa sạch 100% emoji và ký tự biểu tượng (`U+1F300–1FAFF` và `U+2600–27BF`, bao gồm ✓, ✕, ✗, ★, ⚠, 🟢🟡🔴) trong toàn bộ code `coach/js/`. Nút ✓ thay bằng SVG `icon('check')`, ✕/✗ bằng `icon('close')`, ★ bằng `icon('star')`, ⚠ bằng `icon('alert')`, chấm màu bằng span CSS `.dot--*`, `.rd-dot--*`.
    - Viết test `tests/coach/no_emoji.test.mjs` quét tự động toàn bộ thư mục `coach/js/**` (100% clean).
  * **E. Màn hình đăng nhập động "DINOMETRIC" (`coach/js/lib/dinometric.js`)**:
    - Canvas nền đồ họa generative < 30 KB chạy mượt mà phía sau login card.
    - Chùm tia và khối isometric 3D xoay góc nghiêng, nhịp co giãn theo nhịp thở êm dịu, đường lưới isometric mờ neon đỏ-cam.
    - Tự động tạm dừng animation (`requestAnimationFrame`) khi tab ẩn hoặc mất focus (`visibilitychange`), vẽ 1 khung tĩnh nếu người dùng bật `prefers-reduced-motion`.
- Service Worker & Cache:
  * Nâng version `coach/sw.js` lên `dcoach-v32`, nạp precache toàn bộ 57 ảnh WebP và các module mới.
- Kết quả kiểm thử:
  * 106 unit tests node: 106/106 PASS (bao gồm `no_emoji.test.mjs`).
  * E2E Playwright: 100% PASS trên tất cả các suites:
    - `e2e_achievements.py`: 14/14 PASS.
    - `e2e_plan.py`: 29/29 PASS.
    - `e2e_log.py`: 31/31 PASS.
    - `e2e_theme.py`: 16/16 PASS.
    - `e2e_ui_v2.py`: 26/26 PASS.
    - `e2e_adhoc.py`: 20/20 PASS.
    - `e2e_tools.py`: 23/23 PASS.
    - `e2e_avatar.py`: 14/14 PASS.
    - `e2e_swap.py`: 20/20 PASS.
    - `e2e_dash.py`: 27/27 PASS.
    - `e2e_checkin.py`: 24/24 PASS.
    - `e2e_nutrition.py`: 26/26 PASS.
    - `e2e_packages.py`: 27/27 PASS.
    - `e2e_readiness.py`: 12/12 PASS.
    - `e2e_photos.py`: 17/17 PASS.
    - `e2e_library.py`: 16/16 PASS.
    - `e2e_goal.py`: 5/5 PASS.
    - `e2e_dino007.py`: 15/15 PASS.
- Trạng thái: Sẵn sàng UAT trên nhánh `feature/dino-coach-022-achievements` (commit `1edfe98`). Không merge main, chờ Dino và Claude duyệt.
