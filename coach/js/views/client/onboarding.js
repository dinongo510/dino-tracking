// DINO-026 — Hướng dẫn khách mới ~60 giây (4 thẻ trượt, art.js theo theme, giữ non-blocking)
import { esc, icon, toast } from '../../ui.js';
import { artSrc, currentTheme } from '../../lib/art.js';
import { getSubscriptionStatus, subscribe as subscribePush } from '../../lib/push.js';
import { syncMiniBar } from '../../lib/activeSession.js';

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

const SLIDES = [
  {
    title: 'Lịch tập & ghi buổi siêu nhanh',
    body: 'Xem ngay buổi tập hôm nay, nhận gợi ý tạ thông minh từ buổi trước, bấm "= hiệp trước" hoặc vuốt sang phải để hoàn thành hiệp trong tích tắc.',
    img: '/coach/img/art/type/suc-manh.webp',
  },
  {
    title: 'Ăn uống & 350+ công thức',
    body: 'Check-in bữa ăn 1 chạm hằng ngày, theo dõi calo & đạm rõ ràng và chọn nhanh hơn 350 món ăn quen thuộc chuẩn Việt.',
    img: '/coach/img/art/tool/dinh-duong.webp',
  },
  {
    title: 'AI Coach & nhắn trực tiếp Coach Dino',
    body: 'Hỏi đáp tức thì với AI Coach dựa trên giáo án của riêng bạn hoặc trao đổi trực tiếp với Coach trong từng buổi tập.',
    img: '/coach/img/art/state/ai-coach.webp',
  },
  {
    title: 'Cài app & bật thông báo',
    body: 'Nhận nhắc lịch tập buổi sáng, tin nhắn từ Coach và thông báo giáo án mới ngay trên màn hình khóa.',
    img: '/coach/img/art/state/chao-mung.webp',
    isPushStep: true,
  },
];

export async function showOnboarding({ force = false } = {}) {
  if (typeof document === 'undefined') return;
  if (!force) {
    try { if (localStorage.getItem(ONBOARD_KEY) === '1') return; } catch { /* */ }
  }
  if (document.getElementById('onboardingOverlay')) return;

  let idx = 0;
  let pushSt = null;
  try { pushSt = await getSubscriptionStatus(); } catch { pushSt = null; }

  const el = document.createElement('div');
  el.id = 'onboardingOverlay';
  el.className = 'onb-overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Hướng dẫn sử dụng DINOMET');
  document.body.appendChild(el);
  syncMiniBar();

  const prevOverflow = document.body.style.overflow || '';
  document.body.style.overflow = 'hidden';

  const close = () => {
    markOnboarded();
    el.remove();
    document.body.style.overflow = prevOverflow;
    syncMiniBar();
  };

  const draw = () => {
    const slide = SLIDES[idx];
    const theme = currentTheme();
    const imgSrc = artSrc(slide.img, theme);
    const isLast = idx === SLIDES.length - 1;

    let pushHtml = '';
    if (slide.isPushStep) {
      if (pushSt?.iosNotInstalled) {
        pushHtml = '<div class="card small muted onb-push-box" id="onbPushGuide">Trên iPhone/iPad: mở bằng <strong>Safari → Chia sẻ → Thêm vào MH chính</strong>, mở lại app từ biểu tượng rồi bật thông báo trong Tài khoản.</div>';
      } else if (pushSt?.subscribed) {
        pushHtml = '<div class="badge badge--ok onb-push-box">Thông báo đã được bật</div>';
      } else if (pushSt?.permission === 'denied') {
        pushHtml = '<div class="card small muted onb-push-box">Quyền thông báo đang bị chặn — bật lại trong Cài đặt trình duyệt khi cần.</div>';
      } else if (pushSt?.supported) {
        pushHtml = '<button type="button" class="btn btn--primary" id="btnOnbPush">Bật thông báo ngay</button>';
      }
    }

    el.innerHTML = `
      <div class="onb-card card" id="onbCard">
        <div class="row row--between" style="align-items:center">
          <span class="small muted num">${idx + 1} / ${SLIDES.length}</span>
          <button type="button" class="btn btn--ghost small" id="btnOnbSkip">Bỏ qua</button>
        </div>
        <div class="onb-body" id="onbSwipeArea">
          <div class="art-frame center onb-art">
            <img src="${imgSrc}" width="168" height="168" alt="${esc(slide.title)}" style="width:156px;height:156px;object-fit:contain">
          </div>
          <h2 class="onb-title">${esc(slide.title)}</h2>
          <p class="muted onb-desc">${esc(slide.body)}</p>
          ${pushHtml}
        </div>
        <div class="onb-dots">${SLIDES.map((_, i) => `<span class="onb-dot${i === idx ? ' is-on' : ''}" data-dot="${i}"></span>`).join('')}</div>
        <div class="row" style="gap:8px;margin-top:10px">
          ${idx > 0 ? `<button type="button" class="btn" id="btnOnbPrev" style="min-height:44px">Trước</button>` : ''}
          <button type="button" class="btn btn--primary" id="btnOnbNext" style="flex:1;min-height:44px">${isLast ? 'Bắt đầu tập!' : 'Tiếp'}</button>
        </div>
      </div>`;

    el.querySelector('#btnOnbSkip').onclick = close;
    const prevBtn = el.querySelector('#btnOnbPrev');
    if (prevBtn) prevBtn.onclick = () => { idx = Math.max(0, idx - 1); draw(); };
    el.querySelector('#btnOnbNext').onclick = () => {
      if (isLast) close();
      else { idx += 1; draw(); }
    };
    el.querySelectorAll('[data-dot]').forEach((d) => {
      d.onclick = () => { idx = Number(d.dataset.dot); draw(); };
    });

    const pushBtn = el.querySelector('#btnOnbPush');
    if (pushBtn) {
      pushBtn.onclick = async () => {
        pushBtn.disabled = true;
        try {
          const r = await subscribePush();
          if (r.ok) {
            toast('Đã bật thông báo.');
            pushSt = { ...pushSt, subscribed: true };
          } else if (r.reason === 'denied') {
            toast('Quyền thông báo bị từ chối.', 'error');
            pushSt = { ...pushSt, permission: 'denied' };
          }
        } catch {
          toast('Không bật được thông báo lúc này.', 'error');
        }
        draw();
      };
    }

    const swipe = el.querySelector('#onbSwipeArea');
    let sx = 0;
    let sy = 0;
    swipe.ontouchstart = (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; };
    swipe.ontouchend = (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      if (dx < 0 && idx < SLIDES.length - 1) { idx += 1; draw(); }
      else if (dx > 0 && idx > 0) { idx -= 1; draw(); }
    };
  };

  draw();
}
