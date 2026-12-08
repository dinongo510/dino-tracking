// DINO-035 (thay thế DINO-026) — Giữ API tương thích cho khách mới & tests, chuyển sang Guided Tour từng bước
export const ONBOARD_KEY = 'dcoach_onboarded_v1';

export function shouldShowOnboarding({
  role = null,
  store = (typeof localStorage !== 'undefined' ? localStorage : null),
} = {}) {
  if (role !== 'client') return false;
  try {
    return store?.getItem(ONBOARD_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markOnboarded(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(ONBOARD_KEY, '1'); } catch { /* */ }
}

export async function showOnboarding({ force = false } = {}) {
  if (typeof document === 'undefined') return;
  if (!force) {
    try { if (localStorage.getItem(ONBOARD_KEY) === '1') return; } catch { /* */ }
  }
  await import('../../lib/tourSteps.js');
  const { startTour } = await import('../../lib/tour.js');
  return startTour('client_app_tour', { noPersist: false });
}
