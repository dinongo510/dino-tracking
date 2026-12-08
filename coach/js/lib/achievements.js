// DINO-022 — Hệ thống Thành tựu & Huy hiệu DINOMET
import { sb } from '../supabaseClient.js';
import { esc } from '../ui.js';
import { playSfx, groupSound, tierSound, soundOn, setSound, stopAllSfx } from './sfx.js';
import { playPixelBadgeSound, playPixelSfx } from './pixelAudio.js';
import { getSkin, skinAsset, pixelLabel } from './skin.js';
import { logRows, personalRecords as prList } from './dashboard.js';
import { todayISO } from './plan.js';

// Cấp bậc người dùng (Tiers) theo phong cách đời sống & văn hóa Việt Nam
export const TIERS = [
  { level: 1, name: 'Ly cà phê sữa đá', minBadges: 1, icon: 'coffee', desc: 'Đậm đà khởi đầu ngày mới', image: '/coach/img/art/tier/1-ca-phe.webp' },
  { level: 2, name: 'Ổ bánh mì', minBadges: 5, icon: 'banhmi', desc: 'Năng lượng giòn rụm vững bước', image: '/coach/img/art/tier/2-banh-mi.webp' },
  { level: 3, name: 'Chiếc xe máy', minBadges: 10, icon: 'motorbike', desc: 'Lướt băng băng qua mọi cung đường', image: '/coach/img/art/tier/3-xe-may.webp' },
  { level: 4, name: 'Đèn lồng Hội An', minBadges: 18, icon: 'lantern', desc: 'Tỏa sáng rực rỡ và kiên định', image: '/coach/img/art/tier/4-den-long.webp' },
  { level: 5, name: 'Đỉnh Fansipan', minBadges: 28, icon: 'mountain', desc: 'Chinh phục nóc nhà Đông Dương', image: '/coach/img/art/tier/5-fansipan.webp' },
  { level: 6, name: 'Trống đồng', minBadges: 40, icon: 'drum', desc: 'Biểu tượng sức mạnh trường tồn', image: '/coach/img/art/tier/6-trong-dong.webp' },
];

/**
 * Xác định cấp bậc hiện tại và tiến độ tới cấp kế tiếp
 * @param {number} count - Số lượng huy hiệu đã đạt
 */
export function getUserTier(count = 0, historicalCount = count) {
  const tierFor = (n) => {
    let cur = TIERS[0];
    let next = TIERS[1];
    for (let i = TIERS.length - 1; i >= 0; i--) {
      if (n >= TIERS[i].minBadges) {
        cur = TIERS[i];
        next = TIERS[i + 1] || null;
        break;
      }
    }
    return { cur, next };
  };
  const active = tierFor(count);
  const held = tierFor(Math.max(count, Number(historicalCount) || 0));
  const cur = held.cur.level > active.cur.level ? held.cur : active.cur;
  const next = held.cur.level > active.cur.level ? held.next : active.next;
  const pct = next
    ? Math.min(100, Math.max(0, Math.round(((count - cur.minBadges) / (next.minBadges - cur.minBadges)) * 100)))
    : 100;
  return { current: cur, next, progress: pct, count };
}

// Nhóm huy hiệu (DINO-038: bỏ steps_day & steps_total -> thay bằng Thần Ngẫu Hứng & Vua Đổi Bài)
export const GROUPS = {
  workouts: { key: 'workouts', name: 'Buổi tập', icon: 'dumbbell', unit: 'buổi', image: '/coach/img/art/ach/buoi-tap.webp' },
  meal_streak: { key: 'meal_streak', name: 'Nồi cơm nhà', icon: 'rice', unit: 'ngày', image: '/coach/img/art/ach/check-bua.webp' },
  weight_loss: { key: 'weight_loss', name: 'Giảm cân', icon: 'scale', unit: 'kg', image: '/coach/img/art/ach/giam-can.webp' },
  muscle_gain: { key: 'muscle_gain', name: 'Tăng cơ', icon: 'bicep', unit: 'kg', image: '/coach/img/art/ach/tang-co.webp' },
  prs: { key: 'prs', name: 'Kỷ lục PR', icon: 'trophy', unit: 'kỷ lục', image: '/coach/img/art/ach/pr.webp' },
  running_km: { key: 'running_km', name: 'Dọc chữ S (Chạy)', icon: 'running', unit: 'km', image: '/coach/img/art/ach/chay-bo.webp' },
  checkin_streak: { key: 'checkin_streak', name: 'Chuỗi Check-in', icon: 'calendar', unit: 'tuần', image: '/coach/img/art/ach/check-in.webp' },
  freestyle: { key: 'freestyle', name: 'Thần Ngẫu Hứng', icon: 'dice', unit: 'buổi', image: '/coach/img/art/ach/freestyle-1.webp' },
  swap_master: { key: 'swap_master', name: 'Vua Đổi Bài', icon: 'swap', unit: 'lần', image: '/coach/img/art/ach/swap_master-1.webp' },
};

// Danh sách định nghĩa 48 huy hiệu theo brief DINO-022
export const BADGES = [
  // 1. Buổi tập (1 / 10 / 25 / 50 / 100 / 200)
  { code: 'workout_1', group: 'workouts', threshold: 1, unit: 'buổi', name: 'Khởi đầu mới', desc: 'Hoàn thành buổi tập đầu\u00A0tiên' },
  { code: 'workout_10', group: 'workouts', threshold: 10, unit: 'buổi', name: 'Vào guồng', desc: 'Chạm mốc 10\u00A0buổi tập đều\u00A0đặn' },
  { code: 'workout_25', group: 'workouts', threshold: 25, unit: 'buổi', name: 'Thói quen thép', desc: '25\u00A0buổi rèn luyện kiên\u00A0trì' },
  { code: 'workout_50', group: 'workouts', threshold: 50, unit: 'buổi', name: 'Nửa trăm kiên định', desc: '50\u00A0buổi tập đẫm mồ\u00A0hôi' },
  { code: 'workout_100', group: 'workouts', threshold: 100, unit: 'buổi', name: 'Chiến binh 100', desc: '100\u00A0buổi nâng tầm thể\u00A0lực' },
  { code: 'workout_200', group: 'workouts', threshold: 200, unit: 'buổi', name: 'Kỷ nguyên 200', desc: '200\u00A0buổi khẳng định bản\u00A0lĩnh' },

  // 2. Chuỗi check bữa ("Nồi cơm nhà": 3 / 7 / 14 / 30 / 60 / 100 ngày)
  { code: 'meal_streak_3', group: 'meal_streak', threshold: 3, unit: 'ngày', name: 'Nồi cơm mới', desc: '3\u00A0ngày liên tiếp ghi bữa\u00A0ăn' },
  { code: 'meal_streak_7', group: 'meal_streak', threshold: 7, unit: 'ngày', name: 'Cơm dẻo canh ngọt', desc: 'Trọn 1\u00A0tuần kỷ luật bàn\u00A0ăn' },
  { code: 'meal_streak_14', group: 'meal_streak', threshold: 14, unit: 'ngày', name: 'Bếp ấm lửa đều', desc: '2\u00A0tuần ăn uống đúng kế\u00A0hoạch' },
  { code: 'meal_streak_30', group: 'meal_streak', threshold: 30, unit: 'ngày', name: 'Kỷ luật bàn ăn', desc: '1\u00A0tháng gắn với cơm nhà lành\u00A0mạnh' },
  { code: 'meal_streak_60', group: 'meal_streak', threshold: 60, unit: 'ngày', name: 'Bền bỉ bếp nhà', desc: '60\u00A0ngày duy trì dinh dưỡng\u00A0sạch' },
  { code: 'meal_streak_100', group: 'meal_streak', threshold: 100, unit: 'ngày', name: 'Trùm bếp nhà', desc: '100\u00A0ngày kỷ luật tuyệt\u00A0đối' },

  // 3. Giảm cân (1 / 3 / 5 / 10 / 15 / 20 kg)
  { code: 'weight_loss_1', group: 'weight_loss', threshold: 1, unit: 'kg', name: 'Nhẹ bước đầu tiên', desc: 'Giảm thành công 1\u00A0kg mỡ\u00A0thừa' },
  { code: 'weight_loss_3', group: 'weight_loss', threshold: 3, unit: 'kg', name: 'Gọn gàng 3 kg', desc: 'Cơ thể nhẹ nhàng hơn 3\u00A0kg' },
  { code: 'weight_loss_5', group: 'weight_loss', threshold: 5, unit: 'kg', name: 'Bứt phá 5 kg', desc: 'Giảm 5\u00A0kg — vóc dáng đổi\u00A0thay' },
  { code: 'weight_loss_10', group: 'weight_loss', threshold: 10, unit: 'kg', name: 'Biến chuyển 10 kg', desc: 'Mốc 10\u00A0kg thần kỳ, diện mạo\u00A0mới' },
  { code: 'weight_loss_15', group: 'weight_loss', threshold: 15, unit: 'kg', name: 'Lột xác 15 kg', desc: 'Giảm 15\u00A0kg — kỳ tích bền\u00A0bỉ' },
  { code: 'weight_loss_20', group: 'weight_loss', threshold: 20, unit: 'kg', name: 'Kỳ tích 20 kg', desc: 'Giảm 20\u00A0kg — đỉnh cao kỷ\u00A0luật' },

  // 4. Tăng cơ (0.5 / 1 / 2 / 3 / 5 / 8 kg)
  { code: 'muscle_gain_0_5', group: 'muscle_gain', threshold: 0.5, unit: 'kg', name: 'Chớm nét cơ bắp', desc: 'Xây dựng 0,5\u00A0kg cơ nạc đầu\u00A0tiên' },
  { code: 'muscle_gain_1', group: 'muscle_gain', threshold: 1, unit: 'kg', name: 'Săn chắc 1 kg cơ', desc: 'Tăng 1\u00A0kg cơ bắp săn\u00A0chắc' },
  { code: 'muscle_gain_2', group: 'muscle_gain', threshold: 2, unit: 'kg', name: 'Vạm vỡ 2 kg cơ', desc: 'Khung xương vững thêm 2\u00A0kg cơ' },
  { code: 'muscle_gain_3', group: 'muscle_gain', threshold: 3, unit: 'kg', name: 'Cơ bắp thép 3 kg', desc: 'Đậm nét khối cơ thêm 3\u00A0kg' },
  { code: 'muscle_gain_5', group: 'muscle_gain', threshold: 5, unit: 'kg', name: 'Lực sĩ 5 kg cơ', desc: 'Tăng 5\u00A0kg cơ — hình thể lực\u00A0lưỡng' },
  { code: 'muscle_gain_8', group: 'muscle_gain', threshold: 8, unit: 'kg', name: 'Khổng lồ 8 kg cơ', desc: '8\u00A0kg cơ nạc — vóc dáng phi\u00A0thường' },

  // 5. PR kỷ lục cá nhân (1 / 5 / 10 / 25 / 50 / 100)
  { code: 'pr_1', group: 'prs', threshold: 1, unit: 'kỷ lục', name: 'PR đầu đời', desc: 'Xác lập kỷ lục 1RM đầu\u00A0tiên' },
  { code: 'pr_5', group: 'prs', threshold: 5, unit: 'kỷ lục', name: 'Nâng tầm 5 PR', desc: '5\u00A0lần vượt qua mức tạ cũ' },
  { code: 'pr_10', group: 'prs', threshold: 10, unit: 'kỷ lục', name: 'Vượt giới hạn 10 PR', desc: '10\u00A0lần phá giới hạn sức\u00A0mạnh' },
  { code: 'pr_25', group: 'prs', threshold: 25, unit: 'kỷ lục', name: 'Chiến binh PR', desc: 'Bộ\u00A0thành\u00A0tích 25\u00A0lần phá kỷ\u00A0lục' },
  { code: 'pr_50', group: 'prs', threshold: 50, unit: 'kỷ lục', name: 'Thách thức mọi mức tạ', desc: '50\u00A0lần chinh phục nấc tạ\u00A0mới' },
  { code: 'pr_100', group: 'prs', threshold: 100, unit: 'kỷ lục', name: 'Bất bại 100 PR', desc: '100\u00A0kỷ lục — tượng đài sức\u00A0mạnh' },

  // 6. Km chạy tích lũy ("Dọc chữ S": 5 / 21 / 42 / 100 / 500 / 1700 km)
  { code: 'run_5', group: 'running_km', threshold: 5, unit: 'km', name: 'Chạy dạo phố 5 km', desc: 'Hoàn thành 5\u00A0km chạy đầu\u00A0tiên' },
  { code: 'run_21', group: 'running_km', threshold: 21, unit: 'km', name: 'Bán marathon (21 km)', desc: 'Tích lũy 21\u00A0km chạy\u00A0bộ' },
  { code: 'run_42', group: 'running_km', threshold: 42, unit: 'km', name: 'Full Marathon (42 km)', desc: 'Chạm mốc 42\u00A0km kiêu\u00A0hãnh' },
  { code: 'run_100', group: 'running_km', threshold: 100, unit: 'km', name: 'Chân chạy cự phách 100 km', desc: 'Vượt qua 100\u00A0km đường\u00A0chạy' },
  { code: 'run_500', group: 'running_km', threshold: 500, unit: 'km', name: 'Vạn dặm 500 km', desc: '500\u00A0km bền bỉ lướt\u00A0gió' },
  { code: 'run_1700', group: 'running_km', threshold: 1700, unit: 'km', name: 'Dọc chữ S (1.700 km)', desc: 'Chạy dọc chiều dài Việt\u00A0Nam' },

  // 7. Chuỗi check-in tuần (2 / 4 / 8 / 12 / 26 / 52)
  { code: 'checkin_streak_2', group: 'checkin_streak', threshold: 2, unit: 'tuần', name: 'Kết nối (2 tuần)', desc: '2\u00A0tuần liên tiếp cập nhật\u00A0check-in' },
  { code: 'checkin_streak_4', group: 'checkin_streak', threshold: 4, unit: 'tuần', name: 'Đều đặn 1 tháng', desc: 'Tròn 1\u00A0tháng check-in đúng\u00A0hẹn' },
  { code: 'checkin_streak_8', group: 'checkin_streak', threshold: 8, unit: 'tuần', name: 'Thấu hiểu cơ thể', desc: '2\u00A0tháng theo sát cùng\u00A0Coach' },
  { code: 'checkin_streak_12', group: 'checkin_streak', threshold: 12, unit: 'tuần', name: 'Đồng hành 1 quý', desc: '12\u00A0tuần kỷ luật báo cáo thể\u00A0trạng' },
  { code: 'checkin_streak_26', group: 'checkin_streak', threshold: 26, unit: 'tuần', name: 'Nửa năm kiên định', desc: '26\u00A0tuần gắn bó không bỏ\u00A0sót' },
  { code: 'checkin_streak_52', group: 'checkin_streak', threshold: 52, unit: 'tuần', name: 'Tròn 1 năm gắn bó', desc: 'Trọn 52\u00A0tuần đồng hành bền\u00A0chặt' },

  // 8. Thần Ngẫu Hứng (buổi tự do ngoài lịch hoàn thành >= 10 phút hoặc >= 3 hiệp: 1 / 5 / 15 / 30 / 60 / 100)
  { code: 'freestyle_1', group: 'freestyle', threshold: 1, unit: 'buổi', name: 'Hứng Lên Là Tập', desc: 'Hoàn thành buổi tập tự do đầu\u00A0tiên' },
  { code: 'freestyle_5', group: 'freestyle', threshold: 5, unit: 'buổi', name: 'Tập Theo Cảm Xúc', desc: '5\u00A0buổi tập tự do đầy\u00A0hứng khởi' },
  { code: 'freestyle_15', group: 'freestyle', threshold: 15, unit: 'buổi', name: 'Tự Do Như Gió', desc: '15\u00A0buổi tự do linh hoạt theo nhịp\u00A0sống' },
  { code: 'freestyle_30', group: 'freestyle', threshold: 30, unit: 'buổi', name: 'Lịch Là Gì?', desc: '30\u00A0buổi ngẫu hứng vẫn giữ vững kỷ\u00A0luật' },
  { code: 'freestyle_60', group: 'freestyle', threshold: 60, unit: 'buổi', name: 'Phù Thuỷ Tự Do', desc: '60\u00A0buổi tự tạo đầy cảm\u00A0hứng' },
  { code: 'freestyle_100', group: 'freestyle', threshold: 100, unit: 'buổi', name: 'Thần Ngẫu Hứng', desc: '100\u00A0buổi tự do — bậc thầy linh\u00A0hoạt' },

  // 9. Vua Đổi Bài (đổi bài trong buổi đã hoàn thành, tối đa 3 lần/buổi: 1 / 5 / 15 / 40 / 80 / 150)
  { code: 'swap_1', group: 'swap_master', threshold: 1, unit: 'lần', name: 'Đổi Cho Vui', desc: 'Lần đầu xoay bài tập linh\u00A0hoạt' },
  { code: 'swap_5', group: 'swap_master', threshold: 5, unit: 'lần', name: 'Máy Kẹt Thì Đổi', desc: '5\u00A0lần đổi bài mượt mà không gián\u00A0đoạn' },
  { code: 'swap_15', group: 'swap_master', threshold: 15, unit: 'lần', name: 'Biến Hoá Khôn Lường', desc: '15\u00A0lần biến tấu bài tập thông\u00A0minh' },
  { code: 'swap_40', group: 'swap_master', threshold: 40, unit: 'lần', name: 'Tướng Quân Thay Bài', desc: '40\u00A0lần ứng biến linh hoạt trong\u00A0phòng tập' },
  { code: 'swap_80', group: 'swap_master', threshold: 80, unit: 'lần', name: 'Ảo Thuật Gia Phòng Gym', desc: '80\u00A0lần biến hóa giáo án theo\u00A0thực tế' },
  { code: 'swap_150', group: 'swap_master', threshold: 150, unit: 'lần', name: 'Vua Đổi Bài', desc: '150\u00A0lần đổi bài — không máy nào cản\u00A0được' },
];

/**
 * DINO-031 / DINO-034 / DINO-038 — Danh sách tĩnh 48 file hình thành tựu theo cấp trong coach/img/art/ach/.
 */
export const ACH_LEVEL_IMAGES = [
  'workouts-1.webp', 'workouts-2.webp', 'workouts-3.webp', 'workouts-4.webp', 'workouts-5.webp', 'workouts-6.webp',
  'meal_streak-1.webp', 'meal_streak-2.webp', 'meal_streak-3.webp', 'meal_streak-4.webp', 'meal_streak-5.webp', 'meal_streak-6.webp',
  'weight_loss-1.webp', 'weight_loss-2.webp', 'weight_loss-3.webp', 'weight_loss-4.webp', 'weight_loss-5.webp', 'weight_loss-6.webp',
  'muscle_gain-1.webp', 'muscle_gain-2.webp', 'muscle_gain-3.webp', 'muscle_gain-4.webp', 'muscle_gain-5.webp', 'muscle_gain-6.webp',
  'prs-1.webp', 'prs-2.webp', 'prs-3.webp', 'prs-4.webp', 'prs-5.webp', 'prs-6.webp',
  'running_km-1.webp', 'running_km-2.webp', 'running_km-3.webp', 'running_km-4.webp', 'running_km-5.webp', 'running_km-6.webp',
  'checkin_streak-1.webp', 'checkin_streak-2.webp', 'checkin_streak-3.webp', 'checkin_streak-4.webp', 'checkin_streak-5.webp', 'checkin_streak-6.webp',
  'freestyle-1.webp', 'freestyle-2.webp', 'freestyle-3.webp', 'freestyle-4.webp', 'freestyle-5.webp', 'freestyle-6.webp',
  'swap_master-1.webp', 'swap_master-2.webp', 'swap_master-3.webp', 'swap_master-4.webp', 'swap_master-5.webp', 'swap_master-6.webp',
];

/**
 * Trả về đường dẫn ảnh cho một huy hiệu: ưu tiên `<group>-<n>.webp` nếu có trong ACH_LEVEL_IMAGES,
 * chưa có thì dùng ảnh đại diện nhóm trong GROUPS.
 */
export function badgeImage(badge, levelImages = ACH_LEVEL_IMAGES, skin = getSkin()) {
  const group = badge?.group;
  if (group) {
    const groupBadges = BADGES.filter((x) => x.group === group).sort((a, b) => a.threshold - b.threshold);
    let idx = groupBadges.findIndex((x) => (badge.code && x.code === badge.code) || (badge.threshold != null && x.threshold === badge.threshold));
    if (idx < 0 && typeof badge.tier === 'number' && badge.tier >= 1) idx = badge.tier - 1;
    if (idx >= 0) {
      const filename = `${group}-${idx + 1}.webp`;
      if (Array.isArray(levelImages) && levelImages.includes(filename)) {
        return skinAsset(`/coach/img/art/ach/${filename}`, skin);
      }
    }
    if (GROUPS[group]?.image) return skinAsset(GROUPS[group].image, skin);
  }
  return skinAsset('/coach/img/art/ach/pr.webp', skin);
}

/**
 * Trả về chuỗi SVG cho icon nét neon đỏ-cam
 * @param {string} name
 * @param {number} size
 */
export function svgBadgeIcon(name, size = 32) {
  const common = `width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
  switch (name) {
    case 'coffee':
      return `<svg ${common}><path d="M6 10h14v9a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6V10z"/><path d="M20 12h2a3 3 0 0 1 3 3v1a3 3 0 0 1-3 3h-2"/><path d="M9 4v3M13 3v4M17 4v3"/><path d="M4 27h18"/></svg>`;
    case 'banhmi':
      return `<svg ${common}><ellipse cx="16" cy="16" rx="13" ry="7" transform="rotate(-15 16 16)"/><path d="M10 14l3-2M15 16l3-2M20 18l3-2"/></svg>`;
    case 'motorbike':
      return `<svg ${common}><circle cx="8" cy="22" r="4"/><circle cx="24" cy="22" r="4"/><path d="M8 22l6-8h4l4 8M14 14l2-6h3M12 18h8"/></svg>`;
    case 'lantern':
      return `<svg ${common}><line x1="16" y1="2" x2="16" y2="6"/><path d="M12 6h8l3 7-3 8h-8l-3-8z"/><circle cx="16" cy="14" r="3"/><line x1="16" y1="21" x2="16" y2="30"/><line x1="13" y1="27" x2="13" y2="29"/><line x1="19" y1="27" x2="19" y2="29"/></svg>`;
    case 'mountain':
      return `<svg ${common}><path d="M4 26L14 8l5 8 3-4 6 14H4z"/><path d="M11 14l3 3 3-2"/></svg>`;
    case 'drum':
      return `<svg ${common}><ellipse cx="16" cy="9" rx="12" ry="5"/><path d="M4 9v11c0 2.8 5.4 5 12 5s12-2.2 12-5V9"/><ellipse cx="16" cy="9" rx="4" ry="1.8"/><line x1="16" y1="7.2" x2="16" y2="10.8"/><line x1="12" y1="9" x2="20" y2="9"/><path d="M7 16l18 0"/></svg>`;
    case 'dumbbell':
      return `<svg ${common}><path d="M5 10v12M9 7v18M5 16h18M23 7v18M27 10v12"/></svg>`;
    case 'rice':
      return `<svg ${common}><path d="M5 15h22a11 11 0 0 1-22 0z"/><path d="M10 26h12"/><path d="M10 11c1-2 2-4 2-5M16 11c1-2 1.5-4 1-6M22 11c0-2-1-4-2-5"/></svg>`;
    case 'scale':
      return `<svg ${common}><rect x="5" y="5" width="22" height="22" rx="4"/><circle cx="16" cy="13" r="4"/><path d="M16 13l2-2M10 22h12"/></svg>`;
    case 'bicep':
      return `<svg ${common}><path d="M6 24c2-6 6-9 11-9 4 0 7 2 9 6"/><path d="M14 11a4 4 0 0 1 6 0c2 2 2 4 1 6-2 3-5 4-8 3-3-1-3-4-1-6z"/><path d="M6 24h20"/></svg>`;
    case 'trophy':
      return `<svg ${common}><path d="M8 6h16v6a8 8 0 0 1-16 0V6z"/><path d="M8 8H4a3 3 0 0 0 3 3h1M24 8h4a3 3 0 0 1-3 3h-1M16 14v7M10 25h12"/></svg>`;
    case 'running':
      return `<svg ${common}><circle cx="19" cy="6" r="3"/><path d="M14 13l4 3 4-2M10 25l4-7 3 2 3 6M17 16l-3 4-6-1"/></svg>`;
    case 'calendar':
      return `<svg ${common}><rect x="4" y="6" width="24" height="22" rx="3"/><line x1="4" y1="12" x2="28" y2="12"/><line x1="9" y1="3" x2="9" y2="7"/><line x1="23" y1="3" x2="23" y2="7"/><path d="M10 18l3 3 6-6"/></svg>`;
    case 'dice':
      return `<svg ${common}><rect x="5" y="5" width="22" height="22" rx="4"/><circle cx="11" cy="11" r="1.4" fill="currentColor"/><circle cx="21" cy="11" r="1.4" fill="currentColor"/><circle cx="16" cy="16" r="1.4" fill="currentColor"/><circle cx="11" cy="21" r="1.4" fill="currentColor"/><circle cx="21" cy="21" r="1.4" fill="currentColor"/></svg>`;
    case 'swap':
      return `<svg ${common}><path d="M5 11h19l-4-4"/><path d="M27 21H8l4 4"/></svg>`;
    case 'lock':
      return `<svg ${common}><rect x="6" y="12" width="20" height="15" rx="3"/><path d="M10 12V8a6 6 0 0 1 12 0v4"/><circle cx="16" cy="19" r="2"/></svg>`;
    default:
      return `<svg ${common}><circle cx="16" cy="16" r="10"/><path d="M12 16l3 3 5-6"/></svg>`;
  }
}

/**
 * Trạng thái âm báo (mặc định 'on')
 */
export function getSoundEnabled() { return soundOn(); }
export function setSoundEnabled(val) { setSound(val); }

/**
 * Phát âm thanh 'ting' WebAudio khi mở khóa huy hiệu (Zero external audio file)
 */
export function playChime() {
  if (typeof window === 'undefined') return;
  if (!getSoundEnabled()) return;
  if (getSkin() === 'pixel') {
    playPixelSfx('item_get', { volume: 0.85 });
    return;
  }

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    // Âm nốt 1: 587.33 Hz (D5) lướt nhẹ
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0, now);
    gain1.gain.linearRampToValueAtTime(0.2, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Âm nốt 2 (ting ngân vang): 880 Hz (A5)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.12);
    gain2.gain.setValueAtTime(0, now + 0.12);
    gain2.gain.linearRampToValueAtTime(0.28, now + 0.14);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.9);
  } catch (err) {
    // Trình duyệt có thể chặn khi chưa có tương tác
  }
}

/**
 * Tính toán các chỉ số hiện tại từ kho dữ liệu khách
 * @param {object} data
 * @param {Array} data.sessions - Danh sách buổi tập
 * @param {Array} data.mealChecks - Danh sách check bữa ăn
 * @param {Array} data.measurements - Lịch sử số đo / cân nặng
 * @param {Array} data.checkins - Lịch sử check-in tuần
 * @param {Array} data.personalRecords - Danh sách PR
 * @param {Array} data.dailySteps - Danh sách bước chân ngày
 * @param {number} [data.initialWeight] - Cân nặng ban đầu (intake hoặc lần đo đầu)
 * @param {number} [data.initialMuscle] - Khối lượng cơ ban đầu
 * @param {number} [data.runningKm] - Tổng số km chạy
 */
export function evaluateMetrics({
  sessions = [],
  mealChecks = [],
  measurements = [],
  checkins = [],
  personalRecords = [],
  initialWeight = null,
  initialMuscle = null,
  runningKm = null,
  freestyleCount = null,
  swapCount = null,
} = {}) {
  // 1. Số buổi tập đã hoàn thành
  const completedSessions = sessions.filter(
    (s) => s.status === 'completed' || s.completed_at || s.is_completed
  );
  const completedWorkouts = completedSessions.length;

  // 2. Chuỗi check bữa (ngày liên tiếp có level > 0)
  const mealDates = [
    ...new Set(
      mealChecks
        .filter((c) => c.level > 0 && c.check_date)
        .map((c) => c.check_date)
    ),
  ].sort();

  let maxMealStreak = 0;
  let curMealStreak = 0;
  let prevDate = null;
  for (const dStr of mealDates) {
    if (!prevDate) {
      curMealStreak = 1;
    } else {
      const p = new Date(prevDate);
      p.setDate(p.getDate() + 1);
      const exp = p.toISOString().slice(0, 10);
      if (dStr === exp) {
        curMealStreak++;
      } else {
        curMealStreak = 1;
      }
    }
    if (curMealStreak > maxMealStreak) maxMealStreak = curMealStreak;
    prevDate = dStr;
  }

  // 3. Giảm cân: Cân ban đầu - Cân thấp nhất hiện tại
  let weightLoss = 0;
  const weights = measurements.map((m) => m.weight_kg).filter((w) => w != null && w > 0);
  const startW = initialWeight || weights[0] || 0;
  if (startW > 0 && weights.length > 0) {
    const minW = Math.min(...weights);
    if (startW > minW) {
      weightLoss = Math.round((startW - minW) * 10) / 10;
    }
  }

  // 4. Tăng cơ: Cơ cao nhất - Cơ ban đầu (hoặc từ measurements.muscle_kg / inbody)
  let muscleGain = 0;
  const muscles = measurements.map((m) => m.muscle_mass_kg || m.muscle_kg || m.lean_mass_kg).filter((m) => m != null && m > 0);
  const startM = initialMuscle || muscles[0] || 0;
  if (startM > 0 && muscles.length > 0) {
    const maxM = Math.max(...muscles);
    if (maxM > startM) {
      muscleGain = Math.round((maxM - startM) * 10) / 10;
    }
  }

  // 5. Số kỷ lục PR
  const totalPRs = personalRecords.length;

  // 6. Km chạy tích lũy
  let totalRunningKm = runningKm || 0;
  if (runningKm == null) {
    // Tính tổng km từ log nếu có
    totalRunningKm = sessions.reduce((sum, s) => {
      const blocks = s.blocks || [];
      const dist = blocks.reduce((bsum, b) => {
        const items = b.items || [];
        return bsum + items.reduce((isum, it) => isum + (Number(it.distance_km) || 0), 0);
      }, 0);
      return sum + dist;
    }, 0);
  }

  // 7. Chuỗi check-in tuần
  const checkinWeeks = [...new Set(checkins.map((c) => c.week_start).filter(Boolean))].sort();
  let maxCheckinStreak = 0;
  let curCheckinStreak = 0;
  let prevWeek = null;
  for (const wStr of checkinWeeks) {
    if (!prevWeek) {
      curCheckinStreak = 1;
    } else {
      const p = new Date(prevWeek);
      p.setDate(p.getDate() + 7);
      const exp = p.toISOString().slice(0, 10);
      if (wStr === exp) {
        curCheckinStreak++;
      } else {
        curCheckinStreak = 1;
      }
    }
    if (curCheckinStreak > maxCheckinStreak) maxCheckinStreak = curCheckinStreak;
    prevWeek = wStr;
  }

  // 8. Thần Ngẫu Hứng: buổi tự do (adhoc) đã hoàn thành (>= 10 phút hoặc >= 3 hiệp ghi nhận)
  const freestyle = freestyleCount != null
    ? Number(freestyleCount) || 0
    : completedSessions.filter((s) => (
      (s.adhoc || s.is_adhoc) && (
        s.freestyleQualified
        || (Number(s.duration_min) || 0) >= 10
        || (Number(s.duration_sec) || 0) >= 600
        || (Number(s.done_sets ?? s.sets_done) || 0) >= 3
      )
    )).length;

  // 9. Vua Đổi Bài: số lần đổi bài trong các buổi đã hoàn thành (tối đa 3 lần/buổi chống cày)
  const swapMaster = swapCount != null
    ? Number(swapCount) || 0
    : completedSessions.reduce((sum, s) => sum + Math.min(3, Math.max(0, Number(s.swap_count ?? s.swapsCount ?? 0) || 0)), 0);

  return {
    workouts: completedWorkouts,
    meal_streak: maxMealStreak,
    weight_loss: weightLoss,
    muscle_gain: muscleGain,
    prs: totalPRs,
    running_km: Math.round(totalRunningKm * 100) / 100,
    checkin_streak: maxCheckinStreak,
    freestyle,
    swap_master: swapMaster,
  };
}

/**
 * Đánh giá trạng thái từng huy hiệu (đã đạt / tiến độ còn lại / huy hiệu mới)
 * @param {object} metrics - Chỉ số từ evaluateMetrics
 * @param {Set<string>|Array<string>} existingCodes - Các mã huy hiệu đã lưu trong DB
 */
export function evaluateBadges(metrics, existingCodes = []) {
  const codeSet = existingCodes instanceof Set ? existingCodes : new Set(existingCodes);

  return BADGES.map((b) => {
    const val = metrics[b.group] ?? 0;
    // DINO-029d: huy hiệu đã lưu trong DB luôn tính là đã đạt (kể cả khi số liệu sau đó giảm)
    const unlocked = val >= b.threshold || codeSet.has(b.code);
    const isNew = unlocked && !codeSet.has(b.code);
    const progress = unlocked ? 100 : Math.min(100, Math.max(0, Math.round((val / b.threshold) * 100)));
    const remaining = unlocked ? 0 : Math.max(0, b.threshold - val);

    let remainingLabel = '';
    if (!unlocked) {
      const remFmt = b.unit === 'kg' || b.unit === 'km' ? Math.round(remaining * 10) / 10 : Math.round(remaining).toLocaleString('vi-VN');
      remainingLabel = `còn ${remFmt} ${b.unit} nữa`;
    }

    return {
      ...b,
      current: val,
      unlocked,
      isNew,
      progress,
      remaining,
      remainingLabel,
    };
  });
}

/**
 * Lấy danh sách huy hiệu từ database
 * @param {string} clientId
 */
export async function fetchAchievements(clientId) {
  try {
    const client = await sb();
    const { data, error } = await client
      .from('achievements')
      .select('code, earned_at, value')
      .eq('client_id', clientId)
      .order('earned_at', { ascending: false });
    if (error) {
      console.warn('Lỗi đọc achievements:', error);
      return [];
    }
    return data || [];
  } catch (err) {
    console.warn('Lỗi fetchAchievements:', err);
    return [];
  }
}

/**
 * Lấy danh sách bước chân của khách
 * @param {string} clientId
 * @param {string} [fromDay]
 * @param {string} [toDay]
 */
export async function fetchDailySteps(clientId, fromDay, toDay) {
  try {
    const client = await sb();
    let q = client.from('daily_steps').select('id, day, steps, created_at').eq('client_id', clientId).order('day', { ascending: false });
    if (fromDay) q = q.gte('day', fromDay);
    if (toDay) q = q.lte('day', toDay);
    const { data, error } = await q;
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

/**
 * Lưu hoặc cập nhật số bước chân ngày
 * @param {string} clientId
 * @param {string} day - YYYY-MM-DD
 * @param {number} steps
 */
export async function logDailySteps(clientId, day, steps) {
  const val = Math.max(0, Math.min(200000, Number(steps) || 0));
  const client = await sb();
  const { data, error } = await client.from('daily_steps').upsert(
    { client_id: clientId, day, steps: val },
    { onConflict: 'client_id,day' }
  );
  if (error) throw error;
  return data;
}

/**
 * DINO-029d — Dựng dữ liệu đầu vào cho evaluateMetrics từ đúng các bảng thật của DB
 * (session_feedback, set_logs, block_items, weekly_checkins, measurements, inbody_scans…).
 * Hàm thuần, không gọi mạng → test được.
 */
const num = (v) => (v == null || v === '' ? null : Number(v));

export function achievementInputsFromRows({
  sessions: rawSessions = [], blocks = [], feedback = [], logs = [], items = [], exercises = [],
  mealChecks = [], measurements = [], scans = [], checkins = [], today = todayISO(),
} = {}) {
  const exById = new Map(exercises.map((e) => [e.id, e]));
  const rows = logRows(logs, items);
  // Km chạy: mọi hiệp đã xong của bài thuộc nhóm "run" (kể cả buổi chạy nhập từ đồng hồ)
  const runningKm = rows.reduce((sum, r) => {
    const cat = exById.get(r.exercise_id)?.category;
    if (!(r.distance_m > 0) || (cat && cat !== 'run')) return sum;
    return sum + r.distance_m / 1000;
  }, 0);

  const sessionMap = new Map((rawSessions || []).map((s) => [s.id, s]));
  const fbMap = new Map((feedback || []).map((f) => [f.session_id, f]));
  const doneSet = new Set((feedback || []).filter((f) => f.completed).map((f) => f.session_id));
  for (const s of (rawSessions || [])) {
    if (s.status === 'completed' || s.completed_at || s.is_completed) doneSet.add(s.id);
  }
  const blockToSession = new Map((blocks || []).map((b) => [b.id, b.session_id]));
  const itemById = new Map((items || []).map((i) => [i.id, i]));
  const doneSetsBySession = new Map();
  const durSecBySession = new Map();
  const swapsBySession = new Map();

  for (let idx = 0; idx < (logs || []).length; idx++) {
    const l = logs[idx];
    if (!l || l.done === false) continue;
    const it = itemById.get(l.block_item_id);
    const sid = l.session_id || it?.session_id || blockToSession.get(it?.block_id) || null;
    if (!sid) continue;
    doneSetsBySession.set(sid, (doneSetsBySession.get(sid) || 0) + 1);
    durSecBySession.set(sid, (durSecBySession.get(sid) || 0) + (Number(l.duration_sec) || 0));
    const swapped = Boolean(l.swapped_from) || Boolean(it?.exercise_id && l.exercise_id && l.exercise_id !== it.exercise_id);
    if (swapped) {
      if (!swapsBySession.has(sid)) swapsBySession.set(sid, new Set());
      swapsBySession.get(sid).add(l.block_item_id || l.swapped_from || `log_${idx}`);
    }
  }

  const sessions = [...doneSet].map((id) => {
    const raw = sessionMap.get(id) || {};
    const fb = fbMap.get(id) || {};
    const doneSets = raw.done_sets ?? raw.sets_done ?? doneSetsBySession.get(id) ?? 0;
    const durMin = fb.duration_min ?? raw.duration_min ?? ((raw.duration_sec || durSecBySession.get(id) || 0) / 60);
    const swapCnt = raw.swap_count ?? raw.swapsCount ?? (swapsBySession.get(id)?.size || 0);
    return {
      ...raw,
      id,
      is_completed: true,
      adhoc: Boolean(raw.adhoc || raw.is_adhoc),
      done_sets: doneSets,
      duration_min: durMin,
      swap_count: Math.min(3, swapCnt),
    };
  });

  // Cân nặng + khối cơ: gộp số đo tay và InBody, xếp theo ngày
  const body = [
    ...measurements.map((m) => ({ day: m.measured_on, weight_kg: num(m.weight_kg), muscle_kg: null })),
    ...scans.map((x) => ({ day: x.scanned_on, weight_kg: num(x.weight_kg), muscle_kg: num(x.smm_kg) })),
  ].filter((x) => x.day).sort((a, b) => a.day.localeCompare(b.day));
  return {
    sessions,
    mealChecks,
    measurements: body,
    checkins,
    personalRecords: prList(rows, exById, today),
    runningKm,
  };
}

/** Tải dữ liệu thật của 1 khách để tính huy hiệu. */
export async function loadAchievementInputs(clientId) {
  const d = await sb();
  const q = (t, cols) => d.from(t).select(cols).eq('client_id', clientId).then((r) => (r.error ? [] : r.data || []));
  const { loadExercises } = await import('./exercises.js');
  const [sessions, blocks, feedback, logs, items, mealChecks, measurements, scans, checkins, exercises] = await Promise.all([
    q('sessions', 'id, adhoc'),
    q('session_blocks', 'id, session_id'),
    q('session_feedback', 'session_id, completed'),
    q('set_logs', 'block_item_id, exercise_id, reps, load_kg, distance_m, duration_sec, done, logged_at, swapped_from'),
    q('block_items', 'id, block_id, exercise_id, hr_zone'),
    q('meal_checks', 'check_date, level'),
    q('measurements', 'measured_on, weight_kg'),
    q('inbody_scans', 'scanned_on, weight_kg, smm_kg'),
    q('weekly_checkins', 'week_start'),
    loadExercises().catch(() => []),
  ]);
  return achievementInputsFromRows({ sessions, blocks, feedback, logs, items, exercises, mealChecks, measurements, scans, checkins });
}

/**
 * Kiểm tra huy hiệu mới ở chế độ nền (mở app, xong buổi, có buổi chạy từ đồng hồ).
 * Giới hạn 1 lần / minGapMs để không tải lại liên tục.
 */
export async function refreshAchievements(clientId, { minGapMs = 0, canShow = null } = {}) {
  if (!clientId) return [];
  const key = 'dcoach_ach_checked_at';
  try {
    const last = Number(sessionStorage.getItem(key)) || 0;
    if (minGapMs > 0 && Date.now() - last < minGapMs) return [];
    sessionStorage.setItem(key, String(Date.now()));
  } catch { /* */ }
  try {
    const inputs = await loadAchievementInputs(clientId);
    if (canShow && !canShow()) { sessionStorage.removeItem(key); return []; }
    return await checkAndUnlockAchievements(clientId, inputs, { canShow });
  } catch (err) {
    console.warn('refreshAchievements:', err);
    return [];
  }
}

function badgeTierIndex(badge) {
  if (!badge?.group) return 1;
  const grp = BADGES.filter((x) => x.group === badge.group).sort((a, b) => a.threshold - b.threshold);
  const idx = grp.findIndex((x) => (badge.code && x.code === badge.code) || (badge.threshold != null && x.threshold === badge.threshold));
  return idx >= 0 ? idx + 1 : 1;
}

/** DINO-029d: bấm vào hình huy hiệu / cấp bậc để nghe lại tiếng của nó. */
export function playBadgeSound(badge) {
  stopAllSfx();
  if (getSkin() === 'pixel') {
    if (!soundOn()) return Promise.resolve(false);
    return Promise.resolve(playPixelBadgeSound(badge?.group || 'workouts', badgeTierIndex(badge)));
  }
  const snd = badge ? groupSound(badge.group) : null;
  if (snd) return playSfx(snd).then((ok) => { if (!ok) playChime(); return ok; });
  playChime();
  return Promise.resolve(true);
}
export function playTierSound(level) {
  stopAllSfx();
  const snd = tierSound(level);
  if (snd) return playSfx(snd).then((ok) => { if (!ok) playChime(); return ok; });
  playChime();
  return Promise.resolve(true);
}

/**
 * Kiểm tra và tự động mở khóa huy hiệu mới, lưu vào DB và kích hoạt modal chúc mừng
 * @param {string} clientId
 * @param {object} data - Dữ liệu đánh giá
 */
export async function checkAndUnlockAchievements(clientId, data, { canShow = null } = {}) {
  if (!clientId) return [];
  const existing = await fetchAchievements(clientId);
  const activeSet = new Set(BADGES.map((b) => b.code));
  const activeExisting = existing.filter((a) => activeSet.has(a.code));
  const existingCodes = new Set(activeExisting.map((a) => a.code));
  const metrics = evaluateMetrics(data);
  const evaluated = evaluateBadges(metrics, existingCodes);
  const newBadges = evaluated.filter((b) => b.isNew);
  // DINO-029d: kiểm tra nền mà người dùng đã rời màn / đang mở cửa sổ khác → chưa lưu, để lần sau chúc mừng
  if (newBadges.length && canShow && !canShow()) return [];

  if (newBadges.length > 0) {
    try {
      const client = await sb();
      const rows = newBadges.map((b) => ({
        client_id: clientId,
        code: b.code,
        value: b.threshold,
        earned_at: new Date().toISOString(),
      }));
      const { error } = await client.from('achievements').upsert(rows, { onConflict: 'client_id,code', ignoreDuplicates: true });
      if (error) console.warn('Lỗi ghi achievements:', error);
    } catch (err) {
      console.warn('Lỗi ghi achievements:', err);
    }

    // Hiển thị modal chúc mừng & phát âm (DINO-022c: lên cấp → hình + tiếng của cấp mới, giữ không tụt cấp)
    const before = existing.length > 0 ? getUserTier(activeExisting.length, existing.length).current.level : 0;
    const afterTier = getUserTier(activeExisting.length + newBadges.length, existing.length).current;
    showAchievementModal(newBadges, { tier: afterTier.level > before ? afterTier : null });
  }

  return newBadges;
}

/**
 * Hiển thị Modal chúc mừng mở khóa thành tựu mới với hiệu ứng scale + glow + confetti + ting WebAudio
 * @param {Array} newBadges
 */
export function showAchievementModal(newBadges, { tier = null } = {}) {
  if (!newBadges || !newBadges.length) return;
  if (typeof document === 'undefined') return;

  let dlg = document.getElementById('achievementCelebrationModal');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'achievementCelebrationModal';
    dlg.className = 'sheet modal-celebrate';
    document.body.appendChild(dlg);
  }

  let idx = 0;
  let autoTimer = null;
  let sfxTimer = null;
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const colors = getSkin() === 'pixel'
    ? ['#FFEC27', '#00E436', '#29ADFF', '#FF77A8', '#FFA300', '#A86CFF']
    : ['#E31837', '#FF6B00', '#FFB800', '#FF3B5C', '#FFFFFF'];

  const clearTimersAndParticles = () => {
    clearTimeout(autoTimer);
    clearTimeout(sfxTimer);
    autoTimer = null;
    sfxTimer = null;
    dlg.classList.remove('ach-shake');
    dlg.querySelectorAll('.ach-particle').forEach((p) => p.remove());
  };

  const renderBadge = (pos) => {
    clearTimersAndParticles();
    idx = pos;
    const b = newBadges[idx];
    const curTier = idx === 0 ? tier : null;
    const groupInfo = GROUPS[b.group] || {};
    const hasNext = idx < newBadges.length - 1;
    const highImpact = Boolean(curTier && curTier.level >= 2) || Number(b.tier || 0) >= 2 || b.group === 'streak' || b.group === 'pr';

    if (!reducedMotion) {
      // Triggers brief screen shake right at the badge slam impact
      void dlg.offsetWidth;
      dlg.classList.add('ach-shake');
    }

    const playCelebrationAudio = () => {
      stopAllSfx();
      if (getSkin() === 'pixel') {
        if (!soundOn()) return;
        if (curTier) playSfx(tierSound(curTier.level), { volume: 0.9 });
        else playPixelBadgeSound(b.group, badgeTierIndex(b));
        return;
      }
      const snd = curTier ? tierSound(curTier.level) : groupSound(b.group);
      if (snd) playSfx(snd).then((ok) => { if (!ok) playChime(); });
      else playChime();
    };
    if (reducedMotion) playCelebrationAudio();
    else sfxTimer = setTimeout(() => { if (dlg.open) playCelebrationAudio(); }, 250);

    dlg.innerHTML = `
      <div class="ach-stage" id="achStage">
        <div class="ach-hero">
          <div class="ach-rays" aria-hidden="true"></div>
          <div class="ach-flash" aria-hidden="true"></div>
          <div class="ach-ring" aria-hidden="true"></div>
          ${highImpact ? '<div class="ach-ring ach-ring--2" aria-hidden="true"></div>' : ''}
          <div class="ach-particles" id="achParticles" aria-hidden="true"></div>
          <div class="art-frame center ach-slam" style="margin: 0 auto; display:flex; justify-content:center;">
            <img src="${curTier ? curTier.image : badgeImage(b)}" alt="${esc(curTier ? curTier.name : b.name)}" class="art-eq-celebrate" width="180" height="180" loading="lazy" style="width:60%;max-width:180px;aspect-ratio:1/1;object-fit:contain;margin:0 auto">
          </div>
        </div>
        <div class="px-only px-label px-item-get">${pixelLabel('itemGet')}</div>
        <div class="modal-label" style="margin-top:20px;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:var(--tint);line-height:1.2">
          ${curTier ? `LÊN CẤP ${curTier.level}!` : 'THÀNH TỰU MỚI MỞ KHÓA!'}
        </div>
        <h2 class="modal-title" style="margin:8px 0 0;font-size:24px;font-weight:800;color:var(--text);line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(curTier ? curTier.name : b.name)}</h2>
        <div class="modal-desc small muted" style="margin-top:12px;font-size:14px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
          ${esc(curTier ? `${curTier.desc} — vừa mở thêm: ${b.name}` : b.desc)}
        </div>
        ${newBadges.length > 1 ? `<div class="badge badge--hot" style="margin-top:12px">${idx + 1} / ${newBadges.length} thành tựu mới</div>` : ''}
        <button type="button" class="btn btn--primary btn--block" id="btnCloseCelebration" style="margin-top:18px">
          ${hasNext ? 'Tiếp theo' : 'Tuyệt vời!'}
        </button>
      </div>
    `;

    if (!reducedMotion) {
      const pWrap = dlg.querySelector('#achParticles');
      const count = highImpact ? 36 : 26;
      for (let i = 0; i < count; i++) {
        const p = document.createElement('span');
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const dist = 85 + Math.random() * 125;
        const dx = `${Math.round(Math.cos(angle) * dist)}px`;
        const dy = `${Math.round(Math.sin(angle) * dist - 18)}px`;
        const rot = `${Math.round((Math.random() - 0.5) * 540)}deg`;
        const dur = `${(0.75 + Math.random() * 0.55).toFixed(2)}s`;
        const del = `${(0.18 + Math.random() * 0.14).toFixed(2)}s`;
        p.className = 'ach-particle' + (i % 2 === 0 ? ' ach-particle--round' : '');
        p.style.background = colors[i % colors.length];
        p.style.setProperty('--dx', dx);
        p.style.setProperty('--dy', dy);
        p.style.setProperty('--rot', rot);
        p.style.setProperty('--dur', dur);
        p.style.setProperty('--del', del);
        p.addEventListener('animationend', () => p.remove(), { once: true });
        pWrap.appendChild(p);
      }
    }

    const advanceOrClose = () => {
      if (hasNext) renderBadge(idx + 1);
      else dlg.close();
    };
    dlg.querySelector('#btnCloseCelebration').onclick = (e) => {
      e.stopPropagation();
      advanceOrClose();
    };
    const heroImg = dlg.querySelector('.ach-hero img');
    if (heroImg) {
      heroImg.style.cursor = 'pointer';
      heroImg.title = 'Bấm để nghe lại';
      heroImg.onclick = (e) => { e.stopPropagation(); clearTimeout(autoTimer); playCelebrationAudio(); };
    }
    dlg.querySelector('#achStage').onclick = (e) => {
      if (e.target.closest('button')) return;
      advanceOrClose();
    };

    if (hasNext) {
      autoTimer = setTimeout(() => {
        if (dlg.open) renderBadge(idx + 1);
      }, 1800);
    }
  };

  dlg.onclose = clearTimersAndParticles;
  try {
    dlg.showModal();
  } catch {
    dlg.setAttribute('open', 'true');
  }
  renderBadge(0);
}
