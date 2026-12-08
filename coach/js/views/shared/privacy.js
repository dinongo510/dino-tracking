// DINO-036 — Trang Chính sách quyền riêng tư (#/privacy, Nghị định 13/2023/NĐ-CP)
import { render, esc, icon, tabbar } from '../../ui.js';
import { getSession, getProfile, homeFor } from '../../auth.js';

export async function privacyView() {
  tabbar(null);
  const sess = await getSession().catch(() => null);
  let backHref = '#/login';
  if (sess) {
    const prof = await getProfile().catch(() => null);
    backHref = prof?.role === 'client' ? '#/client/profile' : homeFor(prof);
  }

  const sections = [
    [
      '1. Dữ liệu chúng tôi thu thập',
      'Khi bạn sử dụng DINOMET, hệ thống lưu trữ: thông tin hồ sơ (họ tên, số điện thoại, ngày sinh, giới tính, chiều cao), phiếu sàng lọc sức khỏe PAR-Q, cân nặng và số đo, ảnh tiến độ/InBody (nếu bạn tự tải lên), nhật ký buổi tập, ăn uống và check-in hằng tuần.',
    ],
    [
      '2. Mục đích sử dụng',
      'Dữ liệu chỉ được dùng để Coach Dino thiết kế giáo án, dinh dưỡng, theo dõi tiến độ, nhắc nhở an toàn và trao đổi huấn luyện trực tiếp với bạn.',
    ],
    [
      '3. Ai được xem dữ liệu',
      'Chỉ tài khoản của bạn và Coach Dino phụ trách mới có quyền xem thông tin cá nhân của bạn nhờ phân quyền bảo mật theo từng tài khoản (Row-Level Security). Ghi chú chuyên môn của Coach chỉ hiển thị với Coach.',
    ],
    [
      '4. Nơi lưu trữ & bảo mật ảnh',
      'Dữ liệu văn bản lưu trên máy chủ Supabase có mã hóa kết nối (HTTPS) và kiểm soát truy cập theo tài khoản. Ảnh tiến độ lưu trong kho riêng tư; ảnh thẻ chia sẻ và cắt ảnh đại diện được xử lý trực tiếp trên thiết bị của bạn.',
    ],
    [
      '5. Trí tuệ nhân tạo (AI Coach)',
      'Khi AI Coach được bật cho tài khoản, AI chỉ nhận thông số tập luyện và ăn uống ẩn danh để gợi ý bài tập hoặc món ăn. Hệ thống tuyệt đối không gửi họ tên, số điện thoại, email hay ảnh cá nhân của bạn cho dịch vụ AI.',
    ],
    [
      '6. Cam kết không chia sẻ cho bên thứ ba',
      'DINOMET không bán, không cho thuê và không chia sẻ dữ liệu cá nhân hay dữ liệu sức khỏe của bạn cho bất kỳ bên thứ ba nào vì mục đích quảng cáo hoặc thương mại.',
    ],
    [
      '7. Quyền xem, tải về, chỉnh sửa & xóa dữ liệu',
      'Bạn có quyền xem và cập nhật hồ sơ bất kỳ lúc nào, tải bản sao dữ liệu dạng JSON (không gồm ảnh) trong mục Hồ sơ → Dữ liệu của tôi, hoặc bấm Yêu cầu xóa tài khoản (Coach sẽ xóa hoàn toàn trong tối đa 7 ngày).',
    ],
    [
      '8. Liên hệ phụ trách dữ liệu',
      'Mọi thắc mắc hoặc yêu cầu liên quan đến dữ liệu cá nhân, vui lòng nhắn trực tiếp cho Coach Dino trong mục Check-in / Trao đổi trên DINOMET.',
    ],
  ];

  render(`
    <div id="privacyPage" class="stack" style="gap:10px;padding-bottom:24px">
      <div class="row row--between" style="align-items:center">
        <a class="small" href="${esc(backHref)}" id="btnPrivacyBack">← Quay lại</a>
        <span class="badge">Nghị định 13/2023</span>
      </div>
      <div class="row" style="gap:8px;align-items:center">
        <span style="color:var(--tint)">${icon('shield', 22)}</span>
        <h1 style="margin:0">Chính sách quyền riêng tư</h1>
      </div>
      <p class="small muted" style="margin:0">
        Thông báo minh bạch về cách DINOMET và Coach Dino thu thập, bảo vệ và xử lý dữ liệu cá nhân của học viên.
      </p>
      ${sections.map(([title, body]) => `
        <div class="card stack" style="margin:0;gap:4px">
          <strong style="font-size:15px">${esc(title)}</strong>
          <p class="small muted" style="margin:0;line-height:1.55">${esc(body)}</p>
        </div>
      `).join('')}
      <div class="card card--flag small muted" id="privacyDisclaimer">
        Lưu ý: Đây là bản tóm tắt quyền riêng tư áp dụng cho ứng dụng huấn luyện DINOMET (tham chiếu Nghị định 13/2023/NĐ-CP), không phải văn bản tư vấn pháp lý chính thức.
      </div>
      <a class="btn btn--ghost btn--block" href="${esc(backHref)}">← Quay lại</a>
    </div>
  `);
}
