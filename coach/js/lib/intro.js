// DINO-022c — Màn mở đầu "DINOMETRIC" (~1,6 giây, mỗi ngày 1 lần).
// Logo quét sáng hiện dần, các chỉ số chạy rồi khóa lại, vạch quét đỏ cam lướt qua.
// Trình duyệt không cho phát tiếng khi chưa chạm, nên tiếng intro phát ở lần bấm Đăng nhập (views/auth.js).

const KEY = 'dcoach_intro_day';
const METRICS = [['BPM', 142], ['KG', 120], ['KM', 21.1], ['RPE', 8]];

export function shouldShowIntro(now = new Date(), store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  const day = now.toISOString().slice(0, 10);
  try { if (store && store.getItem(KEY) === day) return false; } catch { /* */ }
  if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return true;
}

export function showIntro() {
  if (typeof document === 'undefined' || !shouldShowIntro()) return Promise.resolve(false);
  try { localStorage.setItem(KEY, new Date().toISOString().slice(0, 10)); } catch { /* */ }
  const el = document.createElement('div');
  el.id = 'introSplash';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <div class="intro-grid"></div>
    <div class="intro-scan"></div>
    <div class="intro-core">
      <div class="intro-logo"><img src="/coach/icons/logo-mark.png" alt="" data-art-fixed width="92" height="84"></div>
      <div class="intro-word">DINOMET</div>
      <div class="intro-sub">METRIC-DRIVEN COACHING</div>
      <div class="intro-metrics">${METRICS.map(([k]) => `<span><b class="num" data-k="${k}">0</b><i>${k}</i></span>`).join('')}</div>
    </div>`;
  document.body.appendChild(el);
  // Số chạy: ngẫu nhiên nhanh rồi khóa đúng giá trị
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / 900);
    for (const [k, v] of METRICS) {
      const b = el.querySelector(`[data-k="${k}"]`);
      if (!b) continue;
      const val = p < 1 ? v * (0.4 + Math.random() * 0.8) : v;
      b.textContent = Number.isInteger(v) ? Math.round(val) : val.toFixed(1).replace('.', ',');
    }
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return new Promise((resolve) => {
    setTimeout(() => el.classList.add('intro-out'), 1550);
    setTimeout(() => { el.remove(); resolve(true); }, 1950);
    el.addEventListener('click', () => { el.classList.add('intro-out'); setTimeout(() => el.remove(), 300); }, { once: true });
  });
}
