// DINOMET service worker — scope /coach/ (tách hẳn khỏi sw.js của app cá nhân)
// Chỉ cache vỏ app tĩnh của /coach/. KHÔNG cache request tới Supabase hay CDN dữ liệu.
const VERSION = 'dcoach-v92';
const RUNTIME_CACHES = new Set(['dcoach-media-v1', 'dcoach-music-v1', 'dcoach-ml-v1']);
const SHELL = [
  '/coach', '/coach/', '/coach/index.html', '/coach/manifest.json', '/coach/css/coach.css',
  '/coach/css/skin-pixel.css', '/coach/css/desktop.css', '/coach/css/fonts-pixel.css',
  '/coach/js/app.js', '/coach/js/config.js', '/coach/js/supabaseClient.js', '/coach/js/auth.js',
  '/coach/js/router.js', '/coach/js/ui.js', '/coach/js/lib/dinometric.js',
  '/coach/js/views/auth.js', '/coach/js/views/coach/home.js', '/coach/js/views/client/home.js',
  '/coach/js/views/coach/client.js', '/coach/js/views/client/intake.js', '/coach/js/views/client/body.js',
  '/coach/js/views/shared/body.js', '/coach/js/views/shared/photos.js', '/coach/js/lib/photoGuide.js', '/coach/js/lib/photoCamera.js', '/coach/js/lib/poseCheck.js', '/coach/js/lib/image.js', '/coach/js/lib/files.js', '/coach/js/lib/avatar.js', '/coach/js/lib/exercises.js', '/coach/js/views/coach/library.js', '/coach/js/views/shared/exercise.js', '/coach/js/lib/intake.js', '/coach/js/lib/formulas.js',
  '/coach/js/lib/plan.js', '/coach/js/lib/planStore.js', '/coach/js/lib/progMap.js', '/coach/js/views/coach/plan.js', '/coach/js/views/coach/progMapView.js', '/coach/js/views/coach/session.js', '/coach/js/views/client/plan.js', '/coach/js/views/client/adhoc.js',
  '/coach/js/lib/sessionLog.js', '/coach/js/lib/logStore.js', '/coach/js/lib/inboxModel.js', '/coach/js/views/client/log.js', '/coach/js/views/coach/review.js', '/coach/js/views/coach/alert.js', '/coach/js/views/coach/inbox.js', '/coach/js/views/shared/chat.js',
  '/coach/js/lib/nutrition.js', '/coach/js/lib/nutritionStore.js', '/coach/js/views/coach/nutrition.js', '/coach/js/views/coach/foods.js', '/coach/js/views/client/eat.js', '/coach/js/lib/theme.js',
  '/coach/js/lib/checkin.js', '/coach/js/lib/checkinStore.js', '/coach/js/views/client/checkin.js', '/coach/js/views/coach/checkin.js', '/coach/js/views/shared/phaseReport.js',
  '/coach/js/lib/charts.js', '/coach/js/lib/chartTap.js', '/coach/js/lib/bodyFigure.js', '/coach/js/lib/bodyPaths.js', '/coach/img/body/male-front.webp', '/coach/img/body/male-back.webp', '/coach/img/body/female-front.webp', '/coach/img/body/female-back.webp', '/coach/js/lib/brief.js', '/coach/js/views/coach/peek.js', '/coach/js/lib/dashboard.js', '/coach/js/lib/dashboardStore.js', '/coach/js/views/shared/dashboard.js',
  '/coach/js/lib/packages.js', '/coach/js/lib/packageStore.js', '/coach/js/lib/ptDeduct.js', '/coach/js/views/coach/packages.js',
  '/coach/js/lib/readiness.js', '/coach/js/lib/prehab.js',
  '/coach/js/lib/tools.js', '/coach/js/lib/wods.js', '/coach/js/views/shared/tools.js', '/coach/js/lib/bodymap.js',
  '/coach/js/lib/equivalents.js', '/coach/js/lib/achievements.js', '/coach/js/views/shared/achievements.js',
  '/coach/js/lib/art.js', '/coach/js/lib/sfx.js', '/coach/js/lib/intro.js', // DINO-022c
  '/coach/js/lib/haptics.js', '/coach/js/lib/wakeLock.js', '/coach/js/lib/prBite.js', '/coach/js/lib/viewSnapshot.js', '/coach/js/lib/painSafety.js', '/coach/js/lib/desktop.js', '/coach/js/lib/cmdk.js', '/coach/js/views/coach/deskHome.js', '/coach/js/views/coach/deskInbox.js', // DINO-048/049/050/051
  '/coach/js/lib/recipes.js', '/coach/js/lib/recipeStore.js', '/coach/js/views/shared/recipes.js', '/coach/js/views/shared/addFood.js', // DINO-023
  '/coach/js/lib/aiCoach.js', '/coach/js/views/client/ai.js', '/coach/js/views/shared/aiActions.js', // DINO-024 + DINO-032
  '/coach/js/lib/activeSession.js', // DINO-025a
  '/coach/js/lib/push.js', // DINO-025b
  '/coach/js/lib/progression.js', '/coach/js/lib/voice.js', '/coach/js/views/client/onboarding.js', // DINO-026
  '/coach/js/lib/muscles.js', '/coach/js/lib/weekly.js', '/coach/js/lib/rings.js', '/coach/js/lib/shareCard.js', '/coach/js/views/shared/wrapped.js', // DINO-027 + DINO-065
  '/coach/js/lib/attention.js', '/coach/js/lib/templates.js', '/coach/js/lib/summary.js', // DINO-028
  '/coach/js/views/shared/shareSheet.js', '/coach/js/lib/ics.js', '/coach/js/lib/calendarStore.js', '/coach/js/views/client/calendarSheet.js',
  '/coach/js/lib/runSyncCard.js', '/coach/js/lib/watchLink.js', '/coach/js/lib/watchGuide.js', // DINO-029 + 029b + 040
  '/coach/js/lib/exercisePrefs.js', '/coach/js/views/client/library.js', // DINO-031
  '/coach/js/lib/tour.js', '/coach/js/lib/tourSteps.js', // DINO-035
  '/coach/js/lib/privacy.js', '/coach/js/lib/installGuide.js', '/coach/js/views/shared/privacy.js', // DINO-036
  '/coach/js/lib/skin.js', '/coach/js/lib/pixelAudio.js', '/coach/js/lib/pixelArt.js', // DINO-037 + 037b
  '/coach/js/lib/backup.js', // DINO-039
  '/coach/js/lib/notifications.js', '/coach/js/lib/appUpdate.js', '/coach/js/lib/whatsNew.js', '/coach/js/views/coach/broadcast.js', // DINO-041
  '/coach/js/lib/scrollMemory.js', // DINO-043
  '/coach/js/lib/homeLayout.js', // DINO-044
  '/coach/js/lib/appBadge.js', '/coach/js/lib/timeline.js', // DINO-068
  '/coach/js/lib/postureAssess.js', '/coach/js/lib/postureStore.js', '/coach/js/views/client/assessment.js', '/coach/js/views/coach/assessment.js', // DINO-070
  '/coach/js/lib/monthlyReport.js', '/coach/js/lib/monthlyReportStore.js', '/coach/js/views/shared/monthlyReport.js', // DINO-072
  '/coach/img/logo-pixel.svg', '/coach/img/logo-pixel-512.png',
  '/coach/media/dinomet-intro-poster.jpg',
  '/coach/fonts/vt323-vietnamese.woff2', '/coach/fonts/vt323-latin-ext.woff2', '/coach/fonts/vt323-latin.woff2',
  '/coach/fonts/press-start-2p-latin.woff2', '/coach/fonts/press-start-2p-latin-ext.woff2',
  '/coach/fonts/VT323-OFL.txt', '/coach/fonts/PressStart2P-OFL.txt',
  '/coach/icons/icon-192.png', '/coach/icons/icon-512.png',
  '/coach/icons/icon-maskable-512.png', '/coach/icons/apple-touch-icon.png', '/coach/icons/favicon-32.png',
  '/coach/icons/logo-mark.png', '/coach/icons/logo-wordmark.png', '/coach/icons/logo-full.png',
  '/coach/icons/logo-mark-dark.png', '/coach/icons/logo-wordmark-dark.png', '/coach/icons/logo-full-dark.png',
  // DINO-022 Gói hình ảnh nghệ thuật (57 webp)
  '/coach/img/art/ach/buoc-chan.webp', '/coach/img/art/ach/buoi-tap.webp', '/coach/img/art/ach/chay-bo.webp',
  '/coach/img/art/ach/check-bua.webp', '/coach/img/art/ach/check-in.webp', '/coach/img/art/ach/chuoi-lua.webp',
  '/coach/img/art/ach/giam-can.webp', '/coach/img/art/ach/pr.webp', '/coach/img/art/ach/tang-co.webp',
  // DINO-034 Hình thành tựu theo cấp: đủ 48 huy hiệu (9 nhóm)
  '/coach/img/art/ach/workouts-1.webp', '/coach/img/art/ach/workouts-2.webp', '/coach/img/art/ach/workouts-3.webp',
  '/coach/img/art/ach/workouts-4.webp', '/coach/img/art/ach/workouts-5.webp', '/coach/img/art/ach/workouts-6.webp',
  '/coach/img/art/ach/meal_streak-1.webp', '/coach/img/art/ach/meal_streak-2.webp', '/coach/img/art/ach/meal_streak-3.webp',
  '/coach/img/art/ach/meal_streak-4.webp', '/coach/img/art/ach/meal_streak-5.webp', '/coach/img/art/ach/meal_streak-6.webp',
  '/coach/img/art/ach/weight_loss-1.webp', '/coach/img/art/ach/weight_loss-2.webp', '/coach/img/art/ach/weight_loss-3.webp',
  '/coach/img/art/ach/weight_loss-4.webp', '/coach/img/art/ach/weight_loss-5.webp', '/coach/img/art/ach/weight_loss-6.webp',
  '/coach/img/art/ach/muscle_gain-1.webp', '/coach/img/art/ach/muscle_gain-2.webp', '/coach/img/art/ach/muscle_gain-3.webp',
  '/coach/img/art/ach/muscle_gain-4.webp', '/coach/img/art/ach/muscle_gain-5.webp', '/coach/img/art/ach/muscle_gain-6.webp',
  '/coach/img/art/ach/prs-1.webp', '/coach/img/art/ach/prs-2.webp', '/coach/img/art/ach/prs-3.webp',
  '/coach/img/art/ach/prs-4.webp', '/coach/img/art/ach/prs-5.webp', '/coach/img/art/ach/prs-6.webp',
  '/coach/img/art/ach/running_km-1.webp', '/coach/img/art/ach/running_km-2.webp', '/coach/img/art/ach/running_km-3.webp',
  '/coach/img/art/ach/running_km-4.webp', '/coach/img/art/ach/running_km-5.webp', '/coach/img/art/ach/running_km-6.webp',
  '/coach/img/art/ach/checkin_streak-1.webp', '/coach/img/art/ach/checkin_streak-2.webp', '/coach/img/art/ach/checkin_streak-3.webp',
  '/coach/img/art/ach/checkin_streak-4.webp', '/coach/img/art/ach/checkin_streak-5.webp', '/coach/img/art/ach/checkin_streak-6.webp',
  '/coach/img/art/ach/freestyle-1.webp', '/coach/img/art/ach/freestyle-2.webp', '/coach/img/art/ach/freestyle-3.webp',
  '/coach/img/art/ach/freestyle-4.webp', '/coach/img/art/ach/freestyle-5.webp', '/coach/img/art/ach/freestyle-6.webp',
  '/coach/img/art/ach/swap_master-1.webp', '/coach/img/art/ach/swap_master-2.webp', '/coach/img/art/ach/swap_master-3.webp',
  '/coach/img/art/ach/swap_master-4.webp', '/coach/img/art/ach/swap_master-5.webp', '/coach/img/art/ach/swap_master-6.webp',
  '/coach/img/art/eq/bao-gao.webp', '/coach/img/art/eq/cau-long-bien.webp', '/coach/img/art/eq/cho-ben-thanh.webp',
  '/coach/img/art/eq/chu-s.webp', '/coach/img/art/eq/con-trau.webp', '/coach/img/art/eq/hai-dang-vung-tau.webp',
  '/coach/img/art/eq/ho-tay.webp', '/coach/img/art/eq/huy-chuong.webp', '/coach/img/art/eq/xe-ba-gac.webp',
  '/coach/img/art/eq/xe-ban-tai.webp', '/coach/img/art/eq/xe-buyt.webp', '/coach/img/art/eq/xe-may.webp',
  '/coach/img/art/food/banhmi.webp', '/coach/img/art/food/bo.webp', '/coach/img/art/food/ca-haisan.webp',
  '/coach/img/art/food/chay.webp', '/coach/img/art/food/com.webp', '/coach/img/art/food/ga.webp',
  '/coach/img/art/food/heo.webp', '/coach/img/art/food/mi-bun-pho.webp', '/coach/img/art/food/nui.webp',
  '/coach/img/art/food/salad.webp', '/coach/img/art/food/sinh-to.webp', '/coach/img/art/food/trung.webp',
  '/coach/img/art/state/ai-coach.webp', '/coach/img/art/state/chao-mung.webp', '/coach/img/art/state/chua-co-lich.webp',
  '/coach/img/art/state/chua-co-tin-nhan.webp', '/coach/img/art/state/mat-mang.webp', '/coach/img/art/state/ngay-nghi.webp',
  '/coach/img/art/tier/1-ca-phe.webp', '/coach/img/art/tier/2-banh-mi.webp', '/coach/img/art/tier/3-xe-may.webp',
  '/coach/img/art/tier/4-den-long.webp', '/coach/img/art/tier/5-fansipan.webp', '/coach/img/art/tier/6-trong-dong.webp',
  '/coach/img/art/tool/dinh-duong.webp', '/coach/img/art/tool/khoi-dong.webp', '/coach/img/art/tool/pace.webp',
  '/coach/img/art/tool/tim-mach.webp', '/coach/img/art/tool/tinh-ta.webp', '/coach/img/art/tool/wod-ngau-nhien.webp',
  '/coach/img/art/type/chay-bo.webp', '/coach/img/art/type/khoa-goi.webp', '/coach/img/art/type/phuc-hoi.webp',
  '/coach/img/art/type/suc-manh.webp', '/coach/img/art/type/tap-bu.webp', '/coach/img/art/type/wod.webp',
  // DINO-037 Hình thành tựu pixel (48 hình 8-bit)
  '/coach/img/ach/pixel/workouts-1.webp', '/coach/img/ach/pixel/workouts-2.webp', '/coach/img/ach/pixel/workouts-3.webp',
  '/coach/img/ach/pixel/workouts-4.webp', '/coach/img/ach/pixel/workouts-5.webp', '/coach/img/ach/pixel/workouts-6.webp',
  '/coach/img/ach/pixel/meal_streak-1.webp', '/coach/img/ach/pixel/meal_streak-2.webp', '/coach/img/ach/pixel/meal_streak-3.webp',
  '/coach/img/ach/pixel/meal_streak-4.webp', '/coach/img/ach/pixel/meal_streak-5.webp', '/coach/img/ach/pixel/meal_streak-6.webp',
  '/coach/img/ach/pixel/weight_loss-1.webp', '/coach/img/ach/pixel/weight_loss-2.webp', '/coach/img/ach/pixel/weight_loss-3.webp',
  '/coach/img/ach/pixel/weight_loss-4.webp', '/coach/img/ach/pixel/weight_loss-5.webp', '/coach/img/ach/pixel/weight_loss-6.webp',
  '/coach/img/ach/pixel/muscle_gain-1.webp', '/coach/img/ach/pixel/muscle_gain-2.webp', '/coach/img/ach/pixel/muscle_gain-3.webp',
  '/coach/img/ach/pixel/muscle_gain-4.webp', '/coach/img/ach/pixel/muscle_gain-5.webp', '/coach/img/ach/pixel/muscle_gain-6.webp',
  '/coach/img/ach/pixel/prs-1.webp', '/coach/img/ach/pixel/prs-2.webp', '/coach/img/ach/pixel/prs-3.webp',
  '/coach/img/ach/pixel/prs-4.webp', '/coach/img/ach/pixel/prs-5.webp', '/coach/img/ach/pixel/prs-6.webp',
  '/coach/img/ach/pixel/running_km-1.webp', '/coach/img/ach/pixel/running_km-2.webp', '/coach/img/ach/pixel/running_km-3.webp',
  '/coach/img/ach/pixel/running_km-4.webp', '/coach/img/ach/pixel/running_km-5.webp', '/coach/img/ach/pixel/running_km-6.webp',
  '/coach/img/ach/pixel/checkin_streak-1.webp', '/coach/img/ach/pixel/checkin_streak-2.webp', '/coach/img/ach/pixel/checkin_streak-3.webp',
  '/coach/img/ach/pixel/checkin_streak-4.webp', '/coach/img/ach/pixel/checkin_streak-5.webp', '/coach/img/ach/pixel/checkin_streak-6.webp',
  '/coach/img/ach/pixel/freestyle-1.webp', '/coach/img/ach/pixel/freestyle-2.webp', '/coach/img/ach/pixel/freestyle-3.webp',
  '/coach/img/ach/pixel/freestyle-4.webp', '/coach/img/ach/pixel/freestyle-5.webp', '/coach/img/ach/pixel/freestyle-6.webp',
  '/coach/img/ach/pixel/swap_master-1.webp', '/coach/img/ach/pixel/swap_master-2.webp', '/coach/img/ach/pixel/swap_master-3.webp',
  '/coach/img/ach/pixel/swap_master-4.webp', '/coach/img/ach/pixel/swap_master-5.webp', '/coach/img/ach/pixel/swap_master-6.webp',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION).then(async (cache) => {
      await Promise.allSettled(
        SHELL.map((u) => cache.add(u).catch((err) => console.warn('[sw] shell skip:', u, err))),
      );
    }).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && !RUNTIME_CACHES.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.pathname.includes('/functions/')) return; // KHÔNG cache request tới Edge Functions
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/coach')) return;
  // DINO-062: trang tự cứu hộ luôn đi thẳng mạng, không cache
  if (url.pathname === '/coach/reset.html') return;
  // DINO-067: MediaPipe WASM & model KHÔNG đưa vào SHELL — cache runtime riêng dcoach-ml-v1
  if (url.pathname.startsWith('/coach/vendor/mediapipe/')) {
    e.respondWith(
      caches.open('dcoach-ml-v1').then((cache) => cache.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
        if (res.ok && res.status === 200) cache.put(e.request, res.clone());
        return res;
      })))
    );
    return;
  }
  // DINO-047: /coach/media/ cache-first runtime vào dcoach-media-v1 (không xóa khi đổi SW); Range đi thẳng network cho Safari/iOS.
  if (url.pathname.startsWith('/coach/media/')) {
    if (e.request.headers.has('range')) return;
    e.respondWith(
      caches.open('dcoach-media-v1').then((cache) =>
        cache.match(e.request).then((hit) => hit || caches.open(VERSION).then((sc) => sc.match(e.request)).then((shellHit) => shellHit || fetch(e.request).then((res) => {
          if (res.ok && res.status === 200) cache.put(e.request, res.clone());
          return res;
        })))
      )
    );
    return;
  }
  // DINO-022c / DINO-030b: nhạc KHÔNG precache trong SHELL; Safari cần Range request (pass-through), non-Range runtime cache vào dcoach-music-v1.
  if (url.pathname.startsWith('/coach/sfx/music/')) {
    if (e.request.headers.has('range')) return;
    e.respondWith(
      caches.open('dcoach-music-v1').then((cache) => cache.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
        if (res.ok && res.status === 200) cache.put(e.request, res.clone());
        return res;
      })))
    );
    return;
  }
  if (url.pathname.startsWith('/coach/sfx/')) return;
  // DINO-041: version.json luôn tải mạng (no-store); changelog.json ưu tiên mạng trước
  if (url.pathname === '/coach/version.json') {
    e.respondWith(fetch(new Request(e.request, { cache: 'no-store' })));
    return;
  }
  if (url.pathname === '/coach/changelog.json') {
    e.respondWith(
      fetch(new Request(e.request, { cache: 'no-store' }))
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
          return res;
        })
        .catch(() => caches.open(VERSION).then((c) => c.match(e.request)))
    );
    return;
  }
  // Network-first cho HTML (luôn lấy bản mới khi có mạng), cache-first chỉ tìm trong VERSION cho tài nguyên tĩnh
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).catch(() => caches.open(VERSION).then((c) => c.match('/coach').then((r) => r || c.match('/coach/index.html'))))
    );
    return;
  }
  e.respondWith(
    caches.open(VERSION).then((cache) =>
      cache.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
        if (res.ok) { const copy = res.clone(); cache.put(e.request, copy); }
        return res;
      }))
    )
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (e.data && e.data.type === 'GET_VERSION') {
    const msg = { type: 'SW_VERSION', version: VERSION };
    if (e.ports && e.ports[0]) e.ports[0].postMessage(msg);
    else if (e.source && typeof e.source.postMessage === 'function') e.source.postMessage(msg);
  }
});

// ---------- DINO-025b + DINO-069: Web Push & App Badge khi app đóng ----------
function applySwAppBadge(payload) {
  try {
    const reg = self.registration;
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const setFn = (reg && typeof reg.setAppBadge === 'function')
      ? (n) => reg.setAppBadge(n)
      : (nav && typeof nav.setAppBadge === 'function' ? (n) => nav.setAppBadge(n) : null);
    const clrFn = (reg && typeof reg.clearAppBadge === 'function')
      ? () => reg.clearAppBadge()
      : (nav && typeof nav.clearAppBadge === 'function' ? () => nav.clearAppBadge() : null);

    if (typeof payload?.badge === 'number' && Number.isFinite(payload.badge)) {
      const n = Math.max(0, Math.floor(payload.badge));
      if (n > 0 && setFn) return Promise.resolve(setFn(n)).catch(() => {});
      if (n === 0 && clrFn) return Promise.resolve(clrFn()).catch(() => {});
      if (n === 0 && setFn) return Promise.resolve(setFn(0)).catch(() => {});
      return Promise.resolve();
    }
    const delta = payload?.badge_delta ?? payload?.badgeDelta;
    if (typeof delta === 'number' && Number.isFinite(delta) && delta > 0 && setFn) {
      return Promise.resolve(setFn(Math.max(1, Math.floor(delta)))).catch(() => {});
    }
  } catch { /* bỏ qua trên trình duyệt không hỗ trợ Badging API */ }
  return Promise.resolve();
}

self.addEventListener('push', (e) => {
  let payload = {};
  try { payload = e.data ? e.data.json() : {}; } catch {
    try { payload = { body: e.data ? e.data.text() : '' }; } catch { payload = {}; }
  }
  const title = String(payload.title || 'DINOMET');
  const options = {
    body: String(payload.body || ''),
    icon: '/coach/icons/icon-192.png',
    badge: '/coach/icons/logo-mark.png',
    tag: String(payload.tag || 'dinomet'),
    data: {
      url: String(payload.url || '/coach/#/client'),
      kind: payload.kind ? String(payload.kind) : null,
      refId: payload.refId ? String(payload.refId) : null,
    },
  };
  e.waitUntil(
    applySwAppBadge(payload).then(() => self.registration.showNotification(title, options)),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const targetUrl = String(data.url || '/coach/#/client');
  const notifKind = data.kind ? String(data.kind) : null;
  const notifRefId = data.refId ? String(data.refId) : null;
  let fullTarget = new URL(targetUrl, self.location.origin).href;
  const hashIdx = targetUrl.indexOf('#');
  const targetHash = hashIdx >= 0 ? targetUrl.slice(hashIdx) : '';
  if (notifKind) {
    const u = new URL(fullTarget);
    u.searchParams.set('notif_kind', notifKind);
    if (notifRefId) u.searchParams.set('notif_ref', notifRefId);
    fullTarget = u.href;
  }

  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      for (const c of list) {
        if (c.url && c.url.includes('/coach')) {
          if (typeof c.focus === 'function') await c.focus();
          if (targetHash && typeof c.postMessage === 'function') {
            c.postMessage({ type: 'PUSH_NAVIGATE', url: targetUrl, hash: targetHash, kind: notifKind, refId: notifRefId, refreshBadge: true });
          } else if (typeof c.navigate === 'function') {
            await c.navigate(fullTarget);
          }
          return;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(fullTarget);
    })
  );
});
