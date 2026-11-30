# DINOMET — Bảng Ánh Xạ Hình Ảnh Nghệ Thuật (Art Mapping)

Tài liệu chuẩn hóa vị trí gắn hình ảnh nghệ thuật trong ứng dụng DINOMET theo **TÊN chức năng thật**, không gắn theo thứ tự ngẫu nhiên. Các thẻ không có hình phù hợp được giữ icon SVG, không gắn gượng ép.

---

## 1. Công cụ hỗ trợ (`#/tools`) & Tính năng phụ trợ

| Màn hình / Thẻ | Tên chức năng thật | File hình ảnh (`coach/img/art/...`) | Ghi chú |
|---|---|---|---|
| Công cụ / Thẻ 1 | Pace & Dự đoán giải chạy | `tool/pace.webp` | Đúng chức năng chạy bộ, pace |
| Công cụ / Thẻ 2 | 1RM & Bảng phần trăm tạ | `tool/tinh-ta.webp` | Đúng chức năng đo sức mạnh tối đa |
| Công cụ / Thẻ 3 | Máy tính lắp đĩa tạ (Plate Calculator) | *Icon SVG `disc`* | **Không gắn đại** (kho hình không có đĩa tạ) |
| Công cụ / Thẻ 4 | WOD ngẫu nhiên (Roulette) | `tool/wod-ngau-nhien.webp` | Đúng chức năng tung xúc xắc WOD |
| Phiếu tập / Khởi động | Khởi động & chỉnh tư thế (`warmupCard`) | `tool/khoi-dong.webp` | Đúng chức năng bài tập khởi động |
| Dinh dưỡng (`#/client/eat`) | Mục tiêu dinh dưỡng & macro | `tool/dinh-duong.webp` | Đúng chức năng kiểm soát dinh dưỡng |
| Chạy bộ / Báo cáo | Vùng nhịp tim & Cardio Zone 2 | `tool/tim-mach.webp` | Đúng chức năng theo dõi tim mạch |

---

## 2. Loại buổi tập (Session Types)

Áp dụng tại: Thẻ buổi tập màn Hôm nay (`#/client`), Lịch tập (`#/client/plan`), và đầu Phiếu tập (`#/client/session/:id`).

| Loại buổi | Mã loại (`session_type`) | File hình ảnh | Ý nghĩa |
|---|---|---|---|
| Buổi tập sức mạnh | `strength` | `type/suc-manh.webp` | Bài tập tạ, kháng lực |
| Chạy bộ | `run` | `type/chay-bo.webp` | Chạy bộ ngoài trời hoặc máy |
| Thể lực tổng hợp / WOD | `hyrox`, `circuit`, `mixed` | `type/wod.webp` | HYROX, Circuit, AMRAP, EMOM |
| Hồi phục / Giãn cơ | `recovery`, `corrective` | `type/phuc-hoi.webp` | Khắc phục sai tư thế, giãn cơ |
| Tập bù / Ngoài lịch | `adhoc` hoặc `makeup` | `type/tap-bu.webp` | Buổi tự do hoặc tập bù lịch cũ |
| Khóa app khách | Khi hết hạn gói tập | `type/khoa-goi.webp` | Màn hình khóa khi cần gia hạn |

---

## 3. Cấp bậc văn hóa Việt Nam (Cultural Tiers)

Áp dụng tại: Thẻ Cấp bậc màn Thành tựu (`#/client/achievements` hoặc `#/coach/client/:id/achievements`).

| Cấp | Tên cấp bậc | Số huy hiệu tối thiểu | File hình ảnh | Ý nghĩa văn hóa |
|---|---|---|---|---|
| Cấp 1 | Ly cà phê sữa đá | 1 | `tier/1-ca-phe.webp` | Khởi đầu ngày mới tỉnh táo |
| Cấp 2 | Ổ bánh mì | 5 | `tier/2-banh-mi.webp` | Năng lượng giòn rụm vững bước |
| Cấp 3 | Chiếc xe máy | 10 | `tier/3-xe-may.webp` | Lướt băng băng qua mọi cung đường |
| Cấp 4 | Đèn lồng Hội An | 18 | `tier/4-den-long.webp` | Tỏa sáng rực rỡ và kiên định |
| Cấp 5 | Đỉnh Fansipan | 28 | `tier/5-fansipan.webp` | Chinh phục nóc nhà Đông Dương |
| Cấp 6 | Trống đồng | 40 | `tier/6-trong-dong.webp` | Biểu tượng sức mạnh trường tồn |

---

## 4. Nhóm Huy hiệu thành tựu (Achievement Badges)

Áp dụng tại: Lưới huy hiệu, Ô thành tựu, Modal mở khóa chúc mừng (`showAchievementModal`).

| Nhóm (`b.group`) | Tên nhóm | File hình ảnh | Mốc thành tựu |
|---|---|---|---|
| `workouts` | Buổi tập | `ach/buoi-tap.webp` | 1, 10, 25, 50, 100, 200 buổi |
| `meal_streak` | Nồi cơm nhà / Check bữa | `ach/check-bua.webp` | 3, 7, 14, 30, 60, 100 ngày |
| `weight_loss` | Giảm cân | `ach/giam-can.webp` | 1, 3, 5, 10, 15, 20 kg |
| `muscle_gain` | Tăng cơ | `ach/tang-co.webp` | 0.5, 1, 2, 3, 5, 8 kg |
| `prs` | Kỷ lục PR | `ach/pr.webp` | 1, 3, 5, 10, 25, 50, 100 lần |
| `running_km` | Dọc chữ S / Chạy bộ | `ach/chay-bo.webp` | 5, 21, 42, 100, 500, 1.700 km |
| `checkin_streak` | Check-in tuần | `ach/check-in.webp` | 2, 4, 8, 12, 26, 52 tuần |
| `steps_day` | Bước chân ngày | `ach/buoc-chan.webp` | 5k, 8k, 10k, 15k bước |
| `steps_total` | Chuỗi lửa / Tổng bước chân | `ach/chuoi-lua.webp` | 100k, 1M bước chân |

---

## 5. Mốc quy đổi hoàn thành buổi tập (Workout Equivalents)

Áp dụng tại: Màn chúc mừng hoàn thành buổi tập (`#workoutCelebration` trong `log.js`).

| Nhóm | Mốc giá trị | Tên quy đổi | File hình ảnh |
|---|---|---|---|
| Khối lượng (kg) | 50 kg | Bao gạo | `eq/bao-gao.webp` |
| Khối lượng (kg) | 100 kg | Chiếc Honda Wave | `eq/xe-may.webp` |
| Khối lượng (kg) | 400 kg | Con trâu khỏe | `eq/con-trau.webp` |
| Khối lượng (kg) | 700 kg | Xe ba gác chở đầy | `eq/xe-ba-gac.webp` |
| Khối lượng (kg) | 2,000 kg | Xe bán tải Ford Ranger | `eq/xe-ban-tai.webp` |
| Khối lượng (kg) | 11,000 kg | Chiếc xe buýt 45 chỗ | `eq/xe-buyt.webp` |
| Cự ly chạy (km) | 2.3 km | Lần qua cầu Long Biên | `eq/cau-long-bien.webp` |
| Cự ly chạy (km) | 6.0 km | Chặng Bến Thành → Chợ Lớn | `eq/cho-ben-thanh.webp` |
| Cự ly chạy (km) | 17.0 km | Vòng Hồ Tây | `eq/ho-tay.webp` |
| Cự ly chạy (km) | 95 km | Chặng Sài Gòn → Vũng Tàu | `eq/hai-dang-vung-tau.webp` |
| Cự ly chạy (km) | 1,700 km | Chặng Hà Nội → Sài Gòn (chữ S) | `eq/chu-s.webp` |
| Mặc định | Mọi buổi tập khác | Huy chương DINOMET | `eq/huy-chuong.webp` |

---

## 6. Màn hình trạng thái & Màn trống (States & Empty Screens)

| Màn hình | Tình huống | File hình ảnh | Thông điệp |
|---|---|---|---|
| Hôm nay / Lịch | Hôm nay đã hoàn thành / Ngày nghỉ | `state/ngay-nghi.webp` | Hôm nay không có buổi tập — nghỉ ngơi phục hồi |
| Hôm nay / Lịch | Chưa có lịch tập / Giai đoạn mới | `state/chua-co-lich.webp` | Chưa có buổi tập trong giai đoạn này |
| Tin nhắn / Hộp thoại | Chưa có tin nhắn nào | `state/chua-co-tin-nhan.webp` | Hộp tin nhắn đang trống |
| Mất mạng | Khi app offline / hàng chờ đồng bộ | `state/mat-mang.webp` | Mất kết nối internet |
| Chào mừng | Thành viên mới lần đầu vào app | `state/chao-mung.webp` | Chào mừng bạn đến với DINOMET |
| AI Coach | Đề xuất / Phân tích tự động | `state/ai-coach.webp` | Huấn luyện viên thông minh |

---

## 7. Kho hình ảnh nguyên liệu dinh dưỡng (Foods)

Kho 12 hình món ăn Việt Nam sẵn sàng cho phân hệ thực đơn & công thức:
`food/banhmi.webp`, `food/bo.webp`, `food/ca-haisan.webp`, `food/chay.webp`, `food/com.webp`, `food/ga.webp`, `food/heo.webp`, `food/mi-bun-pho.webp`, `food/nui.webp`, `food/salad.webp`, `food/sinh-to.webp`, `food/trung.webp`.
