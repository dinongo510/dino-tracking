// DINO-036 — Quyền riêng tư, đồng ý xử lý dữ liệu (NĐ 13/2023), xuất JSON & yêu cầu xóa tài khoản
import { sb } from '../supabaseClient.js';
import { saveConsent } from '../auth.js';
import { notifyEvent } from './push.js';
import { esc, toast, busy, icon } from '../ui.js';

const CONSENT_KEY = (uid) => `dcoach_consent_at_${uid}`;

export const CONSENT_TEXT = 'Tôi đồng ý cho Coach Dino xử lý dữ liệu sức khỏe của tôi để huấn luyện';

export function getSavedConsentAt(uid, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  if (!uid) return null;
  try { return store?.getItem(CONSENT_KEY(uid)) || null; } catch { return null; }
}

/**
 * Khách cũ đã xong intake nhưng consent_at trong DB rõ ràng là null (sau migration 0027)
 * và chưa đồng ý trên trình duyệt → hiện modal đồng ý 1 lần khi mở app.
 */
export function needsLegacyConsent({
  profile = null,
  intake = null,
  store = (typeof localStorage !== 'undefined' ? localStorage : null),
} = {}) {
  if (!profile || profile.role !== 'client') return false;
  if (!intake?.updated_at) return false;
  if (profile.consent_at || intake?.lifestyle?.consent_at) return false;
  if (getSavedConsentAt(profile.id, store)) return false;
  return profile.consent_at === null;
}

export function openLegacyConsentOverlay({ profile, onAccepted } = {}) {
  if (!profile?.id) return;
  document.getElementById('consentGateOverlay')?.remove();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const ov = document.createElement('div');
  ov.id = 'consentGateOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Đồng ý xử lý dữ liệu sức khỏe');
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row" style="gap:8px;align-items:center;margin-bottom:8px">
        <span style="color:var(--tint)">${icon('shield', 20)}</span>
        <strong style="font-size:17px">Đồng ý xử lý dữ liệu cá nhân</strong>
      </div>
      <div class="tools-sheet__body stack" style="gap:12px">
        <p class="small muted" style="margin:0">
          Để tiếp tục huấn luyện trên DINOMET theo Nghị định 13/2023/NĐ-CP, vui lòng xác nhận đồng ý cho Coach Dino sử dụng dữ liệu tập luyện và sức khỏe của bạn.
        </p>
        <div class="card stack" style="margin:0;padding:12px;gap:8px">
          <label class="row" style="gap:10px;align-items:flex-start;cursor:pointer">
            <input type="checkbox" id="legacyConsentChk" style="width:20px;height:20px;margin-top:2px;flex:none;accent-color:var(--tint)">
            <span class="small" style="line-height:1.45">${esc(CONSENT_TEXT)}. <a href="#/privacy" id="legacyConsentPolicyLink">Xem chính sách quyền riêng tư</a></span>
          </label>
        </div>
        <div id="legacyConsentErr" class="small text-alert" hidden></div>
        <button type="button" class="btn btn--primary btn--block sheet-cta" id="btnLegacyConsentOk">Đồng ý &amp; tiếp tục</button>
      </div>
    </div>`;
  document.body.appendChild(ov);

  const closeOv = () => {
    ov.remove();
    document.body.style.overflow = prevOv;
  };
  ov.querySelector('#legacyConsentPolicyLink')?.addEventListener('click', () => closeOv());
  ov.querySelector('#btnLegacyConsentOk')?.addEventListener('click', async (e) => {
    const chk = ov.querySelector('#legacyConsentChk');
    const errEl = ov.querySelector('#legacyConsentErr');
    if (!chk?.checked) {
      errEl.hidden = false;
      errEl.textContent = 'Vui lòng đánh dấu đồng ý trước khi tiếp tục.';
      return;
    }
    errEl.hidden = true;
    await busy(e.currentTarget, async () => {
      try {
        const at = await saveConsent(profile.id);
        toast('Đã lưu xác nhận đồng ý của bạn.');
        closeOv();
        onAccepted?.(at);
      } catch (err) {
        errEl.hidden = false;
        errEl.textContent = err?.message || 'Không lưu được xác nhận, thử lại nhé.';
      }
    });
  });
}

function stripImageFields(row) {
  if (!row || typeof row !== 'object') return row;
  const clone = { ...row };
  delete clone.avatar_path;
  delete clone.avatar_url;
  delete clone.sheet_photo_path;
  delete clone.photo_path;
  delete clone.storage_path;
  return clone;
}

const EXPORT_TABLES = [
  ['profiles', 'id'],
  ['health_intakes', 'client_id'],
  ['measurements', 'client_id'],
  ['inbody_scans', 'client_id'],
  ['assessments', 'client_id'],
  ['programs', 'client_id'],
  ['phases', 'client_id'],
  ['sessions', 'client_id'],
  ['session_blocks', 'client_id'],
  ['block_items', 'client_id'],
  ['set_logs', 'client_id'],
  ['session_feedback', 'client_id'],
  ['nutrition_targets', 'client_id'],
  ['meal_slots', 'client_id'],
  ['meal_options', 'client_id'],
  ['meal_checks', 'client_id'],
  ['meal_extras', 'client_id'],
  ['weekly_checkins', 'client_id'],
  ['phase_reviews', 'client_id'],
  ['messages', 'client_id'],
  ['achievements', 'client_id'],
  ['ai_settings', 'client_id'],
  ['ai_messages', 'client_id'],
  ['ai_usage', 'client_id'],
  ['ai_action_log', 'client_id'],
  ['push_prefs', 'user_id'],
  ['calendar_feeds', 'client_id'],
  ['client_exercise_prefs', 'client_id'],
  ['run_imports', 'client_id'],
];

/** Xuất toàn bộ dữ liệu của chính khách qua RLS hiện có (KHÔNG kèm ảnh). */
export async function exportClientDataJson(clientId) {
  const db = await sb();
  const tables = {};
  await Promise.all(EXPORT_TABLES.map(async ([table, col]) => {
    try {
      const { data, error } = await db.from(table).select('*').eq(col, clientId);
      if (error || !Array.isArray(data)) {
        tables[table] = [];
        return;
      }
      tables[table] = data.map(stripImageFields);
    } catch {
      tables[table] = [];
    }
  }));
  return {
    app: 'DINOMET',
    exported_at: new Date().toISOString(),
    note: 'Xuất theo quyền truy cập dữ liệu cá nhân (không bao gồm ảnh).',
    client_id: clientId,
    tables,
  };
}

export function triggerJsonDownload(payload, filename = `dinomet_data_${new Date().toISOString().slice(0, 10)}.json`) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}

/** Gửi yêu cầu xóa tài khoản tới Coach Dino qua chat + hướng dẫn xử lý tối đa 7 ngày. */
export async function sendDeleteAccountRequest(profile) {
  const db = await sb();
  const body = '[Yêu cầu xóa tài khoản] Tôi yêu cầu Coach Dino xóa toàn bộ tài khoản và dữ liệu cá nhân của tôi trên DINOMET (xử lý tối đa 7 ngày).';
  const { data, error } = await db.from('messages').insert({
    client_id: profile.id,
    context_type: 'general',
    context_id: null,
    body,
  }).select('id').single();
  if (error) throw error;
  if (data?.id) notifyEvent('client_msg', data.id).catch(() => {});
  return data;
}
