# DINOMET — Bộ hình minh họa (Gemini vẽ, AG cắt)

7 tấm lưới. Dino lưu vào `coach/img/art/` với tên `sheet-1.png` … `sheet-7.png` (KHÔNG commit sheet gốc).

## Bảng cắt cho AG (đọc trái→phải, trên→dưới)

| Tấm | Lưới | Tên file sau khi cắt (webp 512×512, nền đen) | Dùng ở |
|---|---|---|---|
| sheet-1 | 3×2 | eq/bao-gao, eq/xe-may, eq/con-trau, eq/xe-ba-gac, eq/xe-ban-tai, eq/xe-buyt | Quy đổi tổng tạ |
| sheet-2 | 3×2 | eq/cau-long-bien, eq/cho-ben-thanh, eq/ho-tay, eq/hai-dang-vung-tau, eq/chu-s, eq/huy-chuong | Quy đổi km |
| sheet-3 | 3×2 | tier/1-ca-phe, tier/2-banh-mi, tier/3-xe-may, tier/4-den-long, tier/5-fansipan, tier/6-trong-dong | Cấp huy hiệu (DINO-022) |
| sheet-4 | 3×3 | ach/buoi-tap, ach/check-bua, ach/giam-can, ach/tang-co, ach/pr, ach/chay-bo, ach/check-in, ach/buoc-chan, ach/chuoi-lua | Nhóm thành tựu (DINO-022) |
| sheet-5 | 3×2 | food/ga, food/bo, food/heo, food/ca-haisan, food/trung, food/com | Kho công thức (DINO-023) |
| sheet-6 | 3×2 | food/banhmi, food/nui, food/mi-bun-pho, food/chay, food/salad, food/sinh-to | Kho công thức (DINO-023) |
| sheet-7 | 3×2 | state/ai-coach, state/ngay-nghi, state/chua-co-lich, state/chua-co-tin-nhan, state/mat-mang, state/chao-mung | Màn trống, AI Coach (DINO-024) |
| sheet-8 | 3×2 | type/suc-manh, type/chay-bo, type/wod, type/phuc-hoi, type/tap-bu, type/khoa-goi | Banner thẻ buổi tập theo loại (Hôm nay, Lịch, phiếu tập) + màn khóa gói |
| sheet-9 | 3×2 | tool/tinh-ta, tool/pace, tool/wod-ngau-nhien, tool/khoi-dong, tool/dinh-duong, tool/tim-mach | Thẻ trang Công cụ (ô nào không có công cụ tương ứng thì để dành) |
| hero.png | 1 hình dọc 9:16 | hero/login.webp (1080×1920, giữ tỉ lệ, không vuông) | Nền màn đăng nhập / chào mừng |

Script `scripts/split_art_sheets.py` (Pillow): cắt đều theo lưới, crop sát chủ thể + lề 8%, vuông 512×512 nền đen, xuất webp ~85%, in 1 ảnh ghép xem trước `art_preview.png` cho Dino duyệt. Hiển thị trên nền tối dùng `mix-blend-mode: screen`; ở chế độ Sáng đặt hình trong khung tối bo tròn.

## Prompt chung (đã chèn sẵn trong từng prompt dưới)
Nét neon phát sáng đỏ → cam (#E01E2B → #FF7A1A) trên nền ĐEN TUYỀN, nét dày, góc 3/4, vệt chuyển động và tia sáng nhỏ, mạnh mẽ, thể thao, chất đường phố Việt Nam hiện đại. Mỗi hình giữa ô, ~70% ô, không chữ, không số, không logo, không người thật. Lưới ô bằng nhau, KHÔNG kẻ viền ô.
