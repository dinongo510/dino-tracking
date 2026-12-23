// DINO-077 — Đầu trang Hôm nay của giao diện Chrome: một vật thể, một tên buổi, một nút, ba số.
import { esc, icon } from '../../ui.js';

const num = (x) => String(x).replace('.', ',');
export const titleLen = (t) => (t.length > 22 ? 'xl' : t.length > 11 ? 'l' : 's');

export function chromeHeroHtml({ hero, dateLabel, whenLabel, itemsCount, eaten, slotsCount, weightNow, weekDone, weekTotal, dm, back = '' }) {
  const s = hero.session;
  const isAdhoc = hero.kind === 'adhoc';
  let kicker, title, cta = '', sub = '';
  if (!s) {
    kicker = dateLabel;
    title = hero.doneToday ? 'Xong rồi' : hero.hasAnySessions ? 'Ngày nghỉ' : 'Chờ giáo án';
    sub = hero.doneToday ? '' : hero.hasAnySessions ? '' : 'Coach đang soạn giáo án cho bạn.';
    cta = `<a class="cx-go" href="#/client/plan">Xem lịch tập<i>${icon('chevronRight', 22)}</i></a>`;
  } else {
    title = s.title || (isAdhoc ? 'Buổi tự do' : 'Buổi tập');
    kicker = `${whenLabel}${itemsCount ? `, ${itemsCount} bài` : ''}${s.mode === 'pt' ? ', tập với Coach' : ''}`;
    cta = `<a class="cx-go px-start-btn" href="#/client/session/${s.id}">${esc(hero.ctaLabel)}<i>${icon('chevronRight', 22)}</i></a>`;
    if (isAdhoc) sub = `<a href="#/client/adhoc/${s.id}/edit">Sửa buổi này</a>`;
    else if (hero.kind === 'today' && hero.otherMissed?.length) sub = `Lỡ buổi ${dm(hero.otherMissed[0].scheduled_on)}? <a href="#/client/session/${hero.otherMissed[0].id}">Tập bù</a>`;
  }
  return `<section class="cx-home" id="heroCard" data-tour="${s ? 'home-session' : 'home-session-empty'}"${s ? '' : ' data-tour-empty="1"'}>
    <img class="cx-home__img" src="/coach/img/chrome/dumbbell.webp" width="900" height="900" alt="" fetchpriority="high">
    <img class="cx-home__rb" src="/coach/img/chrome/ribbon.webp" width="1000" height="661" alt="">
    ${back}
    <div class="cx-home__k">${esc(kicker)}</div>
    <div class="cx-home__t" data-len="${titleLen(title)}">${esc(title)}</div>
    ${cta}
    <div class="cx-tri" data-tour="home-kpis">
      <a href="#/client/eat" id="eatTodayCard" data-tour="home-eat"><b>${slotsCount ? `${eaten}/${slotsCount}` : '–'}</b><span>bữa ăn</span></a>
      <a href="#/client/body"><b>${weightNow != null ? num(weightNow.toFixed(1)) : '–'}</b><span>${weightNow != null ? 'kg tuần này' : 'ghi cân'}</span></a>
      <a href="#/client/plan"><b>${weekTotal ? `${weekDone}/${weekTotal}` : '–'}</b><span>buổi tuần này</span></a>
    </div>
    ${sub ? `<p class="cx-sub">${sub}</p>` : ''}
  </section>`;
}
