// DINO-041 — Bảng "Có gì mới" sau mỗi lần cập nhật & lịch sử phiên bản
import { esc, icon } from '../ui.js';
import { RUNNING_VERSION, normalizeVersionTag } from './appUpdate.js';

export const SEEN_VERSION_KEY = 'dcoach_seen_version';
export const CHANGELOG_URL = '/coach/changelog.json';

const PRIOR_USAGE_KEYS = [
  'dcoach_onboarded_v1',
  'dcoach_install_guide_seen',
  'dcoach_hue',
  'dcoach_skin',
  'dcoach_sound',
  'dcoach_theme_mode',
  'dcoach_last_backup_at',
];

let autoPromptScheduled = false;

// -------------------- Pure helpers (Node-testable) --------------------

export function selectChangelogForAudience(entries = [], role = 'client', targetVersion = null) {
  const normRole = role === 'coach' ? 'coach' : 'client';
  const normTarget = targetVersion ? normalizeVersionTag(targetVersion) : null;
  const matchAud = (aud) => {
    const a = aud || 'all';
    return a === 'all' || a === normRole;
  };
  const out = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || typeof entry !== 'object') continue;
    const entryAud = entry.audience || 'all';
    if (!matchAud(entryAud)) continue;
    if (normTarget && normalizeVersionTag(entry.version) !== normTarget) continue;
    const items = (Array.isArray(entry.items) ? entry.items : []).filter((it) => it && matchAud(it.audience || entryAud));
    if (!items.length) continue;
    out.push({ ...entry, items });
  }
  return out;
}

export function hasPriorAppUsage(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  if (!store) return false;
  try {
    for (const k of PRIOR_USAGE_KEYS) {
      if (store.getItem(k) != null) return true;
    }
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && (k.startsWith('dcoach_tour_done_') || k.startsWith('dcoach_consent_at_'))) {
        return true;
      }
    }
  } catch { /* */ }
  return false;
}

export function resolveWhatsNewDecision({
  currentVersion = RUNNING_VERSION,
  seenVersion = null,
  hasPriorUsage = false,
} = {}) {
  const cur = normalizeVersionTag(currentVersion);
  const seen = normalizeVersionTag(seenVersion);
  if (!cur) return { show: false, recordVersion: null };
  if (seen && seen === cur) return { show: false, recordVersion: null };
  if (!seen) {
    if (hasPriorUsage) return { show: true, recordVersion: null };
    return { show: false, recordVersion: cur };
  }
  return { show: true, recordVersion: null };
}

export function markVersionSeen(
  version = RUNNING_VERSION,
  store = (typeof localStorage !== 'undefined' ? localStorage : null),
) {
  const cur = normalizeVersionTag(version);
  if (!cur || !store) return;
  try { store.setItem(SEEN_VERSION_KEY, cur); } catch { /* */ }
}

// -------------------- Fetch & UI --------------------

export async function loadChangelog({ fetchFn = (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null) } = {}) {
  if (!fetchFn) return [];
  try {
    const res = await fetchFn(CHANGELOG_URL, { cache: 'no-store' });
    if (!res?.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function openWhatsNewSheet({
  role = 'client',
  version = RUNNING_VERSION,
  showHistory = false,
  markSeen = false,
  store = (typeof localStorage !== 'undefined' ? localStorage : null),
} = {}) {
  if (typeof document === 'undefined') return;
  document.getElementById('whatsNewOverlay')?.remove();

  const entriesAll = await loadChangelog();
  const entries = showHistory
    ? selectChangelogForAudience(entriesAll, role, null)
    : selectChangelogForAudience(entriesAll, role, version);
  const list = showHistory
    ? (entries.length ? entries : selectChangelogForAudience(entriesAll, role, null).slice(0, 1))
    : entries;
  if (!list.length) {
    if (markSeen) markVersionSeen(version, store);
    return;
  }

  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  const curVer = normalizeVersionTag(version) || RUNNING_VERSION;
  const heading = showHistory ? 'Có gì mới' : `Có gì mới ở bản ${curVer}`;

  const ov = document.createElement('div');
  ov.id = 'whatsNewOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', heading);
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px;gap:8px">
        <span class="row" style="gap:8px;align-items:center">
          <span style="color:var(--tint)">${icon('star', 18)}</span>
          <strong style="font-size:16px">${esc(heading)}</strong>
        </span>
        <button type="button" class="btn btn--ghost small" id="btnWhatsNewClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" style="gap:12px">
        ${list.map((rel, idx) => `
          <div class="card${idx === 0 ? ' card--hi' : ''} stack" style="margin:0;gap:10px">
            <div class="row row--between" style="gap:8px">
              <strong>${esc(rel.title || `Bản ${rel.version || ''}`)}</strong>
              <span class="badge${idx === 0 ? ' badge--ok' : ''}">${esc(rel.version || '')}</span>
            </div>
            <ul class="whatsnew-list">
              ${(rel.items || []).map((it) => `
                <li class="whatsnew-item">
                  <span class="whatsnew-item__ico">${icon(it.icon || 'check', 16)}</span>
                  <span class="whatsnew-item__txt">${esc(it.text || '')}</span>
                </li>
              `).join('')}
            </ul>
          </div>
        `).join('')}
        <button type="button" class="btn btn--primary btn--block sheet-cta" id="btnWhatsNewDone">Đã hiểu</button>
      </div>
    </div>`;

  document.body.appendChild(ov);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOv;
    ov.remove();
    if (markSeen) markVersionSeen(curVer, store);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('#btnWhatsNewClose').onclick = close;
  ov.querySelector('#btnWhatsNewDone').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };
}

function isHomeRouteForWhatsNew() {
  if (typeof location === 'undefined') return false;
  const path = (location.hash || '#/').replace(/^#/, '').split('?')[0];
  return path === '/client' || path === '/coach';
}

function isUiBlockedForWhatsNew() {
  if (typeof document === 'undefined') return true;
  if (!isHomeRouteForWhatsNew()) return true;
  return Boolean(document.querySelector(
    '#introSplash, #tourOverlay, #onboardingOverlay, #installGuideOverlay, #wrappedOverlay, #consentGateOverlay, .tools-overlay, dialog[open]',
  ));
}

export async function maybeAutoShowWhatsNew({
  profile,
  currentVersion = RUNNING_VERSION,
  store = (typeof localStorage !== 'undefined' ? localStorage : null),
} = {}) {
  if (!profile?.id || typeof document === 'undefined') return false;
  if (!isHomeRouteForWhatsNew()) return false;
  const cur = normalizeVersionTag(currentVersion);
  let seen = null;
  try { seen = store?.getItem(SEEN_VERSION_KEY) || null; } catch { seen = null; }

  const decision = resolveWhatsNewDecision({
    currentVersion: cur,
    seenVersion: seen,
    hasPriorUsage: hasPriorAppUsage(store),
  });

  if (decision.recordVersion) {
    markVersionSeen(decision.recordVersion, store);
    return false;
  }
  if (!decision.show || autoPromptScheduled) return false;
  autoPromptScheduled = true;

  const tryOpen = async (triesLeft = 18) => {
    if (!isHomeRouteForWhatsNew()) {
      autoPromptScheduled = false;
      return;
    }
    if (isUiBlockedForWhatsNew()) {
      if (triesLeft > 0) setTimeout(() => tryOpen(triesLeft - 1), 800);
      else autoPromptScheduled = false;
      return;
    }
    try {
      const { isTourActive } = await import('./tour.js');
      if (isTourActive()) {
        if (triesLeft > 0) setTimeout(() => tryOpen(triesLeft - 1), 800);
        else autoPromptScheduled = false;
        return;
      }
    } catch { /* */ }
    autoPromptScheduled = false;
    await openWhatsNewSheet({
      role: profile.role === 'coach' ? 'coach' : 'client',
      version: cur,
      showHistory: false,
      markSeen: true,
      store,
    });
  };

  setTimeout(() => tryOpen(18), 550);
  return true;
}
