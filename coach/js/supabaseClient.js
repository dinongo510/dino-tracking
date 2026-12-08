import { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JS } from './config.js';

let client = null;

/** Tải supabase-js lần đầu cần dùng (để vỏ app vẫn hiện khi mất mạng). */
export async function sb() {
  if (client) return client;
  const { createClient } = await import(SUPABASE_JS);
  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,       // đọc token từ link mời / link đặt lại mật khẩu
      flowType: 'implicit',
      storageKey: 'dcoach_auth',      // tiền tố dcoach_ — không đụng LocalStorage của app cá nhân
    },
  });
  return client;
}

/** Ném lỗi tiếng Việt dễ hiểu từ lỗi Supabase / Auth / mạng. */
export function viError(err) {
  const m = String(err?.message || err || '').toLowerCase();
  if (m.includes('invalid login')) return 'Email hoặc mật khẩu chưa đúng.';
  if (m.includes('email not confirmed')) return 'Email chưa được xác nhận. Mở lại link trong hộp thư.';
  if (m.includes('otp_expired') || m.includes('expired') || m.includes('invalid claim')) {
    return 'Link đã hết hạn hoặc đã được sử dụng. Hãy yêu cầu gửi lại link.';
  }
  if (m.includes('same password') || m.includes('different from the old')) {
    return 'Mật khẩu mới không được trùng mật khẩu cũ.';
  }
  if (m.includes('password should be') || m.includes('weak_password') || m.includes('at least')) {
    return 'Mật khẩu cần ít nhất 8 ký tự.';
  }
  if (m.includes('unable to validate email') || m.includes('invalid email')) {
    return 'Địa chỉ email chưa đúng định dạng.';
  }
  if (m.includes('auth session missing') || m.includes('refresh_token') || m.includes('jwt expired')) {
    return 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.';
  }
  if (m.includes('signups not allowed') || m.includes('signup_disabled')) {
    return 'Tài khoản cần được Coach Dino mời trước khi đăng nhập.';
  }
  if (m.includes('rate limit') || m.includes('over_email_send_rate_limit') || m.includes('for security purposes')) {
    return 'Thao tác quá nhanh, vui lòng chờ 1 phút rồi thử lại.';
  }
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('load failed')) {
    return 'Không kết nối được máy chủ. Kiểm tra Wi-Fi / 4G rồi thử lại.';
  }
  return err?.message || 'Có lỗi xảy ra, vui lòng thử lại.';
}
