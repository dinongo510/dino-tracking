import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveTheme,
  contrastRatio,
  relativeLuminance,
  THEME_MODES,
} from '../../coach/js/lib/theme.js';

import {
  tonnageEquivalent,
  distanceEquivalent,
  TONNAGE_MILESTONES,
  DISTANCE_MILESTONES,
} from '../../coach/js/lib/equivalents.js';

import { avatarHtml } from '../../coach/js/lib/avatar.js';

// ---------------------------------------------------------------------------
// 1. Theme Mode & Time Logic
// ---------------------------------------------------------------------------
test('Theme: resolveTheme cho light và dark', () => {
  assert.equal(resolveTheme('light'), 'light');
  assert.equal(resolveTheme('dark'), 'dark');
});

test('Theme: resolveTheme(time) sáng từ 6:00 đến trước 18:00, tối các giờ còn lại', () => {
  const d10am = new Date('2026-11-29T10:00:00');
  assert.equal(resolveTheme('time', d10am), 'light', '10:00 sáng phải là light');

  const d6am = new Date('2026-11-29T06:00:00');
  assert.equal(resolveTheme('time', d6am), 'light', '6:00 sáng phải là light');

  const d5am59 = new Date('2026-11-29T05:59:59');
  assert.equal(resolveTheme('time', d5am59), 'dark', '5:59 sáng phải là dark');

  const d5pm59 = new Date('2026-11-29T17:59:59');
  assert.equal(resolveTheme('time', d5pm59), 'light', '17:59 chiều phải là light');

  const d6pm = new Date('2026-11-29T18:00:00');
  assert.equal(resolveTheme('time', d6pm), 'dark', '18:00 tối phải là dark');

  const d11pm = new Date('2026-11-29T23:30:00');
  assert.equal(resolveTheme('time', d11pm), 'dark', '23:30 đêm phải là dark');
});

// ---------------------------------------------------------------------------
// 2. WCAG AA Contrast Checks (Tương phản chữ >= 4.5:1)
// ---------------------------------------------------------------------------
test('Theme: Kiểm tra độ tương phản WCAG AA >= 4.5:1 cho bảng màu Sáng', () => {
  const bg = '#F6F1EC';
  const card = '#FFFFFF';
  const text = '#1D1416';
  const muted = '#6B5A5C';
  const btnText = '#9A0F1A';

  const rTextBg = contrastRatio(text, bg);
  assert.ok(rTextBg >= 4.5, `Chữ chính trên nền sáng (${rTextBg.toFixed(2)}) phải >= 4.5:1`);

  const rMutedBg = contrastRatio(muted, bg);
  assert.ok(rMutedBg >= 4.5, `Chữ phụ trên nền sáng (${rMutedBg.toFixed(2)}) phải >= 4.5:1`);

  const rMutedCard = contrastRatio(muted, card);
  assert.ok(rMutedCard >= 4.5, `Chữ phụ trên thẻ trắng (${rMutedCard.toFixed(2)}) phải >= 4.5:1`);

  const rBtnCard = contrastRatio(btnText, card);
  assert.ok(rBtnCard >= 4.5, `Chữ nút trên thẻ trắng (${rBtnCard.toFixed(2)}) phải >= 4.5:1`);

  // DINO-022b: Thẻ cấp bậc (.card--hi) chế độ Sáng dùng nền trắng → chữ phải đủ tương phản
  const tierCardBg = '#FFFFFF'; // card--hi light mode gradient effectively white
  const tierTitle = '#1D1416';  // --text in light
  const tierTint = '#9A0F1A';   // --tint in light (nhãn cấp bậc)
  const tierMuted = '#6B5A5C';  // --muted in light

  const rTierTitle = contrastRatio(tierTitle, tierCardBg);
  assert.ok(rTierTitle >= 4.5, `Thẻ cấp bậc: tiêu đề trên nền trắng (${rTierTitle.toFixed(2)}) phải >= 4.5:1`);

  const rTierTint = contrastRatio(tierTint, tierCardBg);
  assert.ok(rTierTint >= 4.5, `Thẻ cấp bậc: nhãn tint trên nền trắng (${rTierTint.toFixed(2)}) phải >= 4.5:1`);

  const rTierMuted = contrastRatio(tierMuted, tierCardBg);
  assert.ok(rTierMuted >= 4.5, `Thẻ cấp bậc: chữ phụ trên nền trắng (${rTierMuted.toFixed(2)}) phải >= 4.5:1`);

  // DINO-022b: Modal mở khóa huy hiệu (#achievementCelebrationModal) & #workoutCelebration chế độ Sáng
  const modalBg = '#FFFFFF';
  const modalTitle = '#1D1416';
  const modalLabel = '#9A0F1A';
  const modalDesc = '#6B5A5C';

  const rModalTitle = contrastRatio(modalTitle, modalBg);
  assert.ok(rModalTitle >= 4.5, `Modal: tiêu đề trên nền trắng (${rModalTitle.toFixed(2)}) phải >= 4.5:1`);

  const rModalLabel = contrastRatio(modalLabel, modalBg);
  assert.ok(rModalLabel >= 4.5, `Modal: nhãn trên nền trắng (${rModalLabel.toFixed(2)}) phải >= 4.5:1`);

  const rModalDesc = contrastRatio(modalDesc, modalBg);
  assert.ok(rModalDesc >= 4.5, `Modal: mô tả trên nền trắng (${rModalDesc.toFixed(2)}) phải >= 4.5:1`);
});

test('Theme: Kiểm tra độ tương phản WCAG AA >= 4.5:1 cho bảng màu Tối', () => {
  const darkBg = '#08080b';
  const darkText = '#f4f4f5';
  const darkMuted = '#a1a1aa';

  const rDarkText = contrastRatio(darkText, darkBg);
  assert.ok(rDarkText >= 4.5, `Chữ chính chế độ tối (${rDarkText.toFixed(2)}) phải >= 4.5:1`);

  const rDarkMuted = contrastRatio(darkMuted, darkBg);
  assert.ok(rDarkMuted >= 4.5, `Chữ phụ chế độ tối (${rDarkMuted.toFixed(2)}) phải >= 4.5:1`);
});

// ---------------------------------------------------------------------------
// 3. Quy đổi tổng tạ (tonnageEquivalent)
// ---------------------------------------------------------------------------
test('Equivalents: tonnageEquivalent quy đổi chuẩn theo mốc <= giá trị', () => {
  // 4.820 kg với mốc chọn 'wave' ra đúng 48 chiếc Honda Wave
  const waveEq = tonnageEquivalent(4820, 'wave');
  assert.equal(waveEq.count, 48);
  assert.equal(waveEq.text, '48 chiếc Honda Wave');
  assert.ok(waveEq.summary.includes('4.820 kg') && waveEq.summary.includes('48 chiếc Honda Wave'));

  // 4.820 kg tự động chọn mốc gần nhất <= 4.820 là xe bán tải (2.000 kg)
  const autoEq = tonnageEquivalent(4820);
  assert.equal(autoEq.milestone?.key, 'pickup');
  assert.equal(autoEq.count, 2);
  assert.equal(autoEq.text, '2 chiếc xe bán tải');
  assert.equal(autoEq.waveCount, 48);
  assert.ok(autoEq.waveSummary.includes('48 chiếc Honda Wave'));

  // Các mốc đơn vị khác
  assert.equal(tonnageEquivalent(11000).milestone?.key, 'bus');
  assert.equal(tonnageEquivalent(700).milestone?.key, 'cart');
  assert.equal(tonnageEquivalent(400).milestone?.key, 'buffalo');
  assert.equal(tonnageEquivalent(100).milestone?.key, 'wave');
  assert.equal(tonnageEquivalent(50).milestone?.key, 'rice_bag');

  // Trường hợp rỗng / 0 kg
  assert.equal(tonnageEquivalent(0).kg, 0);
});

// ---------------------------------------------------------------------------
// 4. Quy đổi cự ly (distanceEquivalent)
// ---------------------------------------------------------------------------
test('Equivalents: distanceEquivalent quy đổi chuẩn sang các mốc địa danh VN', () => {
  // 5 km -> qua cầu Long Biên ~2,3 km
  const e5k = distanceEquivalent(5);
  assert.equal(e5k.milestone?.key, 'long_bien');
  assert.ok(e5k.summary.includes('5 km') && e5k.summary.includes('lần qua cầu Long Biên'));

  // 6 km -> chặng Bến Thành -> Chợ Lớn
  assert.equal(distanceEquivalent(6).milestone?.key, 'bt_cl');

  // 21,1 km -> vòng Hồ Tây (17 km)
  const eHalf = distanceEquivalent(21.1);
  assert.equal(eHalf.milestone?.key, 'west_lake');
  assert.equal(eHalf.count, 1.2);

  // 100 km -> chặng Sài Gòn -> Vũng Tàu (95 km)
  assert.equal(distanceEquivalent(100).milestone?.key, 'sg_vt');

  // 1700 km -> chặng Hà Nội -> Sài Gòn
  assert.equal(distanceEquivalent(1700).milestone?.key, 'vn');
});

// ---------------------------------------------------------------------------
// 5. Ảnh đại diện HTML (avatarHtml)
// ---------------------------------------------------------------------------
test('Avatar: avatarHtml render thẻ img khi có URL và initials khi chưa có', () => {
  const withImg = avatarHtml({ full_name: 'Nguyễn Văn A', avatar_url: 'https://example.com/avatar.webp' }, 40);
  assert.ok(withImg.includes('<img src="https://example.com/avatar.webp"'));
  assert.ok(withImg.includes('alt="Nguyễn Văn A"'));

  const withoutImg = avatarHtml({ full_name: 'Nguyễn Văn A', avatar_url: null }, 40);
  assert.ok(withoutImg.includes('VA'));
  assert.ok(!withoutImg.includes('<img'));
});
