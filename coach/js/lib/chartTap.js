// DINO-073 — Chạm / di chuột lên biểu đồ SVG để xem số liệu điểm gần nhất (thay cho <title> chỉ hiện khi rê chuột trên máy tính).
// Dùng chung cho mọi <figure class="chart"> do lib/charts.js vẽ: đọc các <circle data-x data-v> và nội dung <title>.

/** Chọn chấm gần nhất theo trục x (toạ độ viewBox). Hàm thuần để test. */
export function nearestDot(dots, vx) {
  let best = null, bestD = Infinity;
  for (const d of dots) {
    const dist = Math.abs(d.cx - vx);
    if (dist < bestD) { bestD = dist; best = d; }
  }
  return best;
}

let inited = false;

export function initChartTap(root = document) {
  if (inited || typeof root?.addEventListener !== 'function') return;
  inited = true;
  const clear = () => {
    root.querySelectorAll('.chart-tip').forEach((t) => t.remove());
    root.querySelectorAll('.chart circle.is-hot').forEach((c) => c.classList.remove('is-hot'));
  };
  root.addEventListener('pointerup', (e) => {
    const svg = e.target?.closest?.('.chart svg');
    if (!svg) { if (!e.target?.closest?.('.chart-tip')) clear(); return; }
    const fig = svg.closest('.chart');
    const circles = [...svg.querySelectorAll('circle[data-v]')];
    if (!circles.length) return;
    const pt = svg.createSVGPoint ? svg.createSVGPoint() : null;
    const ctm = svg.getScreenCTM?.();
    if (!pt || !ctm) return;
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(ctm.inverse());
    const hit = nearestDot(circles.map((c) => ({ el: c, cx: Number(c.getAttribute('cx')) })), p.x);
    if (!hit) return;
    clear();
    const c = hit.el;
    c.classList.add('is-hot');
    const text = c.querySelector('title')?.textContent || `${c.dataset.x}: ${c.dataset.v}`;
    const sp = svg.createSVGPoint();
    sp.x = Number(c.getAttribute('cx')); sp.y = Number(c.getAttribute('cy'));
    const scr = sp.matrixTransform(ctm);
    const box = fig.getBoundingClientRect();
    const tip = document.createElement('div');
    tip.className = 'chart-tip';
    tip.setAttribute('role', 'status');
    tip.textContent = text;
    const left = Math.min(Math.max(scr.x - box.left, 60), box.width - 60);
    tip.style.left = `${left}px`;
    tip.style.top = `${scr.y - box.top}px`;
    fig.appendChild(tip);
  });
  window.addEventListener('hashchange', clear);
}
