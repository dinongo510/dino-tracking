// DINO-016 / DINO-016b — Tab Công cụ hỗ trợ: Đổi pace ⇄ km/h, Riegel dự đoán giải chạy, 1RM & % tạ, Lắp đĩa tạ, Quay WOD ngẫu nhiên
import { render, $, esc, icon } from '../../ui.js';
import { coachTabs } from '../coach/home.js';
import { clientTabs } from '../client/home.js';
import { fmtNum } from '../../lib/charts.js';
import {
  paceToSpeed, speedToPace, fmtPace, predictStandardRaces,
  oneRm, oneRmPercentages, plateLoad, randomWod, wodToAdhoc,
} from '../../lib/tools.js';
import { loadExercises, filterExercises } from '../../lib/exercises.js';
import { playSfx } from '../../lib/sfx.js';
import { WODS, WOD_TYPES } from '../../lib/wods.js';

function parseDec(val, def = 0) {
  if (val == null) return def;
  const s = String(val).trim().replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? def : n;
}

export async function toolsView({ profile }) {
  const isCoach = profile?.role === 'coach';
  if (isCoach) coachTabs(); else clientTabs();
  render('<div id="toolsHost"></div>');
  return mountTools($('#toolsHost'), { inSession: false, profile });
}

export function mountTools(container, { inSession = false, defaultLoad = null, profile = null } = {}) {
  if (!container) return;
  const q = (sel) => container.querySelector(sel);

  // Giá trị khởi tạo
  let paceMin = 5, paceSec = 0;
  let speedKmH = 12.0;
  let testDistKm = 10, testMin = 50, testSec = 0;
  let rmLoad = 80, rmReps = 8;
  let plateTarget = defaultLoad != null && Number(defaultLoad) > 0 ? Number(defaultLoad) : 87.5;
  let plateBar = 20;
  let curWodType = 'all', curWodMin = 0;
  let curWod = randomWod(WODS);

  function renderView() {
    const preds = predictStandardRaces(testDistKm, testMin * 60 + testSec);
    const rm = oneRm(rmLoad, rmReps);
    const pcts = oneRmPercentages(rm.epley);
    const pl = plateLoad(plateTarget, plateBar);

    container.innerHTML = `
      <div id="tools">
        ${inSession ? '' : `<div class="row row--between" style="align-items:center;gap:8px">
          <h1 style="margin:0">Công cụ hỗ trợ</h1>
          ${profile?.role !== 'coach' ? `<a class="btn btn--ghost small" href="#/client/library" id="btnToolsClientLib" style="display:inline-flex;align-items:center;gap:4px">${icon('book', 14)} Kho bài tập →</a>` : ''}
        </div>
        <p class="muted small" style="margin-top:2px">Tính toán pace, dự đoán giải chạy, tính 1RM, lắp đĩa tạ và quay WOD ngẫu nhiên.</p>`}

        <!-- 1. Pace & Dự đoán giải chạy -->
        <div class="card" id="cardPace" style="margin-top:12px;padding:20px 16px;text-align:center">
          <div class="art-frame" style="margin:0 auto 16px;width:72px;height:72px">
            <img src="/coach/img/art/tool/pace.webp" width="72" height="72" alt="Pace" style="width:100%;height:100%;object-fit:contain">
          </div>
          <h2 style="margin:0 auto;font-size:18px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">Pace &amp; Dự đoán giải chạy</h2>
          <p class="small muted" style="margin:6px auto 16px;max-width:340px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
            Quy đổi giữa pace (phút:giây/km) và vận tốc chạy máy (km/h), dự đoán thời gian hoàn thành cự ly.
          </p>
          
          <div class="row" style="gap:10px;align-items:flex-end;flex-wrap:wrap;text-align:left">
            <div style="flex:1;min-width:140px">
              <label class="small muted">Pace (phút : giây / km)</label>
              <div class="row" style="gap:6px;margin-top:4px;align-items:center">
                <input class="input small num" id="p_m" type="text" inputmode="numeric" value="${paceMin}" style="min-width:64px;width:100%;text-align:center;font-size:20px;padding:4px 6px">
                <span style="font-weight:700;line-height:36px">:</span>
                <input class="input small num" id="p_s" type="text" inputmode="numeric" value="${String(paceSec).padStart(2, '0')}" style="min-width:64px;width:100%;text-align:center;font-size:20px;padding:4px 6px">
              </div>
            </div>
            <div style="display:flex;align-items:center;padding-bottom:10px;font-size:18px;color:var(--tint)">⇄</div>
            <div style="flex:1;min-width:120px">
              <label class="small muted">Vận tốc (km/h)</label>
              <input class="input small num" id="p_spd" type="text" inputmode="decimal" value="${fmtNum(speedKmH, 1)}" style="margin-top:4px;min-width:64px;width:100%;text-align:center;font-size:20px;padding:4px 6px">
            </div>
          </div>

          <div style="margin-top:14px;border-top:1px solid rgba(255,255,255,.07);padding-top:12px;text-align:left">
            <div class="small"><strong>Dự đoán giải chạy (Riegel formula):</strong></div>
            <div class="row" style="gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap">
              <span class="small muted">Căn cứ:</span>
              <div class="row" style="gap:4px;align-items:center">
                <input class="input small num" id="t_dist" type="text" inputmode="decimal" value="${fmtNum(testDistKm, 1)}" style="min-width:64px;width:72px;text-align:center;font-size:20px;padding:4px 6px">
                <span class="small muted">km</span>
              </div>
              <span class="small muted">hết</span>
              <div class="row" style="gap:4px;align-items:center">
                <input class="input small num" id="t_min" type="text" inputmode="numeric" value="${testMin}" style="min-width:64px;width:68px;text-align:center;font-size:20px;padding:4px 6px">
                <span class="small muted">p</span>
              </div>
              <div class="row" style="gap:4px;align-items:center">
                <input class="input small num" id="t_sec" type="text" inputmode="numeric" value="${testSec}" style="min-width:64px;width:68px;text-align:center;font-size:20px;padding:4px 6px">
                <span class="small muted">s</span>
              </div>
            </div>
            
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:10px" id="racePredGrid">
              ${preds.map((p) => `
                <div class="card" style="padding:8px 10px;background:var(--bg)">
                  <div class="small muted" style="font-size:11px">${esc(p.label)}</div>
                  <strong style="font-size:15px;color:var(--tint)">${esc(p.timeFormatted)}</strong>
                  <div class="small muted" style="font-size:10.5px">Pace ${esc(p.paceFormatted)}/km</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- 2. 1RM & % tạ -->
        <div class="card" id="card1RM" style="margin-top:14px;padding:20px 16px;text-align:center">
          <div class="art-frame" style="margin:0 auto 16px;width:72px;height:72px">
            <img src="/coach/img/art/ach/pr.webp" width="72" height="72" alt="1RM" style="width:100%;height:100%;object-fit:contain">
          </div>
          <h2 style="margin:0 auto;font-size:18px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">1RM &amp; Bảng phần trăm tạ</h2>
          <p class="small muted" style="margin:6px auto 16px;max-width:340px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
            Tính mức tạ 1 rep tối đa (1RM) từ số rep thực tế và bảng tỷ lệ % sức mạnh.
          </p>

          <div class="row" style="gap:10px;flex-wrap:wrap;text-align:left">
            <div style="flex:1;min-width:120px">
              <label class="small muted">Mức tạ (kg)</label>
              <input class="input small num" id="rm_kg" type="text" inputmode="decimal" value="${fmtNum(rmLoad, 1)}" style="margin-top:4px;min-width:64px;width:100%;text-align:center;font-size:20px;padding:4px 6px">
            </div>
            <div style="flex:1;min-width:120px">
              <label class="small muted">Số rep (lần)</label>
              <input class="input small num" id="rm_reps" type="text" inputmode="numeric" value="${rmReps}" style="margin-top:4px;min-width:64px;width:100%;text-align:center;font-size:20px;padding:4px 6px">
            </div>
          </div>

          <div class="row" style="gap:10px;margin-top:12px;background:var(--bg);padding:10px;border-radius:12px">
            <div style="flex:1;text-align:center">
              <div class="small muted">1RM Epley (chuẩn)</div>
              <strong style="font-size:22px;color:var(--tint)" id="rm_res_epley">${fmtNum(rm.epley, 1)} <small style="font-size:13px">kg</small></strong>
            </div>
            <div style="width:1px;background:rgba(255,255,255,.1)"></div>
            <div style="flex:1;text-align:center">
              <div class="small muted">1RM Brzycki</div>
              <strong style="font-size:22px" id="rm_res_brz">${fmtNum(rm.brzycki, 1)} <small style="font-size:13px">kg</small></strong>
            </div>
          </div>

          <details style="margin-top:10px;text-align:left">
            <summary class="small" style="cursor:pointer;color:var(--tint)">Xem bảng tỷ lệ % 1RM (${fmtNum(rm.epley, 1)} kg)</summary>
            <table class="small" style="width:100%;border-collapse:collapse;margin-top:6px" id="rmTable">
              <thead><tr class="muted"><th style="text-align:left;padding:4px">Tỷ lệ</th><th style="padding:4px">Mức tạ</th><th style="text-align:right;padding:4px">Rep ước tính</th></tr></thead>
              <tbody>
                ${pcts.map((p) => `<tr style="border-top:1px solid rgba(255,255,255,.05)"><td style="padding:4px"><strong>${p.pct}%</strong></td><td style="padding:4px;text-align:center"><strong style="color:var(--tint)">${fmtNum(p.load, 1)} kg</strong></td><td style="padding:4px;text-align:right;color:var(--text-muted)">~${p.repsEst || '—'} rep</td></tr>`).join('')}
              </tbody>
            </table>
          </details>
        </div>

        <!-- 3. Lắp đĩa tạ -->
        <div class="card" id="cardPlates" style="margin-top:14px;padding:20px 16px;text-align:center">
          <div class="art-frame" style="margin:0 auto 16px;width:72px;height:72px">
            <img src="/coach/img/art/tool/tinh-ta.webp" width="72" height="72" alt="Lắp đĩa tạ" style="width:100%;height:100%;object-fit:contain">
          </div>
          <h2 style="margin:0 auto;font-size:18px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">Máy tính lắp đĩa tạ</h2>
          <p class="small muted" style="margin:6px auto 16px;max-width:340px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
            Chia đều đĩa tạ tiêu chuẩn (25, 20, 15, 10, 5, 2.5, 1.25 kg) vào 2 bên đòn.
          </p>

          <div class="row" style="gap:10px;flex-wrap:wrap;text-align:left">
            <div style="flex:1;min-width:130px">
              <label class="small muted">Mức tạ mục tiêu (kg)</label>
              <input class="input small num" id="pl_target" type="text" inputmode="decimal" value="${fmtNum(plateTarget, 1)}" style="margin-top:4px;min-width:64px;width:100%;text-align:center;font-size:20px;padding:4px 6px">
            </div>
            <div style="flex:1;min-width:130px">
              <label class="small muted">Đòn tạ</label>
              <select class="input small" id="pl_bar" style="margin-top:4px;width:100%">
                <option value="20" ${plateBar === 20 ? 'selected' : ''}>Đòn 20 kg (Nam / Olympic)</option>
                <option value="15" ${plateBar === 15 ? 'selected' : ''}>Đòn 15 kg (Nữ)</option>
              </select>
            </div>
          </div>

          <div class="card" style="margin-top:12px;background:var(--bg);padding:12px;text-align:left" id="plResultBox">
            <div class="small muted">Mỗi bên lắp:</div>
            ${pl.eachSide.length ? `
              <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">
                ${pl.eachSide.map((p) => `
                  <span class="badge badge--ok" style="font-size:13px;padding:6px 10px">
                    ${fmtNum(p.plate, 2)} kg ${p.count > 1 ? `× ${p.count}` : ''}
                  </span>
                `).join('')}
              </div>
            ` : '<p class="small muted" style="margin:6px 0 0">Chỉ dùng thanh đòn rỗng, không cần lắp thêm đĩa.</p>'}

            ${pl.remainder > 0 ? `
              <div class="small" style="color:var(--warn);margin-top:8px;display:flex;align-items:center;gap:4px">
                ${icon('alert', 16)} Dư <strong>${fmtNum(pl.remainder, 2)} kg</strong> không lắp được bằng đĩa chuẩn (thực tế lắp được: ${fmtNum(pl.totalLoaded, 2)} kg).
              </div>
            ` : ''}
          </div>
        </div>

        <!-- 4. WOD ngẫu nhiên -->
        <div class="card" id="cardWod" style="margin-top:14px;padding:20px 16px;text-align:center">
          <div class="art-frame" style="margin:0 auto 16px;width:72px;height:72px">
            <img src="/coach/img/art/tool/wod-ngau-nhien.webp" width="72" height="72" alt="WOD Roulette" style="width:100%;height:100%;object-fit:contain">
          </div>
          <h2 style="margin:0 auto;font-size:18px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">WOD ngẫu nhiên (50+ WOD)</h2>
          <p class="small muted" style="margin:6px auto 16px;max-width:340px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
            Quay ngẫu nhiên từ kho bài tập kinh điển (CrossFit Benchmark Girls, Heroes, Hyrox & Chippers).
          </p>

          <div class="row" style="gap:8px;margin-bottom:10px;text-align:left">
            <select class="input small" id="wod_type" style="flex:1">
              ${WOD_TYPES.map((t) => `<option value="${t.key}" ${curWodType === t.key ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
            </select>
            <select class="input small" id="wod_min" style="flex:1">
              <option value="0" ${curWodMin === 0 ? 'selected' : ''}>Mọi thời lượng</option>
              <option value="15" ${curWodMin === 15 ? 'selected' : ''}>≤ 15 phút</option>
              <option value="20" ${curWodMin === 20 ? 'selected' : ''}>≤ 20 phút</option>
              <option value="30" ${curWodMin === 30 ? 'selected' : ''}>≤ 30 phút</option>
              <option value="45" ${curWodMin === 45 ? 'selected' : ''}>≤ 45 phút</option>
              <option value="60" ${curWodMin === 60 ? 'selected' : ''}>≤ 60 phút</option>
            </select>
          </div>

          <button type="button" class="btn btn--primary btn--block" id="spinWod" style="margin-bottom:12px;display:inline-flex;align-items:center;justify-content:center;gap:6px">${icon('dice', 18)} Quay WOD khác</button>

          <div id="wodCard" class="card" style="background:var(--bg);padding:14px;border:1px solid var(--tint);text-align:left">
            ${curWod ? `
              <div class="row row--between">
                <strong style="font-size:17px;color:var(--tint)">${esc(curWod.name)}</strong>
                <span class="badge">${esc(curWod.type.toUpperCase())} · ${curWod.minutes}p</span>
              </div>
              <ul class="list small" style="margin:10px 0;gap:4px">
                ${curWod.items.map((it) => `<li>• ${esc(it)}</li>`).join('')}
              </ul>
              <div class="small muted" style="margin-top:6px"><em>${esc(curWod.note)}</em></div>
              ${curWod.rxMale || curWod.rxFemale ? `
                <div class="small muted" style="margin-top:6px;font-size:11px">
                  ${curWod.rxMale ? `Rx Nam: <strong>${esc(curWod.rxMale)}</strong>` : ''}
                  ${curWod.rxFemale ? ` · Rx Nữ: <strong>${esc(curWod.rxFemale)}</strong>` : ''}
                </div>
              ` : ''}
            ` : '<p class="small muted">Không tìm thấy WOD phù hợp bộ lọc.</p>'}
          </div>
          ${inSession ? '' : `<button type="button" class="btn btn--block" id="doWod" style="margin-top:12px;display:inline-flex;align-items:center;justify-content:center;gap:6px"${curWod ? '' : ' hidden'}>${icon('dumbbell', 16)} Tập WOD này — ghi lại luôn</button>
          <p class="small muted" style="margin:8px 0 0;text-align:center">Tạo buổi tự do có sẵn các bài của WOD, Coach sẽ thấy kết quả.</p>`}
        </div>
      </div>
    `;

    // Gắn sự kiện tương tác (scoped vào container để chạy được cả trong modal/sheet)
    // 1. Pace Converter
    const pM = q('#p_m'), pS = q('#p_s'), pSpd = q('#p_spd');
    pM.oninput = () => {
      paceMin = Math.max(0, parseInt(pM.value, 10) || 0);
      speedKmH = paceToSpeed(paceMin * 60 + paceSec);
      pSpd.value = fmtNum(speedKmH, 1);
      updateRacePreds();
    };
    pS.oninput = () => {
      paceSec = Math.max(0, Math.min(59, parseInt(pS.value, 10) || 0));
      speedKmH = paceToSpeed(paceMin * 60 + paceSec);
      pSpd.value = fmtNum(speedKmH, 1);
      updateRacePreds();
    };
    pSpd.oninput = () => {
      speedKmH = Math.max(0, parseDec(pSpd.value, 0));
      const s = speedToPace(speedKmH);
      paceMin = Math.floor(s / 60);
      paceSec = Math.round(s % 60);
      pM.value = paceMin;
      pS.value = String(paceSec).padStart(2, '0');
      updateRacePreds();
    };

    const tDist = q('#t_dist'), tMin = q('#t_min'), tSec = q('#t_sec');
    const onRaceInput = () => {
      testDistKm = Math.max(0.1, parseDec(tDist.value, 10));
      testMin = Math.max(0, parseInt(tMin.value, 10) || 0);
      testSec = Math.max(0, Math.min(59, parseInt(tSec.value, 10) || 0));
      updateRacePreds();
    };
    tDist.oninput = onRaceInput;
    tMin.oninput = onRaceInput;
    tSec.oninput = onRaceInput;

    function updateRacePreds() {
      const el = q('#racePredGrid');
      if (!el) return;
      const ps = predictStandardRaces(testDistKm, testMin * 60 + testSec);
      el.innerHTML = ps.map((p) => `
        <div class="card" style="padding:8px 10px;background:var(--bg)">
          <div class="small muted" style="font-size:11px">${esc(p.label)}</div>
          <strong style="font-size:15px;color:var(--tint)">${esc(p.timeFormatted)}</strong>
          <div class="small muted" style="font-size:10.5px">Pace ${esc(p.paceFormatted)}/km</div>
        </div>
      `).join('');
    }

    // 2. 1RM
    const rmK = q('#rm_kg'), rmR = q('#rm_reps');
    const onRmInput = () => {
      rmLoad = Math.max(0, parseDec(rmK.value, 0));
      rmReps = Math.max(1, parseInt(rmR.value, 10) || 1);
      const r = oneRm(rmLoad, rmReps);
      const elEp = q('#rm_res_epley'), elBr = q('#rm_res_brz');
      if (elEp) elEp.innerHTML = `${fmtNum(r.epley, 1)} <small style="font-size:13px">kg</small>`;
      if (elBr) elBr.innerHTML = `${fmtNum(r.brzycki, 1)} <small style="font-size:13px">kg</small>`;
      const tbl = q('#rmTable tbody');
      if (tbl) {
        const ps = oneRmPercentages(r.epley);
        tbl.innerHTML = ps.map((p) => `<tr style="border-top:1px solid rgba(255,255,255,.05)"><td style="padding:4px"><strong>${p.pct}%</strong></td><td style="padding:4px;text-align:center"><strong style="color:var(--tint)">${fmtNum(p.load, 1)} kg</strong></td><td style="padding:4px;text-align:right;color:var(--text-muted)">~${p.repsEst || '—'} rep</td></tr>`).join('');
      }
    };
    rmK.oninput = onRmInput;
    rmR.oninput = onRmInput;

    // 3. Plate calc
    const plT = q('#pl_target'), plB = q('#pl_bar');
    const onPlInput = () => {
      plateTarget = Math.max(0, parseDec(plT.value, 0));
      plateBar = parseDec(plB.value, 20);
      const res = plateLoad(plateTarget, plateBar);
      const box = q('#plResultBox');
      if (!box) return;
      box.innerHTML = `
        <div class="small muted">Mỗi bên lắp:</div>
        ${res.eachSide.length ? `
          <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">
            ${res.eachSide.map((p) => `
              <span class="badge badge--ok" style="font-size:13px;padding:6px 10px">
                ${fmtNum(p.plate, 2)} kg ${p.count > 1 ? `× ${p.count}` : ''}
              </span>
            `).join('')}
          </div>
        ` : '<p class="small muted" style="margin:6px 0 0">Chỉ dùng thanh đòn rỗng, không cần lắp thêm đĩa.</p>'}
        ${res.remainder > 0 ? `
          <div class="small" style="color:var(--warn);margin-top:8px;display:flex;align-items:center;gap:4px">
            ${icon('alert', 16)} Dư <strong>${fmtNum(res.remainder, 2)} kg</strong> không lắp được bằng đĩa chuẩn (thực tế lắp được: ${fmtNum(res.totalLoaded, 2)} kg).
          </div>
        ` : ''}
      `;
    };
    plT.oninput = onPlInput;
    plB.onchange = onPlInput;

    // 4. WOD
    const wType = q('#wod_type'), wMin = q('#wod_min'), btnSpin = q('#spinWod');
    const doWod = q('#doWod');
    if (doWod) doWod.onclick = () => { if (curWod) startWod(curWod).catch(() => {}); };
    wType.onchange = () => { curWodType = wType.value; };
    wMin.onchange = () => { curWodMin = parseInt(wMin.value, 10) || 0; };
    btnSpin.onclick = () => {
      curWod = randomWod(WODS, { type: curWodType, minutes: curWodMin });
      playSfx('ui-dice', { volume: 0.8 });
      const card = q('#wodCard');
      if (!card) return;
      const doBtn = q('#doWod'); if (doBtn) doBtn.hidden = !curWod;
      if (!curWod) {
        card.innerHTML = '<p class="small muted">Không tìm thấy WOD phù hợp bộ lọc.</p>';
        return;
      }
      card.innerHTML = `
        <div class="row row--between">
          <strong style="font-size:17px;color:var(--tint)">${esc(curWod.name)}</strong>
          <span class="badge">${esc(curWod.type.toUpperCase())} · ${curWod.minutes}p</span>
        </div>
        <ul class="list small" style="margin:10px 0;gap:4px">
          ${curWod.items.map((it) => `<li>• ${esc(it)}</li>`).join('')}
        </ul>
        <div class="small muted" style="margin-top:6px"><em>${esc(curWod.note)}</em></div>
        ${curWod.rxMale || curWod.rxFemale ? `
          <div class="small muted" style="margin-top:6px;font-size:11px">
            ${curWod.rxMale ? `Rx Nam: <strong>${esc(curWod.rxMale)}</strong>` : ''}
            ${curWod.rxFemale ? ` · Rx Nữ: <strong>${esc(curWod.rxFemale)}</strong>` : ''}
          </div>
        ` : ''}
      `;
    };
  }

  renderView();
}

/** DINO-022c: WOD đang hiện → buổi tự do (mở màn tạo buổi, điền sẵn; khách bấm "Tạo buổi & Bắt đầu tập"). */
export async function startWod(wod) {
  const exList = await loadExercises();
  const draft = wodToAdhoc(wod, exList, filterExercises);
  try { sessionStorage.setItem('dcoach_adhoc_prefill', JSON.stringify(draft)); } catch { /* */ }
  location.hash = '#/client/adhoc/new';
}
