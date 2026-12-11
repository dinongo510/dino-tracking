// DINO Tracking (app cá nhân cũ) đã gỡ bỏ — DINOMET nằm ở /coach/.
// Service worker này tự huỷ: xoá cache cũ, gỡ đăng ký, đưa các tab đang mở về /coach/.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith('dcoach-')).map((k) => caches.delete(k)));
    await self.registration.unregister();
    const tabs = await self.clients.matchAll({ type: 'window' });
    tabs.forEach((c) => { if (!new URL(c.url).pathname.startsWith('/coach')) c.navigate('/coach/'); });
  })());
});
