// DINO-007 — Số đo & InBody (khách và coach cùng dùng)
import { glassNum } from '../../lib/glass.js';
import { $, esc, toast, busy, fmtDate } from '../../ui.js';
import { sb, viError } from '../../supabaseClient.js';
import { num } from '../client/intake.js';
import { uploadClientImage, signedUrls } from '../../lib/files.js';
import { isChrome } from '../../lib/skin.js';

const MEAS = [['weight_kg', 'Cân (kg)'], ['waist_cm', 'Eo (cm)'], ['hip_cm', 'Hông (cm)'], ['chest_cm', 'Ngực (cm)'],
  ['arm_cm', 'Tay (cm)'], ['thigh_cm', 'Đùi (cm)'], ['neck_cm', 'Cổ (cm)']];
const INB = [['weight_kg', 'Cân (kg)'], ['smm_kg', 'Cơ xương SMM (kg)'], ['pbf_pct', 'Tỉ lệ mỡ PBF (%)'], ['ffm_kg', 'Khối nạc FFM (kg)'],
  ['visceral_fat_level', 'Mỡ nội tạng (level)'], ['bmr_inbody', 'BMR InBody (kcal)']];
// Mũi tên xu hướng: với các chỉ số này giảm là tốt
const LOWER_IS_GOOD = new Set(['waist_cm', 'hip_cm', 'pbf_pct', 'visceral_fat_level']);

function delta(cur, prev, k) {
  if (cur == null || prev == null) return '';
  const d = Math.round((cur - prev) * 10) / 10;
  if (!d) return ' <span class="muted small">—</span>';
  const good = LOWER_IS_GOOD.has(k) ? d < 0 : k === 'smm_kg' || k === 'ffm_kg' ? d > 0 : null;
  const color = good == null ? 'var(--muted)' : good ? 'var(--ok)' : 'var(--warn)';
  return ` <span class="small" style="color:${color}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>`;
}

function table(rows, cols, dateKey, myId, urls) {
  if (!rows.length) return '<p class="muted small">Chưa có dữ liệu.</p>';
  return `<ul class="list body-hist${isChrome() && rows.length > 5 ? ' cx-cut' : ''}">${rows.map((r, i) => {
    const prev = rows[i + 1];
    const vals = cols.filter(([k]) => r[k] != null).map(([k, l]) => `<span class="small">${esc(l.split(' (')[0])}: <strong>${esc(r[k])}</strong>${delta(r[k], prev?.[k], k)}</span>`).join(' · ');
    return `<li style="display:block"><div class="row row--between"><strong>${fmtDate(r[dateKey])}</strong>
      <span class="badge">${r.entered_by === myId ? 'Bạn nhập' : r.entered_by === r.client_id ? 'Khách nhập' : 'Coach nhập'}</span></div>
      <div style="margin-top:4px">${vals || '<span class="muted small">—</span>'}</div>${r.sheet_photo_path && urls?.[r.sheet_photo_path] ? `<a class="small" href="${esc(urls[r.sheet_photo_path])}" target="_blank" rel="noopener">Xem ảnh phiếu InBody</a>` : ''}</li>`;
  }).join('')}</ul>`;
}

// Chrome: hằng ngày khách chỉ ghi cân và eo; phần còn lại gập lại
const fieldsHtml = (id, cols) => {
  const f = ([k, l]) => `<label class="field"><span>${esc(l)}</span><input class="input" name="${k}" inputmode="decimal"></label>`;
  if (!isChrome() || id !== 'dm') return cols.map(f).join('');
  return `<div class="cx-two">${cols.slice(0, 2).map(f).join('')}</div><details class="cx-more"><summary>Đo thêm hông, ngực, tay, đùi, cổ</summary><div class="cx-two">${cols.slice(2).map(f).join('')}</div></details>`;
};
const formHtml = (id, cols, dateKey) => `<dialog id="${id}"><form method="dialog">
  <h2>${id === 'dm' ? 'Thêm số đo' : 'Thêm kết quả InBody'}</h2>
  <label class="field"><span>Ngày</span><input class="input" name="${dateKey}" type="date" value="${new Date().toISOString().slice(0, 10)}" required></label>
  ${fieldsHtml(id, cols)}
  ${id === 'dm' ? '<label class="field"><span>Ghi chú</span><input class="input" name="note"></label>' : ''}
  ${id === 'di' ? '<label class="field"><span>Ảnh phiếu InBody (tùy chọn)</span><input class="input" type="file" accept="image/*" name="sheet" style="padding:8px"></label>' : ''}
  <div class="row"><button type="button" class="btn btn--ghost" data-close>Hủy</button><button class="btn btn--primary" style="flex:1">Lưu</button></div>
</form></dialog>`;

/** Vẽ phần Số đo + InBody vào phần tử `el`. */
export async function renderBody(el, clientId, myId) {
  const db = await sb();
  const [{ data: ms, error: e1 }, { data: ib, error: e2 }] = await Promise.all([
    db.from('measurements').select('*').eq('client_id', clientId).order('measured_on', { ascending: false }).order('created_at', { ascending: false }),
    db.from('inbody_scans').select('*').eq('client_id', clientId).order('scanned_on', { ascending: false }).order('created_at', { ascending: false }),
  ]);
  if (e1 || e2) throw e1 || e2;
  const ibUrls = await signedUrls(ib.map((r) => r.sheet_photo_path)).catch(() => ({}));
  const cut = (n) => (isChrome() && n > 5 ? `<button type="button" class="btn btn--ghost btn--block" data-bodyall>Xem cả ${n} lần</button>` : '');
  const last = ms.find((m) => m.weight_kg != null), first = [...ms].reverse().find((m) => m.weight_kg != null);
  const diff = last && first && last !== first ? Math.round((last.weight_kg - first.weight_kg) * 10) / 10 : null;
  const now = isChrome() && last ? `<div class="cx-now"><b>${glassNum(last.weight_kg)}</b><i>kg</i><span>${fmtDate(last.measured_on)}${diff ? `, ${diff < 0 ? 'giảm' : 'tăng'} ${String(Math.abs(diff)).replace('.', ',')} kg từ ${fmtDate(first.measured_on)}` : ''}</span></div>` : '';
  el.innerHTML = `
    ${now}    <div class="row row--between"><h2>Số đo</h2><button class="btn small" id="addM">+ Thêm</button></div>
    <div class="card">${table(ms, MEAS, 'measured_on', myId)}${cut(ms.length)}</div>
    <div class="row row--between"><h2>InBody</h2><button class="btn small" id="addI">+ Thêm</button></div>
    <div class="card">${table(ib, INB, 'scanned_on', myId, ibUrls)}${cut(ib.length)}</div>
    ${formHtml('dm', MEAS, 'measured_on')}${formHtml('di', INB, 'scanned_on')}`;

  el.querySelectorAll('[data-bodyall]').forEach((b) => { b.onclick = () => { b.previousElementSibling.classList.remove('cx-cut'); b.remove(); }; });

  const wire = (btn, dlgId, tableName, cols, dateKey) => {
    const dlg = $('#' + dlgId, el), f = dlg.querySelector('form');
    $(btn, el).onclick = () => { f.reset(); f[dateKey].value = new Date().toISOString().slice(0, 10); dlg.showModal(); };
    dlg.querySelector('[data-close]').onclick = () => dlg.close();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const row = { client_id: clientId, [dateKey]: f[dateKey].value };
      for (const [k] of cols) { const v = num(f[k].value); if (v != null) { if (Number.isNaN(v)) return toast(`"${f[k].value}" không phải số`, 'error'); row[k] = v; } }
      if (f.note?.value) row.note = f.note.value;
      const sheet = f.sheet?.files?.[0];
      if (Object.keys(row).length <= 2 && !sheet) return toast('Nhập ít nhất một chỉ số.', 'error');
      await busy(e.submitter, async () => {
        if (sheet) {
          try { row.sheet_photo_path = (await uploadClientImage(clientId, sheet, { subdir: 'inbody', prefix: row[dateKey] })).path; }
          catch (err) { return toast(err.message?.startsWith('Không') ? err.message : viError(err), 'error'); }
        }
        const { error } = await db.from(tableName).insert(row);
        if (error) return toast(viError(error), 'error');
        dlg.close(); toast('Đã lưu.'); renderBody(el, clientId, myId);
      });
    });
  };
  wire('#addM', 'dm', 'measurements', MEAS, 'measured_on');
  wire('#addI', 'di', 'inbody_scans', INB, 'scanned_on');
}
