// DINO-021 — Quy đổi tổng tạ và cự ly cuối buổi tập (chất Việt Nam)

export const TONNAGE_MILESTONES = [
  { key: 'bus', name: 'chiếc xe buýt', weight: 11000, unit: 'chiếc', icon: '🚌' },
  { key: 'pickup', name: 'chiếc xe bán tải', weight: 2000, unit: 'chiếc', icon: '🛻' },
  { key: 'cart', name: 'xe ba gác chở đầy', weight: 700, unit: 'chiếc', icon: '🛺' },
  { key: 'buffalo', name: 'con trâu', weight: 400, unit: 'con', icon: '🐃' },
  { key: 'wave', name: 'chiếc Honda Wave', weight: 100, unit: 'chiếc', icon: '🛵' },
  { key: 'rice_bag', name: 'bao gạo', weight: 50, unit: 'bao', icon: '🌾' },
];

export const DISTANCE_MILESTONES = [
  { key: 'vn', name: 'chặng Hà Nội → Sài Gòn', dist: 1700, unit: 'chặng', icon: '✈️' },
  { key: 'sg_vt', name: 'chặng Sài Gòn → Vũng Tàu', dist: 95, unit: 'chặng', icon: '🏖️' },
  { key: 'west_lake', name: 'vòng Hồ Tây', dist: 17, unit: 'vòng', icon: '🌊' },
  { key: 'bt_cl', name: 'chặng Bến Thành → Chợ Lớn', dist: 6, unit: 'chặng', icon: '🏙️' },
  { key: 'long_bien', name: 'lần qua cầu Long Biên', dist: 2.3, unit: 'lần', icon: '🌉' },
];

/**
 * Quy đổi khối lượng tạ (kg) sang mốc gần nhất <= giá trị
 * @param {number} kg
 * @param {string} [preferredKey] - chọn trước mốc (vd 'wave')
 */
export function tonnageEquivalent(kg, preferredKey = null) {
  const num = Math.round(Number(kg)) || 0;
  if (num <= 0) {
    return {
      kg: 0,
      count: 0,
      milestone: null,
      text: '0 kg',
      sentence: 'chưa nâng tạ nào',
      summary: 'Chưa có khối lượng tạ trong buổi này.',
    };
  }

  let m = preferredKey ? TONNAGE_MILESTONES.find((x) => x.key === preferredKey) : null;
  if (!m) {
    // Tìm mốc gần nhất <= kg (danh sách đã xếp giảm dần)
    m = TONNAGE_MILESTONES.find((x) => x.weight <= num) || TONNAGE_MILESTONES[TONNAGE_MILESTONES.length - 1];
  }

  const count = Math.floor(num / m.weight) || 1;
  const text = `${count} ${m.name}`;
  const sentence = `bằng ${text}`;
  const formattedKg = num.toLocaleString('vi-VN');

  // Tính sẵn tương đương Honda Wave (rất quen thuộc ở VN)
  const waveCount = Math.floor(num / 100);
  const waveText = `${waveCount} chiếc Honda Wave`;
  const waveSummary = `Hôm nay bạn đã nâng ${formattedKg} kg — bằng ${waveText}`;

  return {
    kg: num,
    count,
    milestone: m,
    text,
    sentence,
    summary: `Hôm nay bạn đã nâng ${formattedKg} kg — ${sentence}`,
    waveCount,
    waveText,
    waveSummary,
  };
}

/**
 * Quy đổi cự ly (km) sang mốc gần nhất <= giá trị
 * @param {number} km
 * @param {string} [preferredKey]
 */
export function distanceEquivalent(km, preferredKey = null) {
  const num = Math.round((Number(km) || 0) * 100) / 100;
  if (num <= 0) {
    return {
      km: 0,
      count: 0,
      milestone: null,
      text: '0 km',
      sentence: 'chưa chạy cự ly nào',
      summary: 'Chưa có cự ly chạy trong buổi này.',
    };
  }

  let m = preferredKey ? DISTANCE_MILESTONES.find((x) => x.key === preferredKey) : null;
  if (!m) {
    m = DISTANCE_MILESTONES.find((x) => x.dist <= num) || DISTANCE_MILESTONES[DISTANCE_MILESTONES.length - 1];
  }

  let count = Math.round((num / m.dist) * 10) / 10;
  if (count >= 10) count = Math.floor(count);
  const countStr = String(count).replace('.', ',');
  const text = `${countStr} ${m.name}`;
  const sentence = `bằng ${text}`;
  const formattedKm = num.toLocaleString('vi-VN');

  return {
    km: num,
    count,
    milestone: m,
    text,
    sentence,
    summary: `Hôm nay bạn đã chạy ${formattedKm} km — ${sentence}`,
  };
}

/**
 * Hiệu ứng số chạy mượt mà từ 0 đến giá trị mục tiêu
 * @param {HTMLElement} el
 * @param {number} target
 * @param {number} [duration=900]
 * @param {Function} [formatter]
 */
export function animateCounter(el, target, duration = 900, formatter = (n) => n.toLocaleString('vi-VN')) {
  if (!el || typeof requestAnimationFrame === 'undefined') {
    if (el) el.textContent = formatter(target);
    return;
  }
  const isReduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (isReduced) {
    el.textContent = formatter(target);
    return;
  }

  const start = 0;
  const startTime = performance.now();

  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    // easeOutCubic
    const ease = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(start + (target - start) * ease);
    el.textContent = formatter(current);
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      el.textContent = formatter(target);
    }
  }

  requestAnimationFrame(step);
}
