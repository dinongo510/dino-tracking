// DINO-065 — Component SVG 3 vòng tuần (Tập · Ăn · Check-in) & Lịch nhiệt 12 tuần
import { esc } from '../ui.js';
import { formatWeekRingsText } from './weekly.js';

const RING_COLORS = {
  train: 'var(--ring-train, var(--a1, #e5293d))',
  eat: 'var(--ring-eat, var(--ok, #22c55e))',
  checkin: 'var(--ring-ci, var(--a2, #38bdf8))',
};

const LEVEL_LABELS = ['Nghỉ', 'Nhẹ', 'Vừa', 'Nặng'];

function fmtDmY(iso) {
  if (!iso || iso.length < 10) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/**
 * Vẽ 3 vòng tròn đồng tâm bằng SVG stroke-dasharray, theo token màu của app.
 */
export function ringsSvg(rings = [], size = 44) {
  const s = Math.max(24, Number(size) || 44);
  const cx = 50;
  const cy = 50;
  const radii = [42, 30, 18];
  const sw = s >= 80 ? 8.5 : 9.5;
  const list = Array.isArray(rings) ? rings : [];
  const aria = list.map((r) => `${r.label}: ${r.text}`).join(', ') || 'Vòng tuần';

  const circles = radii.map((r, idx) => {
    const item = list[idx] || { key: ['train', 'eat', 'checkin'][idx], pct: 0 };
    const pct = Math.max(0, Math.min(1, Number(item.pct) || 0));
    const C = Math.round(2 * Math.PI * r * 100) / 100;
    const offset = Math.round(C * (1 - pct) * 100) / 100;
    const color = RING_COLORS[item.key] || RING_COLORS.train;
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--ring-track, var(--line))" stroke-opacity="0.35" stroke-width="${sw}"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"
        stroke-dasharray="${C} ${C}" stroke-dashoffset="${pct > 0 ? offset : C}"
        transform="rotate(-90 ${cx} ${cy})" style="transition:stroke-dashoffset .35s ease"/>
    `;
  }).join('');

  return `<svg class="dino-rings-svg" viewBox="0 0 100 100" width="${s}" height="${s}" role="img" aria-label="${esc(aria)}">${circles}</svg>`;
}

export function ringsSummaryCardHtml({ ringsData, size = 104, title = 'Nhịp tuần này' } = {}) {
  const rings = ringsData?.rings || [];
  const summary = ringsData?.summaryText || formatWeekRingsText(rings);
  return `
    <div class="card rings-card" id="weekRingsCard">
      <div class="rings-card__wrap">
        <div class="rings-card__svg">${ringsSvg(rings, size)}</div>
        <div class="rings-card__info">
          <div class="row row--between" style="gap:8px;align-items:baseline">
            <strong style="font-size:15px">${esc(title)}</strong>
          </div>
          <p class="rings-card__summary num">${esc(summary)}</p>
          <div class="rings-card__legend">
            ${rings.map((r) => `
              <span class="rings-leg-item">
                <i class="rings-leg-dot" style="background:${RING_COLORS[r.key] || RING_COLORS.train}"></i>
                <span>${esc(r.label)}: <b>${esc(r.text)}</b></span>
              </span>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function heatmap12Html({ grid, title = 'Lịch tập 12 tuần' } = {}) {
  const cells = grid?.cells || [];
  const dayNames = ['T2', '', 'T4', '', 'T6', '', 'CN'];
  return `
    <div class="card hm12-card" id="heatmap12Card">
      <div class="row row--between" style="margin-bottom:8px;gap:8px">
        <strong style="font-size:15px">${esc(title)}</strong>
        <span class="small muted">12 tuần gần nhất</span>
      </div>
      <div class="hm12-wrap">
        <div class="hm12-days" aria-hidden="true">
          ${dayNames.map((d) => `<span>${d}</span>`).join('')}
        </div>
        <div class="hm12-grid" role="grid" aria-label="${esc(title)}">
          ${cells.map((c) => {
            const cls = `hm12-cell hm12-lvl-${c.level}${c.isToday ? ' is-today' : ''}${c.isFuture ? ' is-future' : ''}`;
            const label = `${fmtDmY(c.date)} · ${LEVEL_LABELS[c.level] || 'Nghỉ'}${c.sets ? ` · ${c.sets} hiệp` : ''}${c.km ? ` · ${c.km} km` : ''}`;
            return `<span role="gridcell" tabindex="0" class="${cls}" data-hm-date="${c.date}" title="${esc(label)}" aria-label="${esc(label)}"></span>`;
          }).join('')}
        </div>
      </div>
      <div class="hm12-foot row row--between" style="margin-top:8px;gap:8px;flex-wrap:wrap">
        <div id="hm12Tooltip" class="small muted">Chạm vào một ô để xem buổi ngày đó.</div>
        <div class="hm12-legend small muted">
          <span>Nghỉ</span>
          <i class="hm12-cell hm12-lvl-0"></i>
          <i class="hm12-cell hm12-lvl-1"></i>
          <i class="hm12-cell hm12-lvl-2"></i>
          <i class="hm12-cell hm12-lvl-3"></i>
          <span>Nặng</span>
        </div>
      </div>
    </div>
  `;
}

export function bindHeatmap12(container, grid) {
  if (!container || !grid?.cells?.length) return;
  const byDate = new Map(grid.cells.map((c) => [c.date, c]));
  const tip = container.querySelector('#hm12Tooltip');
  const card = container.querySelector('#heatmap12Card');
  if (!card || !tip) return;
  const pickCell = (btn) => {
    const cell = byDate.get(btn?.dataset?.hmDate);
    if (!cell) return;
    card.querySelectorAll('.hm12-cell.is-picked').forEach((x) => x.classList.remove('is-picked'));
    btn.classList.add('is-picked');
    const parts = [fmtDmY(cell.date), LEVEL_LABELS[cell.level] || 'Nghỉ'];
    if (cell.titles.length) parts.push(cell.titles.join(', '));
    const stats = [];
    if (cell.sets > 0) stats.push(`${cell.sets} hiệp`);
    if (cell.volumeKg > 0) stats.push(`${cell.volumeKg.toLocaleString('vi-VN')} kg`);
    if (cell.km > 0) stats.push(`${String(cell.km).replace('.', ',')} km`);
    if (stats.length) parts.push(stats.join(' · '));
    tip.classList.remove('muted');
    tip.textContent = parts.join(' — ');
  };
  card.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-hm-date]');
    if (btn) pickCell(btn);
  });
  card.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const btn = e.target.closest?.('[data-hm-date]');
    if (!btn) return;
    e.preventDefault();
    pickCell(btn);
  });
}
