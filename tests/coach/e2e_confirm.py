# DINO-051 — Hộp thoại xác nhận phía coach giờ là #confirmModal (không còn window.confirm).
# Thêm vào page bằng: pg.add_init_script(AUTO_CONFIRM_JS)  → tự bấm nút xác nhận và ghi lại tiêu đề
# vào window.__dlgLog (thay cho pg.on('dialog', accept)). Chỉ dùng ở test phía coach.
AUTO_CONFIRM_JS = r"""
(() => {
  window.__dlgLog = [];
  const tick = () => {
    const d = document.getElementById('confirmModal');
    if (!d || !d.open || d.dataset.autoSeen === '1') return;
    d.dataset.autoSeen = '1';
    window.__dlgLog.push((d.querySelector('h3')?.textContent || '') + ' | ' + (d.querySelector('p')?.textContent || ''));
    setTimeout(() => { d.querySelector('#dlgConfirm')?.click(); }, 30);
  };
  const start = () => new MutationObserver(() => {
    const d = document.getElementById('confirmModal');
    if (d && !d.open) delete d.dataset.autoSeen;
    tick();
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
})();
"""
