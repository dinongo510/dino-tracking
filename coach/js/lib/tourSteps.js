// DINO-035 fix — 14 bộ tour kiểu cụm điểm đánh số (giữ đủ tính năng, gọn bước)
import { registerTours } from './tour.js';

async function resolveClientSessionRoute() {
  if ((location.hash || '').startsWith('#/client/session/')) return null;
  try {
    const [{ getProfile }, { sb }, { todayISO, addDays, mondayOf, pickNext }, { publishedSessions, loadAdhocSessions }] = await Promise.all([
      import('../auth.js'),
      import('../supabaseClient.js'),
      import('./plan.js'),
      import('./planStore.js'),
    ]);
    const profile = await getProfile();
    if (!profile?.id) return null;
    const today = todayISO();
    const [sessions, adhoc, db] = await Promise.all([
      publishedSessions(profile.id, addDays(mondayOf(today), -7), addDays(today, 21)).catch(() => []),
      loadAdhocSessions(profile.id, today, today).catch(() => []),
      sb(),
    ]);
    const allIds = [...sessions, ...adhoc].map((s) => s.id);
    let doneSet = new Set();
    if (allIds.length) {
      const { data: fbs } = await db.from('session_feedback').select('session_id, completed').in('session_id', allIds);
      doneSet = new Set((fbs || []).filter((f) => f.completed).map((f) => f.session_id));
    }
    const nx = pickNext(sessions, doneSet, today);
    const pick = nx?.main || adhoc[0] || sessions[0] || null;
    if (pick?.id) return `#/client/session/${pick.id}`;
  } catch { /* */ }
  return null;
}

async function resolveFirstCoachClientHash(tab = 'overview') {
  const m = String(location.hash || '').match(/^#\/coach\/client\/([^/?]+)/);
  if (m) {
    const id = m[1];
    if (tab && !String(location.hash).includes(`tab=${tab}`)) return `#/coach/client/${id}?tab=${tab}`;
    return null;
  }
  try {
    const [{ getProfile }, { sb }] = await Promise.all([import('../auth.js'), import('../supabaseClient.js')]);
    const profile = await getProfile();
    if (!profile?.id) return null;
    const db = await sb();
    const { data } = await db
      .from('profiles')
      .select('id')
      .eq('role', 'client')
      .eq('coach_id', profile.id)
      .order('status')
      .limit(1);
    const cid = data?.[0]?.id;
    if (cid) return `#/coach/client/${cid}?tab=${tab}`;
  } catch { /* */ }
  return null;
}

function waitUi(ms = 120) {
  return new Promise((r) => setTimeout(r, ms));
}

async function ensureClientSessionLoaded() {
  const route = await resolveClientSessionRoute();
  const dest = route || ((location.hash || '').startsWith('#/client/plan') ? null : '#/client/plan');
  if (dest && location.hash !== dest) {
    await new Promise((resolve) => {
      const done = () => { window.removeEventListener('dino:route-done', done); setTimeout(resolve, 60); };
      window.addEventListener('dino:route-done', done, { once: true });
      setTimeout(done, 1800);
      location.hash = dest;
    });
  }
}

async function ensureCoachClientTab(tab) {
  const targetHash = await resolveFirstCoachClientHash(tab);
  if (targetHash && !location.hash.startsWith(targetHash.split('?')[0])) {
    await new Promise((resolve) => {
      const done = () => { window.removeEventListener('dino:route-done', done); setTimeout(resolve, 60); };
      window.addEventListener('dino:route-done', done, { once: true });
      setTimeout(done, 1800);
      location.hash = targetHash;
    });
  }
  const btn = document.querySelector(`[data-client-tab="${tab}"]`);
  if (btn && !btn.classList.contains('active')) {
    btn.click();
    await waitUi(160);
  }
}

async function openAccountSheetForTour() {
  const dlg = document.getElementById('accountSheet');
  if (!dlg?.open) {
    document.querySelector('[data-tour="topbar-avatar"]')?.click();
    await waitUi(160);
  }
  // Chuyển dialog từ top-layer (.showModal) sang non-modal (.show) khi chạy tour
  // để #tourOverlay & #tourCard luôn nằm trên và bấm Tiếp được trên mọi trình duyệt.
  if (dlg?.open && dlg.matches?.(':modal')) {
    try {
      dlg.close();
      dlg.show();
    } catch { /* */ }
  }
  return () => {
    const d = document.getElementById('accountSheet');
    if (d && d.open) {
      try { d.close(); } catch { /* */ }
    }
  };
}

function closeShareIfOpen() {
  document.getElementById('sharePreviewOverlay')?.remove();
  document.body.style.overflow = '';
}

async function openShareForTour() {
  if (document.getElementById('sharePreviewOverlay')) return null;
  try {
    const [
      { getProfile },
      { loadExercises },
      { loadWeeklyBundle },
      { targetWrappedWeek, computeWeeklySummary },
      { openShareSheet },
    ] = await Promise.all([
      import('../auth.js'),
      import('./exercises.js'),
      import('./dashboardStore.js'),
      import('./weekly.js'),
      import('../views/shared/shareSheet.js'),
    ]);
    const profile = await getProfile();
    if (!profile?.id) return null;
    const now = new Date();
    const [bundle, exList] = await Promise.all([loadWeeklyBundle(profile.id), loadExercises()]);
    const sum = computeWeeklySummary({
      weekStart: targetWrappedWeek(now),
      ...bundle,
      exById: new Map(exList.map((e) => [e.id, e])),
    });
    if (sum?.hasActivity) {
      await openShareSheet({ summary: sum, fullName: profile.full_name || '' });
      await waitUi(120);
    }
  } catch { /* */ }
  return null;
}

// ==================== B. BỘ TOUR KHÁCH HÀNG (11 MỤC) ====================

export const CLIENT_TOURS = [
  {
    id: 'client_app_tour',
    role: 'client',
    icon: 'home',
    title: 'Làm quen toàn bộ app',
    shortTitle: 'Tổng quan app',
    duration: '1 phút',
    subtitle: 'Trang chủ & 4 tab',
    steps: [
      {
        id: 'app-welcome',
        route: '#/client',
        title: 'Chào mừng đến DINOMET',
        text: 'App giúp bạn ghi buổi tập, ăn uống và tiến độ cùng Coach\u00A0Dino. Bấm Tiếp để đi nhanh một vòng toàn\u00A0app.',
      },
      {
        id: 'home-top',
        route: '#/client',
        title: 'Trang chủ: hôm nay của bạn',
        points: [
          { target: '[data-tour="home-wrapped"]', label: 'Wrapped tổng kết tuần', text: 'Cuối tuần mở story xem số buổi, tạ và km.', optional: true },
          { target: '[data-tour="home-session"]', emptyTarget: '[data-tour="home-session-empty"]', label: 'Buổi tập hôm nay', text: 'Bấm Bắt đầu tập để mở phiếu tập chi tiết.', emptyText: 'Khi Coach giao lịch, buổi tập hôm nay sẽ hiện ở đây. Bấm Bắt đầu tập để mở phiếu tập.' },
          { target: '[data-tour="home-kpis"]', label: 'Chỉ số 7 ngày', text: 'Theo dõi tỷ lệ tập, ăn và cân trung bình tuần.', emptyText: 'Chỉ số 7 ngày sẽ tự cập nhật khi bạn bắt đầu tập, chấm bữa và cân.' },
          { target: '[data-tour="home-eat"]', emptyTarget: '[data-tour="home-eat-empty"]', label: 'Tiến độ ăn hôm nay', text: 'Chạm thẻ để kiểm tra số bữa đã chấm.', emptyText: 'Chưa có bữa ăn — khi Coach giao thực đơn, mục tiêu và số bữa hôm nay sẽ hiện ở đây.', optional: true },
        ],
      },
      {
        id: 'home-bottom',
        route: '#/client',
        title: 'Tương tác và tập thêm',
        points: [
          { target: '[data-tour="home-checkin"]', label: 'Check-in cuối tuần', text: 'Gửi nhanh cân, giấc ngủ, stress để Coach chỉnh lịch.', optional: true },
          { target: '[data-tour="home-coach-msg"]', label: 'Tin nhắn từ Coach', text: 'Đọc và trả lời tin nhắn mới ngay trong buổi.', optional: true },
          { target: '[data-tour="home-ai"]', emptyTarget: '[data-tour="home-ai-empty"]', label: 'Trợ lý AI Coach', text: 'Hỏi đáp về bài tập, món ăn từ dữ liệu thật.', emptyText: 'Coach sẽ mở trợ lý AI cho bạn sau khi giao giáo án đầu tiên.', optional: true },
          { target: '[data-tour="home-fab"]', label: 'Buổi tập ngoài lịch', text: 'Tự tạo buổi tập thêm hoặc WOD chỉ một chạm.' },
        ],
      },
      {
        id: 'main-tabs',
        route: '#/client',
        title: '4 tab điều hướng bên dưới',
        points: [
          { target: '[data-tour="tab-plan"]', label: 'Tab Lịch tập', text: 'Xem giai đoạn tập, lịch từng tuần và xuất lịch.' },
          { target: '[data-tour="tab-eat"]', label: 'Tab Ăn uống', text: 'Chấm phương án bữa và xem 350+ công thức.' },
          { target: '[data-tour="tab-body"]', label: 'Tab Tiến độ', text: 'Ghi cân nặng, số đo, xem 1RM và huy hiệu.' },
          { target: '[data-tour="tab-profile"]', label: 'Tab Hồ sơ', text: 'Đổi giao diện, mở công cụ và xem lại hướng dẫn.' },
        ],
      },
      {
        id: 'profile-replay',
        route: '#/client/profile',
        target: '[data-tour="profile-help"]',
        title: 'Xem lại hướng dẫn mọi lúc',
        text: 'Vào Hồ sơ chọn Hướng dẫn sử dụng để mở lại bất kỳ chủ đề nào bạn cần.',
      },
    ],
  },
  {
    id: 'client_session',
    role: 'client',
    icon: 'dumbbell',
    title: 'Trong buổi tập',
    shortTitle: 'Trong buổi tập',
    duration: '1 phút',
    subtitle: 'Ghi hiệp, tạ, đồng hồ',
    steps: [
      {
        id: 'ses-start',
        before: ensureClientSessionLoaded,
        title: 'Bắt đầu buổi tập',
        points: [
          { target: '[data-tour="log-readiness"]', label: 'Sẵn sàng đầu buổi', text: 'Chấm 4 câu để nhận gợi ý tạ và khởi động.', optional: true },
          { target: '[data-tour="log-hint"]', emptyTarget: '[data-tour="plan-sessions-empty"]', label: 'Số mục tiêu điền sẵn', text: 'Chỉ sửa số khi bạn tập khác mục tiêu đề ra.', emptyText: 'Khi Coach giao buổi tập đầu tiên, bạn mở buổi ở đây để xem số mục tiêu điền sẵn.' },
        ],
      },
      {
        id: 'ses-logging',
        title: 'Ghi hiệp, tạ và RPE',
        points: [
          { target: '[data-tour="log-set-done"]', label: 'Chạm ô xong hiệp', text: 'Chạm nút hoàn thành hoặc vuốt phải để lưu.', optional: true },
          { target: '[data-tour="log-kg-step"]', label: 'Nút tăng giảm kg', text: 'Chạm dấu trừ cộng để chỉnh đúng bước tạ.', optional: true },
          { target: '[data-tour="log-copy-prev"]', label: 'Chép từ hiệp trước', text: 'Điền nhanh y hệt mức tạ và rep hiệp trên.', optional: true },
          { target: '[data-tour="log-set-rpe"]', label: 'Chọn RPE mỗi hiệp', text: 'Đánh giá độ nặng 6–10 để tính tăng tải.', optional: true },
        ],
      },
      {
        id: 'ses-smart',
        title: 'Đổi bài, clip và gợi ý',
        points: [
          { target: '[data-tour="log-ex-info"]', label: 'Xem kỹ thuật và clip', text: 'Chạm tên bài mở hướng dẫn, cơ và clip riêng.', optional: true },
          { target: '[data-tour="log-swap"]', label: 'Đổi bài khi kẹt máy', text: 'Chọn bài thay thế; nếu đau sẽ báo cho Coach.', optional: true },
          { target: '[data-tour="log-prog"]', label: 'Gợi ý tăng tạ mới', text: 'Chạm chip đề xuất để áp mức tăng tuần này.', optional: true },
        ],
      },
      {
        id: 'ses-timers',
        title: 'Đồng hồ nghỉ và công cụ',
        points: [
          { target: '[data-tour="log-tools-btn"]', label: 'Công cụ trong buổi', text: 'Tính bánh tạ, 1RM, pace ngay không cần thoát.', optional: true },
          { target: '[data-tour="log-fs-timer"]', label: 'Đồng hồ toàn màn Circuit', text: 'Chạy đếm ngược lớn kèm nhạc nền và giọng đọc.', optional: true },
          { target: '[data-tour="log-back-plan"]', label: 'Nghỉ và mini-bar', text: 'Xong hiệp tự đếm nghỉ; thoát tab vẫn giữ buổi.', optional: true },
        ],
      },
      {
        id: 'ses-finish',
        title: 'Hoàn thành và ăn mừng',
        points: [
          { target: '[data-tour="log-finish-form"]', label: 'RPE và vùng đau', text: 'Ghi độ nặng cả buổi, vị trí đau nếu có.', optional: true },
          { target: '[data-tour="log-finish-btn"]', label: 'Hoàn thành buổi tập', text: 'Mở màn ăn mừng quy đổi tấn, km kèm âm thanh.', optional: true },
          { target: '[data-tour="log-share-btn"]', label: 'Chia sẻ thẻ thành tích', text: 'Lưu ảnh hoặc dán Sticker buổi tập lên Story.', optional: true },
        ],
      },
    ],
  },
  {
    id: 'client_plan',
    role: 'client',
    icon: 'plan',
    title: 'Lịch tập & Kế hoạch',
    shortTitle: 'Lịch tập',
    duration: '30 giây',
    subtitle: 'Tuần tập, .ics, WOD',
    steps: [
      {
        id: 'plan-overview',
        route: '#/client/plan',
        title: 'Xem giáo án theo tuần',
        points: [
          { target: '[data-tour="plan-phase"]', label: 'Giai đoạn và báo cáo', text: 'Theo dõi giai đoạn và mở Báo cáo tổng kết cuối kỳ.', optional: true },
          { target: '[data-tour="plan-week-nav"]', label: 'Đổi tuần trước sau', text: 'Chuyển nhanh để xem lại hoặc xem trước lịch tập.', optional: true },
          { target: '[data-tour="plan-sessions"]', emptyTarget: '[data-tour="plan-sessions-empty"]', label: 'Danh sách buổi tập', text: 'Chạm vào buổi bất kỳ để bắt đầu tập ngay.', emptyText: 'Coach đang soạn giáo án cho bạn — khi được phát hành, lịch tập sẽ hiện ở đây.' },
        ],
      },
      {
        id: 'plan-actions',
        route: '#/client/plan',
        title: 'Buổi tự do và lịch máy',
        points: [
          { target: '[data-tour="plan-adhoc-btn"]', label: 'Tạo buổi tự do', text: 'Chọn Circuit, AMRAP, EMOM hoặc báo coach thêm bài.' },
          { target: '[data-tour="plan-calendar-btn"]', label: 'Xuất lịch điện thoại', text: 'Đồng bộ giờ tập vào Apple hoặc Google Calendar.' },
        ],
      },
    ],
  },
  {
    id: 'client_eat',
    role: 'client',
    icon: 'eat',
    title: 'Ăn uống & Macro',
    shortTitle: 'Ăn uống',
    duration: '40 giây',
    subtitle: 'Chấm bữa & công thức',
    steps: [
      {
        id: 'eat-macros',
        route: '#/client/eat',
        title: 'Mục tiêu và macro ngày',
        points: [
          { target: '[data-tour="eat-date-nav"]', label: 'Xem lại ngày trước', text: 'Bấm Hôm trước để kiểm tra hoặc chấm bù bữa.', optional: true },
          { target: '[data-tour="eat-targets"]', emptyTarget: '[data-tour="eat-empty"]', label: 'Mục tiêu calo và macro', text: 'Xem mức Calo, Đạm, Tinh bột, Béo được duyệt.', emptyText: 'Chưa có bữa ăn — Coach sẽ giao thực đơn và mục tiêu calo tại đây.' },
          { target: '[data-tour="eat-bars"]', label: 'Macro đã ăn trong ngày', text: 'Thanh tiến độ báo rõ lượng Calo và Đạm còn thiếu.', optional: true },
        ],
      },
      {
        id: 'eat-actions',
        route: '#/client/eat',
        title: 'Chấm bữa và thêm món',
        points: [
          { target: '[data-tour="eat-recipes-btn"]', label: '350+ công thức nấu ăn', text: 'Tra nhanh món Việt chuẩn macro kèm cách nấu.' },
          { target: '[data-tour="eat-slot-levels"]', label: 'Chấm mức mỗi bữa', text: 'Chọn phương án rồi bấm Đúng, Gần đúng hoặc Lệch.', optional: true },
          { target: '[data-tour="eat-free-card"]', label: 'Món ăn thêm ngoài bữa', text: 'Ghi thêm đồ uống, ăn vặt để tính đủ calo.' },
        ],
      },
      {
        id: 'eat-ai-tip',
        route: '#/client/eat',
        title: 'Hỏi AI món ăn còn thiếu',
        text: 'Cuối ngày nếu thiếu Đạm hoặc Calo, vào AI Coach hỏi gợi ý món và chạm Thêm vào bữa ăn.',
      },
    ],
  },
  {
    id: 'client_ai',
    role: 'client',
    icon: 'lightning',
    title: 'AI Coach cá nhân',
    shortTitle: 'AI Coach',
    duration: '30 giây',
    subtitle: 'Hỏi đáp & thẻ 1 chạm',
    steps: [
      {
        id: 'ai-main',
        route: '#/client/ai',
        title: 'Trò chuyện cùng AI Coach',
        points: [
          { target: '[data-tour="ai-quota"]', label: 'Giới hạn câu hỏi ngày', text: 'Số lượt hỏi còn lại tự động mới mỗi sáng.', optional: true },
          { target: '[data-tour="ai-disclaimer"]', label: 'Lưu ý chấn thương', text: 'Khi đau nhức hãy hỏi trực tiếp Coach Dino.', optional: true },
          { target: '[data-tour="ai-messages"]', emptyTarget: '[data-tour="ai-empty"]', label: 'Hiểu đúng lịch của bạn', text: 'AI dựa theo giáo án và thực đơn thật của bạn.', emptyText: 'Coach sẽ bật trợ lý AI khi bắt đầu — sau đó AI sẽ dựa theo giáo án và thực đơn thật của bạn.' },
          { target: '[data-tour="ai-chips"]', label: 'Câu hỏi gợi ý nhanh', text: 'Chạm chip có sẵn để hỏi ngay không cần gõ.', optional: true },
        ],
      },
      {
        id: 'ai-cards',
        route: '#/client/ai',
        title: 'Thẻ thêm bữa và buổi tập',
        text: 'Khi AI gợi ý món hoặc buổi bổ trợ, bạn bấm Thêm vào bữa ăn hay Thêm buổi tập ngay trên thẻ.',
      },
    ],
  },
  {
    id: 'client_progress',
    role: 'client',
    icon: 'trophy',
    title: 'Tiến độ & Thành tựu',
    shortTitle: 'Tiến độ & Huy hiệu',
    duration: '45 giây',
    subtitle: 'Biểu đồ, PR, thành tựu',
    steps: [
      {
        id: 'prog-body-hub',
        route: '#/client/body',
        title: 'Cơ thể và biểu đồ nhanh',
        points: [
          { target: '[data-tour="body-dash-btn"]', label: 'Mở biểu đồ chi tiết', text: 'Xem 1RM, nhóm cơ tuần và bảng kỷ lục PR.' },
          { target: '[data-tour="body-ach-btn"]', label: 'Bộ sưu tập thành tựu', text: 'Xem cấp bậc và 54 huy hiệu thành tựu.' },
          { target: '[data-tour="body-entry"]', label: 'Cân nặng và số đo', text: 'Nhập cân buổi sáng, vòng eo theo từng ngày.', emptyText: 'Nhập lần cân buổi sáng và vòng eo đầu tiên để bắt đầu theo dõi.' },
          { target: '[data-tour="body-photos"]', label: 'Ảnh tiến độ các mốc', text: 'Lưu ảnh trước sau giúp so sánh vóc dáng.', emptyText: 'Tải lên ảnh tiến độ đầu tiên để so sánh vóc dáng qua các mốc.' },
        ],
      },
      {
        id: 'prog-charts',
        route: '#/client/dash',
        title: 'Biểu đồ, nhóm cơ và PR',
        points: [
          { target: '[data-tour="dash-tiles"]', label: 'Tổng quan 7 ngày', text: 'Cân trung bình 7 ngày, tỷ lệ tập và ăn.', emptyText: 'Tổng quan 7 ngày sẽ hiện khi bạn ghi cân, tập và chấm bữa.' },
          { target: '[data-tour="dash-wrapped"]', label: 'Wrapped 8 tuần qua', text: 'Mở lại story tổng kết của bất kỳ tuần nào.' },
          { target: '[data-tour="dash-muscles"]', label: 'Bản đồ nhóm cơ', text: 'Chạm trực tiếp vào bó cơ để xem số hiệp.', emptyText: 'Bản đồ nhóm cơ sẽ tô sáng dần khi bạn hoàn thành các hiệp tập.' },
          { target: '[data-tour="dash-e1rm"]', label: 'Sức mạnh 1RM và PR', text: 'Theo dõi đường 1RM từng bài và top 10 kỷ lục.', emptyText: 'Ghi nhận set tạ đầu tiên để app vẽ đường 1RM ước tính tại đây.' },
        ],
      },
      {
        id: 'prog-ach',
        route: '#/client/achievements',
        title: 'Cấp bậc và huy hiệu',
        points: [
          { target: '[data-tour="ach-tier"]', label: 'Cấp bậc và huy hiệu', text: 'Chạm vào huy hiệu đã đạt để nghe lại âm thanh.', emptyText: 'Thành tựu đầu tiên đang chờ bạn — tập hoặc chấm bữa đầu để mở khóa.' },
        ],
      },
    ],
  },
  {
    id: 'client_checkin',
    role: 'client',
    icon: 'calendar',
    title: 'Check-in & Nhắn Coach',
    shortTitle: 'Check-in & Chat',
    duration: '20 giây',
    subtitle: 'Check-in tuần 1 phút',
    steps: [
      {
        id: 'ci-all',
        route: '#/client/checkin',
        title: 'Check-in tuần và trao đổi',
        points: [
          { target: '[data-tour="checkin-form"]', label: 'Phiếu check-in 1 phút', text: 'Nhập cân, giấc ngủ, stress và điều khó nhất.' },
          { target: '[data-tour="checkin-reply"]', emptyTarget: '[data-tour="checkin-reply-empty"]', label: 'Phản hồi từ Coach', text: 'Đọc nhận xét riêng của Coach sau khi gửi.', emptyText: 'Sau khi gửi check-in đầu tiên, nhận xét của Coach sẽ hiện ở đây.', optional: true },
          { target: '[data-tour="checkin-chat"]', label: 'Nhắn trao đổi thêm', text: 'Nhắn tin ngay dưới phiếu hoặc cuối mỗi buổi tập.', optional: true },
        ],
      },
    ],
  },
  {
    id: 'client_watch',
    role: 'client',
    icon: 'running',
    title: 'Kết nối đồng hồ',
    shortTitle: 'Đồng hồ chạy',
    duration: '30 giây',
    subtitle: 'Zepp / Amazfit, splits',
    steps: [
      {
        id: 'watch-link',
        route: '#/client/profile',
        before: openAccountSheetForTour,
        title: 'Kết nối Intervals đồng bộ chạy',
        points: [
          { target: '[data-tour="account-watch"]', label: 'Mục đồng hồ thể thao', text: 'Mở trong menu Tài khoản góc trên bên phải.', optional: true },
          { target: '[data-tour="account-watch-btn"]', label: 'Dán mã Intervals', text: 'Liên kết tài khoản để tự đồng bộ buổi chạy Zepp.', optional: true },
        ],
      },
      {
        id: 'watch-view',
        route: '#/client/dash',
        target: '[data-tour="dash-run"]',
        title: 'Xem pace và splits từng km',
        text: 'Buổi chạy tự đồng bộ vào Lịch và Tiến độ, kèm biểu đồ km, HR và splits từng km.',
        emptyText: 'Chưa có buổi chạy — sau khi đồng bộ Intervals hoặc tự nhập, biểu đồ km và splits sẽ hiện ở đây.',
      },
    ],
  },
  {
    id: 'client_share',
    role: 'client',
    icon: 'camera',
    title: 'Chia sẻ thẻ thành tích',
    shortTitle: 'Chia sẻ thẻ',
    duration: '30 giây',
    subtitle: 'Chi tiết, Sticker, Ảnh',
    onClose: closeShareIfOpen,
    steps: [
      {
        id: 'share-modes',
        route: '#/client/body',
        before: openShareForTour,
        title: 'Chọn kiểu thẻ và chỉ số',
        points: [
          { target: '[data-tour="share-tabs"]', emptyTarget: '[data-tour="body-ach-btn"]', label: '3 kiểu thẻ Strava', text: 'Chọn giữa Chi tiết, Sticker trong suốt hoặc Ảnh của bạn.', emptyText: 'Hoàn thành buổi tập đầu để mở thẻ Chi tiết, Sticker và Ảnh.' },
          { target: '[data-tour="share-metrics"]', label: 'Tối đa 4 chỉ số', text: 'Chạm chip để bật tắt chỉ số và đổi kiểu chữ.', optional: true },
        ],
      },
      {
        id: 'share-export',
        title: 'Kéo chữ và xuất ảnh',
        points: [
          { target: '[data-tour="share-stage"]', label: 'Kéo thả khối chữ', text: 'Chạm giữ khối chữ để kéo hít vào góc đẹp.', optional: true },
          { target: '[data-tour="share-actions"]', label: 'Lưu hoặc dán Story', text: 'Bấm Chia sẻ, Lưu ảnh hoặc Sao chép Sticker PNG.', optional: true },
        ],
      },
    ],
  },
  {
    id: 'client_library',
    role: 'client',
    icon: 'book',
    title: 'Kho bài tập cá nhân',
    shortTitle: 'Kho bài tập',
    duration: '25 giây',
    subtitle: 'Tìm nhanh, thích, clip riêng',
    steps: [
      {
        id: 'lib-all',
        route: '#/client/library',
        title: 'Tìm bài và ghi chú riêng',
        points: [
          { target: '[data-tour="lib-search"]', label: 'Tìm không cần dấu', text: 'Gõ tên tiếng Anh như Bench Press hoặc tiếng Việt.' },
          { target: '[data-tour="lib-filters"]', label: 'Lọc yêu thích và cơ', text: 'Thu gọn danh sách theo nhóm cơ hoặc dụng cụ.' },
          { target: '[data-tour="lib-fav"]', label: 'Đánh dấu ngôi sao', text: 'Lưu bài hay tập lên đầu để tìm trong 1 giây.', optional: true },
          { target: '[data-tour="lib-list"]', label: 'Ghi chú và clip riêng', text: 'Chạm vào bài để lưu ghi chú, clip không đổi gốc.' },
        ],
      },
    ],
  },
  {
    id: 'client_settings',
    role: 'client',
    icon: 'tool',
    title: 'Giao diện & Công cụ',
    shortTitle: 'Cài đặt & Công cụ',
    duration: '35 giây',
    subtitle: 'Sáng/tối, màu, Riegel, WOD',
    steps: [
      {
        id: 'set-theme-group',
        route: '#/client/profile',
        title: 'Chế độ Sáng Tối, màu nhấn',
        points: [
          { target: '[data-tour="profile-theme"]', label: 'Chế độ Sáng hoặc Tối', text: 'Đổi nền Tối, Sáng hoặc tự theo giờ hệ thống.', optional: true },
          { target: '[data-tour="theme-accents"]', label: 'Chọn màu và Trắng Đen', text: 'Trượt chọn màu nhấn hoặc chọn chủ đề đơn sắc.', optional: true },
        ],
      },
      {
        id: 'set-tools-group',
        route: '#/client/profile',
        title: 'Công cụ tập và hướng dẫn',
        points: [
          { target: '[data-tour="profile-tools"]', label: 'Pace, Riegel, 1RM, Đĩa, WOD', text: 'Bộ tính pace chạy, dự đoán giải 5K–FM và quay WOD.' },
          { target: '[data-tour="profile-credits"]', label: 'Ghi công âm thanh, font', text: 'Xem bản quyền âm thanh và phông chữ trong app.' },
          { target: '[data-tour="profile-help"]', label: 'Hướng dẫn sử dụng', text: 'Mở lại mọi chủ đề hoặc bật gợi ý theo màn.' },
        ],
      },
      {
        id: 'set-account-toggles',
        route: '#/client/profile',
        before: openAccountSheetForTour,
        title: 'Âm thanh và thông báo đẩy',
        points: [
          { target: '[data-tour="account-sound"]', label: 'Âm thanh hiệu ứng', text: 'Bật tắt tiếng chuông nghỉ, huy hiệu và ăn mừng.', optional: true },
          { target: '[data-tour="account-push"]', label: 'Nhắc lịch và tin mới', text: 'Bật thông báo đẩy để không lỡ tin nhắn Coach.', optional: true },
        ],
      },
    ],
  },
];

// ==================== D. BỘ TOUR COACH (3 MỤC) ====================

export const COACH_TOURS = [
  {
    id: 'coach_app_tour',
    role: 'coach',
    icon: 'users',
    title: 'Tổng quan không gian Coach',
    shortTitle: 'Tổng quan Coach',
    duration: '35 giây',
    subtitle: 'Chú ý, AI, hộp việc, kho',
    steps: [
      {
        id: 'coach-home-main',
        route: '#/coach',
        title: 'Danh sách và ưu tiên khách',
        points: [
          { target: '[data-tour="coach-attention"]', label: 'Khách cần chú ý', text: 'Gom sẵn khách đau, bỏ buổi hoặc sắp hết gói.', optional: true },
          { target: '[data-tour="coach-batch-ai"]', label: 'AI tóm tắt cả tuần', text: 'Tạo nhanh bản tóm tắt tuần cho toàn bộ khách.', optional: true },
          { target: '[data-tour="coach-client-list"]', label: 'Mở hub điều hành khách', text: 'Chạm từng khách để xem lịch, ăn, check-in, AI.' },
        ],
      },
      {
        id: 'coach-nav-main',
        route: '#/coach',
        title: 'Hộp việc, thư viện, tự tập',
        points: [
          { target: '[data-tour="coach-tab-inbox"]', label: 'Tab Hộp việc tập trung', text: 'Cảnh báo, tin chưa đọc, check-in và buổi chờ duyệt.' },
          { target: '[data-tour="coach-tab-lib"]', label: 'Tab Thư viện dùng chung', text: 'Quản lý bài tập, kho món và công cụ.' },
          { target: '[data-tour="coach-self-btn"]', label: 'Chế độ Tập của tôi', text: 'Ghi buổi tập cá nhân giống hệt màn hình khách.' },
        ],
      },
      {
        id: 'coach-lib-top',
        route: '#/coach/library',
        title: 'Kho món và cài đặt Coach',
        points: [
          { target: '[data-tour="coach-seg-foods"]', label: 'Chuyển nhanh Kho món ăn', text: 'Chuyển giữa Bài tập, Món ăn và Công cụ ở đầu trang.' },
          { target: '[data-tour="topbar-avatar"]', label: 'Tài khoản và Hướng dẫn', text: 'Chạm ảnh đại diện để đổi màu hoặc mở lại hướng dẫn.' },
        ],
      },
    ],
  },
  {
    id: 'coach_client_manage',
    role: 'coach',
    icon: 'target',
    title: 'Quản lý chi tiết 1 khách',
    shortTitle: 'Quản lý khách',
    duration: '40 giây',
    subtitle: '6 tab, AI, mẫu tin, gói',
    steps: [
      {
        id: 'cm-overview',
        before: () => ensureCoachClientTab('overview'),
        title: '6 tab điều hành và AI',
        points: [
          { target: '[data-tour="coach-client-tabs"]', label: '6 tab quản lý khách', text: 'Chuyển gọn Tổng quan, Tập, Dinh dưỡng, Check-in, Tiến độ, Hồ sơ.', optional: true },
          { target: '[data-tour="coach-ai-summary"]', label: 'AI tóm tắt tuần', text: 'Tổng hợp nhanh dữ liệu tập và ăn từng tuần.', optional: true },
          { target: '[data-tour="coach-quick-chat"]', label: 'Nhắn tin và mẫu nhanh', text: 'Mở khung chat có sẵn nút chèn mẫu tin phản hồi.', optional: true },
        ],
      },
      {
        id: 'cm-training-ci',
        before: () => ensureCoachClientTab('training'),
        title: 'Giáo án, PR và check-in',
        points: [
          { target: '[data-tour="coach-client-tabs"]', label: 'Dinh dưỡng, Tiến độ, Check-in', text: 'Duyệt macro bữa, xuất CSV và duyệt check-in giai đoạn.', optional: true },
          { target: '[data-tour="coach-training-actions"]', label: 'Soạn giáo án và PT', text: 'Chỉnh lịch tuần, thêm buổi tự tập, xem clip riêng khách.', optional: true },
        ],
      },
      {
        id: 'cm-profile-ai',
        before: () => ensureCoachClientTab('profile'),
        title: 'Gói tập, OHSA và cài AI',
        points: [
          { target: '[data-tour="coach-pkg-box"]', label: 'Gói tập và trừ buổi', text: 'Quản lý số buổi gói PT, đánh giá OHSA corrective.', optional: true },
          { target: '[data-tour="coach-ai-settings"]', label: 'Cài đặt AI riêng khách', text: 'Bật tắt AI, chỉnh lượt hỏi ngày và xem lịch sử chat.', optional: true },
        ],
      },
    ],
  },
  {
    id: 'coach_library_food',
    role: 'coach',
    icon: 'book',
    title: 'Thư viện & Dinh dưỡng',
    shortTitle: 'Kho bài & Món ăn',
    duration: '30 giây',
    subtitle: 'Dán hàng loạt & 350 món',
    steps: [
      {
        id: 'clf-ex',
        route: '#/coach/library',
        title: 'Quản lý kho bài tập',
        points: [
          { target: '[data-tour="coach-lib-actions"]', label: 'Thêm và dán hàng loạt', text: 'Thêm bài có video hoặc dán thẳng từ Google Sheets.' },
          { target: '[data-tour="coach-lib-search"]', label: 'Tìm và lọc HYROX, OHSA', text: 'Lọc theo bài hay dùng, nhóm cơ hoặc nhãn corrective.' },
        ],
      },
      {
        id: 'clf-foods',
        route: '#/coach/foods',
        title: 'Kho món ăn và công thức',
        points: [
          { target: '[data-tour="coach-food-actions"]', label: 'Thêm món và dán CSV', text: 'Tạo món ăn mới hoặc nhập hàng loạt từ bảng tính.' },
          { target: '[data-tour="coach-food-recipes"]', label: 'Kho 350+ công thức chuẩn', text: 'Dùng chung bộ công thức healthy khi duyệt thực đơn khách.' },
        ],
      },
    ],
  },
];

export const ALL_TOURS = [...CLIENT_TOURS, ...COACH_TOURS];
registerTours(ALL_TOURS);
