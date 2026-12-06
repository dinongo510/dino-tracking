// DINO-035 — Định nghĩa toàn bộ 14 tour hướng dẫn (11 Khách + 3 Coach)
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
  if (route && location.hash !== route) {
    await new Promise((resolve) => {
      const done = () => { window.removeEventListener('dino:route-done', done); setTimeout(resolve, 60); };
      window.addEventListener('dino:route-done', done, { once: true });
      setTimeout(done, 1800);
      location.hash = route;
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
  if (!document.getElementById('accountSheet')?.open) {
    document.querySelector('[data-tour="topbar-avatar"]')?.click();
    await waitUi(150);
  }
  return () => {
    const dlg = document.getElementById('accountSheet');
    if (dlg && dlg.open) {
      try { dlg.close(); } catch { /* */ }
    }
  };
}

function closeShareIfOpen() {
  document.getElementById('sharePreviewOverlay')?.remove();
  document.body.style.overflow = '';
}

async function openShareForTour() {
  if (document.getElementById('sharePreviewOverlay')) return closeShareIfOpen;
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
    duration: '1 phút',
    subtitle: 'Trang chủ & 5 tab chính',
    steps: [
      {
        id: 'app-welcome',
        route: '#/client',
        title: 'Chào mừng đến DINOMET',
        text: 'App giúp bạn ghi buổi tập, ăn uống và tiến độ cùng Coach Dino. Bấm Tiếp để xem nhanh từng mục chính.',
      },
      {
        id: 'app-today-session',
        route: '#/client',
        target: '[data-tour="home-session"]',
        title: 'Buổi tập hôm nay',
        text: 'Thẻ này hiện buổi sắp tới hoặc trạng thái nghỉ hôm nay. Bấm Bắt đầu tập để mở phiếu tập chi tiết.',
      },
      {
        id: 'app-wrapped',
        route: '#/client',
        target: '[data-tour="home-wrapped"]',
        optional: true,
        title: 'Tổng kết tuần Wrapped',
        text: 'Cuối tuần hệ thống tổng hợp số buổi, khối lượng tạ và km chạy. Chạm Mở story để xem lại và chia sẻ.',
      },
      {
        id: 'app-kpis',
        route: '#/client',
        target: '[data-tour="home-kpis"]',
        title: 'Chỉ số 7 ngày gần nhất',
        text: 'Theo dõi nhanh tỷ lệ hoàn thành tập, ăn đúng và cân nặng trung bình. Đường trung bình giúp bạn nhìn đúng xu hướng.',
      },
      {
        id: 'app-eat-card',
        route: '#/client',
        target: '[data-tour="home-eat"]',
        optional: true,
        title: 'Tiến độ ăn hôm nay',
        text: 'Thanh ngang báo số bữa đã chấm và mục tiêu calo ngày. Chạm vào thẻ để sang nhanh màn Ăn.',
      },
      {
        id: 'app-checkin',
        route: '#/client',
        target: '[data-tour="home-checkin"]',
        optional: true,
        title: 'Check-in cuối tuần',
        text: 'Mất khoảng 1 phút gửi cân, giấc ngủ, stress để Coach chỉnh giáo án. Khi có phản hồi mới, thẻ trả lời sẽ hiện ngay bên cạnh.',
      },
      {
        id: 'app-coach-msg',
        route: '#/client',
        target: '[data-tour="home-coach-msg"]',
        optional: true,
        title: 'Tin nhắn từ Coach',
        text: 'Tin nhắn mới của Coach trong từng buổi tập nổi ngay tại đây. Chạm để đọc và trả lời trực tiếp.',
      },
      {
        id: 'app-ai-card',
        route: '#/client',
        target: '[data-tour="home-ai"]',
        optional: true,
        title: 'Trợ lý AI Coach',
        text: 'Hỏi nhanh AI về bài tập, thay món hoặc lịch tuần dựa trên dữ liệu thật. Chạm vào thẻ để mở khung chat AI.',
      },
      {
        id: 'app-adhoc-fab',
        route: '#/client',
        target: '[data-tour="home-fab"]',
        placement: 'top',
        title: 'Thêm buổi tập ngoài lịch',
        text: 'Tập thêm, chạy bộ hoặc chơi WOD tự do bằng nút + Buổi tự do. Buổi ngoài lịch vẫn được tính vào tổng kết.',
      },
      {
        id: 'app-tab-plan',
        route: '#/client',
        target: '[data-tour="tab-plan"]',
        placement: 'top',
        title: 'Tab Lịch tập theo tuần',
        text: 'Chạm Lịch tập để xem giáo án từng giai đoạn, tuần tập và đồng bộ lịch về điện thoại.',
      },
      {
        id: 'app-tab-eat',
        route: '#/client',
        target: '[data-tour="tab-eat"]',
        placement: 'top',
        title: 'Tab Ăn & 350+ công thức',
        text: 'Chạm Ăn để chọn phương án bữa, chấm đúng hay lệch và tra công thức nấu ăn.',
      },
      {
        id: 'app-tab-body',
        route: '#/client',
        target: '[data-tour="tab-body"]',
        placement: 'top',
        title: 'Tab Tiến độ & Cơ thể',
        text: 'Chạm Tiến độ để nhập cân nặng, số đo, xem biểu đồ 1RM và bộ sưu tập huy hiệu.',
      },
      {
        id: 'app-tab-profile',
        route: '#/client',
        target: '[data-tour="tab-profile"]',
        placement: 'top',
        title: 'Tab Hồ sơ & Công cụ',
        text: 'Chạm Hồ sơ để chỉnh màu giao diện, mở Công cụ tính 1RM, pace và kho bài tập cá nhân.',
      },
      {
        id: 'app-replay-hint',
        route: '#/client',
        target: '[data-tour="tab-profile"]',
        placement: 'top',
        title: 'Xem lại hướng dẫn mọi lúc',
        text: 'Vào Hồ sơ rồi chọn Hướng dẫn sử dụng để mở lại tour từng màn. Chúc bạn tập luyện thật hiệu quả!',
      },
    ],
  },
  {
    id: 'client_session',
    role: 'client',
    icon: 'dumbbell',
    title: 'Trong buổi tập',
    duration: '1 phút',
    subtitle: 'Ghi hiệp, đổi bài, đồng hồ, ăn mừng',
    steps: [
      {
        id: 'ses-readiness',
        before: ensureClientSessionLoaded,
        target: '[data-tour="log-readiness"]',
        optional: true,
        title: 'Đánh giá sẵn sàng đầu buổi',
        text: 'Chấm nhanh 4 câu về giấc ngủ, mỏi cơ để nhận gợi ý điều chỉnh và bài khởi động. Bạn có thể bấm Bỏ qua nếu muốn vào tập ngay.',
      },
      {
        id: 'ses-prefill',
        target: '[data-tour="log-hint"]',
        title: 'Số mục tiêu điền sẵn',
        text: 'App điền sẵn số rep và kg mục tiêu dựa trên giáo án. Bạn chỉ cần gõ sửa khi thực tế làm khác.',
      },
      {
        id: 'ses-set-done',
        target: '[data-tour="log-set-done"]',
        optional: true,
        title: 'Chạm ô để xong hiệp',
        text: 'Tập xong hiệp nào chạm nút Hoàn thành hoặc vuốt dòng sang phải để đánh dấu. App tự lưu ngay kể cả khi mất mạng.',
      },
      {
        id: 'ses-kg-step',
        target: '[data-tour="log-kg-step"]',
        optional: true,
        title: 'Tăng giảm mức tạ nhanh',
        text: 'Bấm nút - hoặc + cạnh ô Kg để tăng đúng bước tạ chuẩn. Hiệp sau có nút = hiệp trước để chép nhanh.',
      },
      {
        id: 'ses-set-rpe',
        target: '[data-tour="log-set-rpe"]',
        optional: true,
        title: 'Chấm độ nặng RPE từng hiệp',
        text: 'Chọn RPE 6–10 để Coach biết hiệp đó nặng nhẹ cỡ nào. Giúp thuật toán tính gợi ý tạ chuẩn xác hơn.',
      },
      {
        id: 'ses-swap',
        target: '[data-tour="log-swap"]',
        optional: true,
        title: 'Đổi bài khi kẹt máy',
        text: 'Chạm Đổi bài để chọn bài thay thế tương đương nhóm cơ. Nếu đổi vì đau, Coach sẽ nhận cảnh báo ngay.',
      },
      {
        id: 'ses-info-clip',
        target: '[data-tour="log-ex-info"]',
        optional: true,
        title: 'Xem clip mẫu và kỹ thuật',
        text: 'Chạm tên bài có dấu ⓘ để xem nhóm cơ, lưu ý kỹ thuật hoặc gắn clip riêng. Có nút Clip ở góc phải nếu bài có video.',
      },
      {
        id: 'ses-prog',
        target: '[data-tour="log-prog"]',
        optional: true,
        title: 'Gợi ý tăng tải thông minh',
        text: 'Chạm chip gợi ý phía trên bảng hiệp để áp mức tạ tăng mới. Bấm dấu ⓘ bên cạnh để xem lý do đề xuất.',
      },
      {
        id: 'ses-rest',
        target: '[data-tour="log-set-done"]',
        optional: true,
        title: 'Đồng hồ nghỉ tự đếm ngược',
        text: 'Ngay khi đánh dấu xong hiệp, thanh nghỉ tự đếm ngược và báo âm khi hết giờ. Bạn có thể bấm +15s hoặc Bỏ qua.',
      },
      {
        id: 'ses-tools',
        target: '[data-tour="log-tools-btn"]',
        title: 'Công cụ ngay trong buổi',
        text: 'Bấm Công cụ ở góc trên để tính lắp đĩa tạ, 1RM hoặc quy đổi pace. Không cần thoát khỏi buổi đang tập.',
      },
      {
        id: 'ses-fs-timer',
        target: '[data-tour="log-fs-timer"]',
        optional: true,
        title: 'Đồng hồ toàn màn hình Circuit',
        text: 'Với bài Circuit, AMRAP hay EMOM, chạm Toàn màn hình để chạy đếm ngược lớn. Bên trong có giọng đọc hiệp và nhạc nền.',
      },
      {
        id: 'ses-minibar',
        title: 'Mini-bar giữ buổi khi chuyển tab',
        text: 'Nếu cần xem nhanh tab Ăn hoặc Lịch, thanh nổi phía trên tabbar sẽ giữ buổi tập. Chạm lại thanh đó để quay về đúng hiệp.',
      },
      {
        id: 'ses-fin-form',
        target: '[data-tour="log-finish-form"]',
        title: 'Chấm RPE và đau cuối buổi',
        text: 'Chọn độ nặng tổng buổi, đánh dấu vùng đau nếu có và nhắn cho Coach. Dữ liệu này giúp Coach điều chỉnh tuần sau.',
      },
      {
        id: 'ses-finish-btn',
        target: '[data-tour="log-finish-btn"]',
        title: 'Hoàn thành buổi để ăn mừng',
        text: 'Bấm Hoàn thành buổi để lưu kỷ lục, mở màn ăn mừng quy đổi tấn/km và âm thanh. Nếu bạn đã tập xong, nút Chia sẻ buổi sẽ hiện ngay phía trên.',
      },
    ],
  },
  {
    id: 'client_plan',
    role: 'client',
    icon: 'plan',
    title: 'Lịch tập & Kế hoạch',
    duration: '45 giây',
    subtitle: 'Giai đoạn, .ics, buổi tự do, AI',
    steps: [
      {
        id: 'plan-phase',
        route: '#/client/plan',
        target: '[data-tour="plan-phase"]',
        optional: true,
        title: 'Theo dõi giai đoạn tập',
        text: 'Thẻ này cho biết bạn đang ở giai đoạn nào và ngày bắt đầu kết thúc. Cuối giai đoạn sẽ mở Báo cáo để bạn cùng Coach tổng kết.',
      },
      {
        id: 'plan-week-nav',
        route: '#/client/plan',
        target: '[data-tour="plan-week-nav"]',
        optional: true,
        title: 'Chuyển nhanh giữa các tuần',
        text: 'Bấm Tuần trước hoặc Tuần sau để xem lịch tập đã qua và sắp tới.',
      },
      {
        id: 'plan-sessions',
        route: '#/client/plan',
        target: '[data-tour="plan-sessions"]',
        title: 'Mở bất kỳ buổi tập nào',
        text: 'Chạm vào một buổi trong tuần để xem trước bài tập hoặc bắt đầu ghi ngay.',
      },
      {
        id: 'plan-adhoc',
        route: '#/client/plan',
        target: '[data-tour="plan-adhoc-btn"]',
        title: 'Tự tạo buổi tập ngoài lịch',
        text: 'Chạm + Buổi tự do để chọn Circuit, EMOM hay AMRAP từ thư viện. Nếu thiếu bài, bạn có thể bấm Báo coach thêm bài.',
      },
      {
        id: 'plan-ics',
        route: '#/client/plan',
        target: '[data-tour="plan-calendar-btn"]',
        title: 'Xuất lịch sang lịch điện thoại',
        text: 'Bấm Xuất lịch (.ics) để đưa toàn bộ buổi tập vào lịch điện thoại có nhắc giờ.',
      },
      {
        id: 'plan-ai',
        route: '#/client/plan',
        title: 'Nhận buổi gợi ý từ AI',
        text: 'Khi hỏi AI Coach cần tập thêm buổi phụ, bạn có thể bấm Thêm vào lịch ngay từ thẻ gợi ý. Buổi sẽ xuất hiện trong mục Buổi tự do.',
      },
    ],
  },
  {
    id: 'client_eat',
    role: 'client',
    icon: 'eat',
    title: 'Ăn uống & Macro',
    duration: '45 giây',
    subtitle: 'Chấm bữa, công thức, AI ăn gì',
    steps: [
      {
        id: 'eat-date',
        route: '#/client/eat',
        target: '[data-tour="eat-date-nav"]',
        optional: true,
        title: 'Xem lại nhật ký ngày trước',
        text: 'Bấm Hôm trước hoặc Hôm sau để rà lại hoặc chấm bù bữa ăn.',
      },
      {
        id: 'eat-targets',
        route: '#/client/eat',
        target: '[data-tour="eat-targets"]',
        optional: true,
        title: 'Mục tiêu calo và macro ngày',
        text: 'Hiển thị mức Calo, Đạm, Tinh bột, Béo được Coach duyệt riêng cho mục tiêu của bạn.',
      },
      {
        id: 'eat-bars',
        route: '#/client/eat',
        target: '[data-tour="eat-bars"]',
        optional: true,
        title: 'Theo dõi macro còn lại',
        text: 'Các thanh ngang tự cộng từ bữa đã chấm và món tự thêm. Giúp bạn biết ngay hôm nay còn thiếu bao nhiêu Đạm hoặc Calo.',
      },
      {
        id: 'eat-recipes',
        route: '#/client/eat',
        target: '[data-tour="eat-recipes-btn"]',
        title: 'Kho 350+ công thức nấu ăn',
        text: 'Chạm nút này để tìm món Việt chuẩn macro, xem nguyên liệu và cách nấu nhanh.',
      },
      {
        id: 'eat-slot',
        route: '#/client/eat',
        target: '[data-tour="eat-slot-levels"]',
        optional: true,
        title: 'Chấm bữa theo mức độ',
        text: 'Chọn phương án ăn rồi bấm Đúng, Gần đúng hoặc Lệch. Có thể đính kèm ảnh chụp hoặc ghi chú cho Coach.',
      },
      {
        id: 'eat-extra',
        route: '#/client/eat',
        target: '[data-tour="eat-free-card"]',
        title: 'Thêm món ngoài thực đơn',
        text: 'Nếu ăn vặt hoặc uống thêm đồ uống, chạm + Thêm món từ thư viện hay tự nhập calo.',
      },
      {
        id: 'eat-ai',
        route: '#/client/eat',
        title: 'Hỏi AI "còn macro ăn gì"',
        text: 'Cuối ngày nếu còn thiếu Đạm hay Calo, vào AI Coach hỏi gợi ý món và bấm Thêm vào bữa ăn một chạm.',
      },
    ],
  },
  {
    id: 'client_ai',
    role: 'client',
    icon: 'lightning',
    title: 'AI Coach cá nhân',
    duration: '40 giây',
    subtitle: 'Câu hỏi nhanh & thẻ thêm 1 chạm',
    steps: [
      {
        id: 'ai-context',
        route: '#/client/ai',
        target: '[data-tour="ai-messages"]',
        optional: true,
        title: 'AI đọc giáo án của bạn',
        text: 'AI nắm rõ lịch tập, mục tiêu macro và lịch sử buổi gần đây của bạn. Nhập câu hỏi bất kỳ vào ô bên dưới để hỏi đáp.',
      },
      {
        id: 'ai-chips',
        route: '#/client/ai',
        target: '[data-tour="ai-chips"]',
        optional: true,
        title: 'Câu hỏi gợi ý một chạm',
        text: 'Chạm một chip gợi ý sẵn như Gợi ý món ăn hay Tăng tạ sao cho đúng để hỏi nhanh.',
      },
      {
        id: 'ai-meal-card',
        route: '#/client/ai',
        target: '[data-tour="ai-messages"]',
        optional: true,
        title: 'Thẻ thêm vào bữa ăn',
        text: 'Khi hỏi nên ăn gì, AI gửi thẻ kèm số lượng có thể tăng giảm. Bấm Thêm vào bữa ăn để ghi thẳng vào nhật ký.',
      },
      {
        id: 'ai-sess-card',
        route: '#/client/ai',
        target: '[data-tour="ai-messages"]',
        optional: true,
        title: 'Thẻ thêm buổi tập tự do',
        text: 'Khi xin buổi bổ trợ hoặc phục hồi, AI trả về danh sách bài tập rõ số hiệp. Chạm Thêm buổi tập để đưa vào lịch.',
      },
      {
        id: 'ai-quota',
        route: '#/client/ai',
        target: '[data-tour="ai-quota"]',
        optional: true,
        title: 'Giới hạn lượt hỏi mỗi ngày',
        text: 'Số lượt hỏi còn lại trong ngày hiển thị ở góc trên khung chat và đặt lại vào ngày mới.',
      },
      {
        id: 'ai-disclaimer',
        route: '#/client/ai',
        target: '[data-tour="ai-disclaimer"]',
        optional: true,
        title: 'Lưu ý an toàn chấn thương',
        text: 'AI chỉ hỗ trợ tham khảo, không thay thế quyết định chuyên môn. Nếu có đau nhức hoặc chấn thương, hãy nhắn trực tiếp Coach Dino.',
      },
    ],
  },
  {
    id: 'client_progress',
    role: 'client',
    icon: 'trophy',
    title: 'Tiến độ & Thành tựu',
    duration: '1 phút',
    subtitle: 'Biểu đồ, PR, nhóm cơ, huy hiệu',
    steps: [
      {
        id: 'prog-tiles',
        route: '#/client/dash',
        target: '[data-tour="dash-tiles"]',
        title: 'Tổng quan cân và tuân thủ',
        text: '4 ô đầu trang tóm tắt cân trung bình 7 ngày, tỷ lệ tập, ăn và lần check-in mới nhất.',
      },
      {
        id: 'prog-wrapped',
        route: '#/client/dash',
        target: '[data-tour="dash-wrapped"]',
        title: 'Xem lại Wrapped 8 tuần',
        text: 'Chạm bất kỳ tuần nào trong 8 tuần gần nhất để mở lại câu chuyện tổng kết tuần đó.',
      },
      {
        id: 'prog-muscles',
        route: '#/client/dash',
        target: '[data-tour="dash-muscles"]',
        title: 'Bản đồ nhóm cơ tuần này',
        text: 'Chạm trực tiếp vào bó cơ trên hình để xem bạn đã tập bao nhiêu hiệp và gồm những bài nào.',
      },
      {
        id: 'prog-e1rm',
        route: '#/client/dash',
        target: '[data-tour="dash-e1rm"]',
        title: 'Biểu đồ 1RM và cân nặng',
        text: 'Chọn từng bài tập như Squat hay Bench Press để theo dõi đường 1RM ước tính theo 4, 12 hoặc 26 tuần.',
      },
      {
        id: 'prog-pr',
        route: '#/client/dash',
        target: '[data-tour="dash-pr"]',
        title: 'Bảng kỷ lục cá nhân PR',
        text: 'Lưu tự động top 10 mức tạ, rep và thành tích chạy tốt nhất của bạn kèm nhãn Mới khi vừa phá kỷ lục.',
      },
      {
        id: 'prog-body',
        route: '#/client/body',
        target: '[data-tour="body-entry"]',
        title: 'Nhập cân, số đo và ảnh',
        text: 'Cập nhật cân buổi sáng, vòng eo mông và ảnh tiến độ để nhìn rõ thay đổi vóc dáng.',
      },
      {
        id: 'prog-ach-tier',
        route: '#/client/achievements',
        target: '[data-tour="ach-tier"]',
        title: 'Cấp bậc và 48 huy hiệu',
        text: 'Hoàn thành buổi, chuỗi ăn, kỷ lục và chạy bộ để mở huy hiệu theo 6 cấp. Chạm vào huy hiệu đã mở để nghe lại âm thanh.',
      },
      {
        id: 'prog-ach-steps',
        route: '#/client/achievements',
        target: '[data-tour="ach-steps"]',
        optional: true,
        title: 'Ghi số bước chân mỗi ngày',
        text: 'Nhập nhanh số bước chân hoặc chạm chip +2.000, +5.000 để tích lũy mở huy hiệu bước chân.',
      },
    ],
  },
  {
    id: 'client_checkin',
    role: 'client',
    icon: 'calendar',
    title: 'Check-in & Nhắn Coach',
    duration: '30 giây',
    subtitle: 'Check-in tuần và trao đổi',
    steps: [
      {
        id: 'ci-form',
        route: '#/client/checkin',
        target: '[data-tour="checkin-form"]',
        optional: true,
        title: 'Check-in tuần trong 1 phút',
        text: 'Kiểm tra cân trung bình, chấm điểm ngủ, stress, năng lượng và ghi điều khó nhất. Bấm Gửi check-in để gửi Coach.',
      },
      {
        id: 'ci-reply',
        route: '#/client/checkin',
        target: '[data-tour="checkin-reply"]',
        optional: true,
        title: 'Đọc phản hồi từ Coach',
        text: 'Coach sẽ trả lời và nhận xét cụ thể dựa trên số liệu tuần của bạn ngay tại thẻ Coach trả lời.',
      },
      {
        id: 'ci-chat',
        route: '#/client/checkin',
        target: '[data-tour="checkin-chat"]',
        optional: true,
        title: 'Trao đổi tiếp với Coach',
        text: 'Dùng khung chat bên dưới check-in hoặc ngay cuối mỗi buổi tập để hỏi đáp chi tiết với Coach.',
      },
    ],
  },
  {
    id: 'client_watch',
    role: 'client',
    icon: 'running',
    title: 'Kết nối đồng hồ',
    duration: '40 giây',
    subtitle: 'Intervals, Zepp/Amazfit, splits km',
    steps: [
      {
        id: 'watch-box',
        route: '#/client/profile',
        before: openAccountSheetForTour,
        target: '[data-tour="account-watch"]',
        optional: true,
        title: 'Mở mục Đồng hồ thể thao',
        text: 'Chạm ảnh đại diện ở góc trên bên phải rồi cuộn xuống khung Đồng hồ thể thao.',
      },
      {
        id: 'watch-connect',
        target: '[data-tour="account-watch-btn"]',
        optional: true,
        title: 'Nhập mã Intervals đồng bộ Zepp',
        text: 'Chạm Kết nối đồng hồ để dán Athlete ID và API key từ Intervals.icu. Buổi chạy từ Zepp/Amazfit sẽ tự đồng bộ về app.',
      },
      {
        id: 'watch-dash',
        route: '#/client/dash',
        target: '[data-tour="dash-run"]',
        optional: true,
        title: 'Buổi chạy tự đồng bộ app',
        text: 'Quãng đường, pace từng tuần và thẻ buổi chạy gần nhất tự hiện trong Tiến độ và Hôm nay.',
      },
      {
        id: 'watch-splits',
        route: '#/client/dash',
        title: 'Xem pace và splits từng km',
        text: 'Mở buổi chạy từ Hôm nay hoặc Lịch để xem bảng split từng km, nhịp tim trung bình và chia sẻ ngay.',
      },
    ],
  },
  {
    id: 'client_share',
    role: 'client',
    icon: 'camera',
    title: 'Chia sẻ thẻ thành tích',
    duration: '40 giây',
    subtitle: '3 kiểu thẻ, kéo chữ, lưu ảnh',
    onClose: closeShareIfOpen,
    steps: [
      {
        id: 'share-tabs',
        route: '#/client/body',
        before: openShareForTour,
        target: '[data-tour="share-tabs"]',
        optional: true,
        title: 'Chọn 1 trong 3 kiểu thẻ',
        text: 'Mở từ nút Chia sẻ sau buổi tập hoặc Wrapped tuần. Chọn giữa thẻ Chi tiết, Sticker nền trong suốt hoặc Ảnh của bạn.',
      },
      {
        id: 'share-metrics',
        target: '[data-tour="share-metrics"]',
        optional: true,
        title: 'Chọn tối đa 4 chỉ số',
        text: 'Trên tab Sticker và Ảnh của bạn, chạm chip để chọn chỉ số hiển thị và bố cục chữ ngang hay dọc.',
      },
      {
        id: 'share-drag',
        target: '[data-tour="share-stage"]',
        optional: true,
        title: 'Kéo chữ trên ảnh cá nhân',
        text: 'Ở tab Ảnh của bạn, chạm giữ khối chữ để kéo vào góc đẹp; hệ thống sẽ tự hít tránh vùng bị Story che.',
      },
      {
        id: 'share-actions',
        target: '[data-tour="share-actions"]',
        optional: true,
        title: 'Lưu ảnh hoặc chia sẻ ngay',
        text: 'Bấm Chia sẻ để gửi ngay, Lưu ảnh về máy hoặc Sao chép Sticker PNG dán thẳng vào Story.',
      },
    ],
  },
  {
    id: 'client_library',
    role: 'client',
    icon: 'book',
    title: 'Kho bài tập cá nhân',
    duration: '30 giây',
    subtitle: 'Tìm không dấu, yêu thích, clip riêng',
    steps: [
      {
        id: 'lib-search',
        route: '#/client/library',
        target: '[data-tour="lib-search"]',
        title: 'Tìm nhanh không cần dấu',
        text: 'Gõ tên tiếng Anh như Bench Press hay tiếng Việt không dấu đều tìm ra ngay.',
      },
      {
        id: 'lib-filters',
        route: '#/client/library',
        target: '[data-tour="lib-filters"]',
        title: 'Lọc bài theo cơ, dụng cụ',
        text: 'Bật lọc Yêu thích hoặc chọn nhóm cơ, dụng cụ để thu gọn danh sách bài phù hợp.',
      },
      {
        id: 'lib-fav',
        route: '#/client/library',
        target: '[data-tour="lib-fav"]',
        optional: true,
        title: 'Đánh dấu bài yêu thích',
        text: 'Chạm biểu tượng ngôi sao bên phải bài để lưu vào danh sách hay dùng của riêng bạn.',
      },
      {
        id: 'lib-note-clip',
        route: '#/client/library',
        target: '[data-tour="lib-list"]',
        title: 'Ghi chú và gắn clip riêng',
        text: 'Chạm mở một bài tập để lưu ghi chú mức tạ hoặc dán link video bạn tự chọn mà không đổi bài gốc của Coach.',
      },
    ],
  },
  {
    id: 'client_settings',
    role: 'client',
    icon: 'tool',
    title: 'Giao diện & Công cụ',
    duration: '45 giây',
    subtitle: 'Sáng/Tối, màu nhấn, âm thanh, công cụ',
    steps: [
      {
        id: 'set-theme',
        route: '#/client/profile',
        target: '[data-tour="profile-theme"]',
        optional: true,
        title: 'Đổi chế độ Sáng hoặc Tối',
        text: 'Chuyển nhanh giữa nền Tối và nền Sáng dễ nhìn ngoài trời ở ngay trong Hồ sơ hoặc menu Tài khoản.',
      },
      {
        id: 'set-accent',
        route: '#/client/profile',
        target: '[data-tour="theme-accents"]',
        optional: true,
        title: 'Chọn màu nhấn cá tính',
        text: 'Trượt chọn màu hoặc bấm chip Trắng / Đen để đổi toàn bộ màu điểm nhấn của ứng dụng.',
      },
      {
        id: 'set-sound-push',
        route: '#/client/profile',
        before: openAccountSheetForTour,
        target: '[data-tour="account-sound"]',
        optional: true,
        title: 'Âm thanh và thông báo đẩy',
        text: 'Mở Tài khoản ở góc trên để bật tắt tiếng chuông nghỉ, hiệu ứng huy hiệu và thông báo đẩy trên máy.',
      },
      {
        id: 'set-tools',
        route: '#/client/profile',
        target: '[data-tour="profile-tools"]',
        title: 'Bộ công cụ chạy, tạ, WOD',
        text: 'Mở bộ tính tốc độ chạy, dự đoán thành tích, 1RM, ghép bánh tạ và quay WOD ngẫu nhiên cực nhanh.',
      },
      {
        id: 'set-credits',
        route: '#/client/profile',
        target: '[data-tour="profile-credits"]',
        title: 'Xem nguồn ghi công âm thanh',
        text: 'Chạm Ghi công âm thanh để xem thông tin bản quyền nhạc và hiệu ứng trong app.',
      },
      {
        id: 'set-help',
        route: '#/client/profile',
        target: '[data-tour="profile-help"]',
        title: 'Trung tâm hướng dẫn sử dụng',
        text: 'Tại đây bạn xem trạng thái đã xem của từng mục, chạy lại từ đầu hoặc bật lại gợi ý theo màn.',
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
    duration: '45 giây',
    subtitle: 'Danh sách, cảnh báo, hộp việc, kho',
    steps: [
      {
        id: 'coach-attn',
        route: '#/coach',
        target: '[data-tour="coach-attention"]',
        optional: true,
        title: 'Ưu tiên khách cần chú ý',
        text: 'Hệ thống gom sẵn khách bỏ buổi, đau, hết gói hay sắp hết tuần để bạn xử lý trước chỉ bằng một chạm.',
      },
      {
        id: 'coach-batch-ai',
        route: '#/coach',
        target: '[data-tour="coach-batch-ai"]',
        optional: true,
        title: 'AI tóm tắt hàng loạt tuần',
        text: 'Bấm Tóm tắt tất cả khách tuần này để xem nhanh tình hình tuân thủ và ghi chú đáng chú ý.',
      },
      {
        id: 'coach-open-client',
        route: '#/coach',
        target: '[data-tour="coach-client-list"]',
        title: 'Mở hub quản lý từng khách',
        text: 'Chạm tên khách để vào trang điều hành 6 tab hoặc cuộn xuống dùng Tập của tôi để ghi buổi cá nhân.',
      },
      {
        id: 'coach-inbox',
        route: '#/coach',
        target: '[data-tour="coach-tab-inbox"]',
        placement: 'top',
        title: 'Hộp việc tập trung mỗi ngày',
        text: 'Mọi cảnh báo, tin nhắn chưa đọc, check-in chờ duyệt và buổi vừa xong đều nằm gọn ở tab Hộp việc.',
      },
      {
        id: 'coach-lib',
        route: '#/coach',
        target: '[data-tour="coach-tab-lib"]',
        placement: 'top',
        title: 'Thư viện bài và công cụ',
        text: 'Quản lý danh sách bài tập, link video, cue kỹ thuật và truy cập Công cụ hỗ trợ.',
      },
      {
        id: 'coach-foods',
        route: '#/coach/library',
        target: '[data-tour="coach-seg-foods"]',
        title: 'Chuyển nhanh sang Kho món ăn',
        text: 'Chuyển giữa tab Bài tập, Món ăn và Công cụ ở thanh phân đoạn ngay đầu trang.',
      },
      {
        id: 'coach-settings',
        route: '#/coach',
        target: '[data-tour="topbar-avatar"]',
        placement: 'bottom',
        title: 'Cài đặt và Hướng dẫn',
        text: 'Chạm ảnh đại diện góc trên để đổi giao diện, chuyển sang Tập của tôi hoặc mở Hướng dẫn sử dụng bất cứ lúc nào.',
      },
    ],
  },
  {
    id: 'coach_client_manage',
    role: 'coach',
    icon: 'target',
    title: 'Quản lý chi tiết 1 khách',
    duration: '1 phút',
    subtitle: '6 tab, giáo án, AI, ghi chú khách',
    steps: [
      {
        id: 'cm-tabs',
        before: () => ensureCoachClientTab('overview'),
        target: '[data-tour="coach-client-tabs"]',
        optional: true,
        title: '6 tab điều hành một khách',
        text: 'Chuyển gọn giữa Tổng quan, Tập luyện, Dinh dưỡng, Check-in, Tiến độ và Hồ sơ gói tập.',
      },
      {
        id: 'cm-ai-sum',
        before: () => ensureCoachClientTab('overview'),
        target: '[data-tour="coach-ai-summary"]',
        optional: true,
        title: 'AI tóm tắt tuần của khách',
        text: 'Chọn tuần vừa xong hoặc tuần này để AI tổng hợp dữ liệu và gợi ý điểm cần trao đổi với khách.',
      },
      {
        id: 'cm-quick-chat',
        before: () => ensureCoachClientTab('overview'),
        target: '[data-tour="coach-quick-chat"]',
        optional: true,
        title: 'Nhắn tin và mẫu tin nhanh',
        text: 'Bấm Nhắn tin để mở khung chat có sẵn nút Mẫu tin nhắn nhanh giúp phản hồi cực gọn.',
      },
      {
        id: 'cm-plan',
        before: () => ensureCoachClientTab('training'),
        target: '[data-tour="coach-training-actions"]',
        optional: true,
        title: 'Giáo án và buổi tự do',
        text: 'Truy cập soạn giáo án theo tuần hoặc tạo nhanh buổi PT tại chỗ và theo dõi PR của khách.',
      },
      {
        id: 'cm-checkin',
        before: () => ensureCoachClientTab('checkin'),
        target: '[data-tour="coach-checkin-box"]',
        optional: true,
        title: 'Duyệt check-in và báo cáo',
        text: 'Xem toàn bộ check-in hằng tuần để trả lời nhanh và chốt Báo cáo cuối giai đoạn cùng khách.',
      },
      {
        id: 'cm-ai-cfg',
        before: () => ensureCoachClientTab('profile'),
        target: '[data-tour="coach-ai-settings"]',
        optional: true,
        title: 'Cài đặt AI Coach cho khách',
        text: 'Bật tắt AI Coach, chỉnh giới hạn câu hỏi mỗi ngày, quyền gợi ý bữa tập và xem lại lịch sử chat.',
      },
      {
        id: 'cm-client-prefs',
        before: () => ensureCoachClientTab('profile'),
        target: '[data-tour="coach-pkg-box"]',
        optional: true,
        title: 'Gói tập, OHSA, ghi chú khách',
        text: 'Quản lý số buổi gói PT, đánh giá OHSA tại tab Hồ sơ; khi xem chi tiết bài của khách, bạn còn đọc được ghi chú và clip riêng họ lưu.',
      },
    ],
  },
  {
    id: 'coach_library_food',
    role: 'coach',
    icon: 'book',
    title: 'Thư viện & Dinh dưỡng',
    duration: '40 giây',
    subtitle: 'Bài tập, món ăn, công thức, mục tiêu',
    steps: [
      {
        id: 'clf-ex-add',
        route: '#/coach/library',
        target: '[data-tour="coach-lib-actions"]',
        title: 'Thêm bài hoặc dán danh sách',
        text: 'Bấm + Bài mới để thêm từng bài kèm video, hoặc dán hàng loạt trực tiếp từ Google Sheets.',
      },
      {
        id: 'clf-ex-search',
        route: '#/coach/library',
        target: '[data-tour="coach-lib-search"]',
        title: 'Tìm và lọc nhóm cơ, HYROX',
        text: 'Lọc theo bài hay dùng, nhóm cơ, dụng cụ hoặc nhãn Corrective OHSA và HYROX.',
      },
      {
        id: 'clf-foods',
        route: '#/coach/foods',
        target: '[data-tour="coach-food-actions"]',
        title: 'Kho món và dán CSV nhanh',
        text: 'Thêm món Việt quen thuộc, nhập hàng loạt bằng CSV để dùng nhanh khi lên thực đơn cho khách.',
      },
      {
        id: 'clf-recipes',
        route: '#/coach/foods',
        target: '[data-tour="coach-food-recipes"]',
        title: 'Công thức và mục tiêu ăn',
        text: 'Mở Kho công thức 350 món dùng chung, và vào tab Dinh dưỡng của từng khách để duyệt mục tiêu macro và bữa ăn.',
      },
    ],
  },
];

export const ALL_TOURS = [...CLIENT_TOURS, ...COACH_TOURS];
registerTours(ALL_TOURS);
