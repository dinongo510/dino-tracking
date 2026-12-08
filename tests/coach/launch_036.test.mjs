import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

const { PROD_APP_URL } = await import('../../coach/js/config.js');
const { viError } = await import('../../coach/js/supabaseClient.js');
const { needsLegacyConsent } = await import('../../coach/js/lib/privacy.js');
const { isStandaloneMode, shouldAutoShowInstallGuide, INSTALL_GUIDE_SEEN_KEY } = await import('../../coach/js/lib/installGuide.js');
const { explainPushError } = await import('../../coach/js/lib/push.js');
const { mapAiError } = await import('../../coach/js/lib/aiCoach.js');
const { resolveNotification } = await import('../../supabase/functions/push-notify/logic.ts');

test('DINO-036: PROD_APP_URL trỏ đúng https://dino-tracking-six.vercel.app/coach/ và auth.js dùng PROD_APP_URL', () => {
  assert.equal(PROD_APP_URL, 'https://dino-tracking-six.vercel.app/coach/');
  const authSrc = fs.readFileSync(path.join(ROOT, 'coach/js/auth.js'), 'utf8');
  assert.ok(authSrc.includes('redirectTo: PROD_APP_URL'), 'sendReset phải dùng redirectTo: PROD_APP_URL');
  assert.equal(authSrc.includes('location.origin + APP_BASE'), false, 'Không dùng localhost/preview origin trong redirectTo');
});

test('DINO-036: viError chuyển toàn bộ lỗi auth/mạng phổ biến sang tiếng Việt', () => {
  assert.match(viError({ message: 'Email link is invalid or has expired (otp_expired)' }), /hết hạn|đã được sử dụng/i);
  assert.match(viError({ message: 'New password should be different from the old password' }), /không được trùng/i);
  assert.match(viError({ message: 'Auth session missing!' }), /Phiên đăng nhập đã hết hạn/i);
  assert.match(viError({ message: 'Signups not allowed for this instance' }), /mời/i);
  assert.match(viError({ message: 'Failed to fetch' }), /Không kết nối được máy chủ/i);
});

test('DINO-036: needsLegacyConsent chỉ hiện 1 lần với khách cũ chưa có consent_at', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };

  // Test mock cũ không có field consent_at (undefined) → không chặn test cũ
  assert.equal(needsLegacyConsent({ profile: { id: 'a1', role: 'client' }, intake: { updated_at: '2026-11-25' }, store }), false);
  // Coach không bị hỏi
  assert.equal(needsLegacyConsent({ profile: { id: 'c1', role: 'coach', consent_at: null }, intake: { updated_at: '2026-11-25' }, store }), false);
  // Khách mới chưa xong intake → hỏi ở Step 0 intake, không bật modal legacy
  assert.equal(needsLegacyConsent({ profile: { id: 'a1', role: 'client', consent_at: null }, intake: null, store }), false);
  // Khách cũ xong intake & DB consent_at = null → hiện 1 lần
  assert.equal(needsLegacyConsent({ profile: { id: 'a1', role: 'client', consent_at: null }, intake: { updated_at: '2026-11-25' }, store }), true);
  // Đã lưu ở DB → không hiện
  assert.equal(needsLegacyConsent({ profile: { id: 'a1', role: 'client', consent_at: '2026-12-08T00:00:00Z' }, intake: { updated_at: '2026-11-25' }, store }), false);
  // Hoặc đã lưu trong localStorage → không hiện
  store.setItem('dcoach_consent_at_a1', '2026-12-08T00:00:00Z');
  assert.equal(needsLegacyConsent({ profile: { id: 'a1', role: 'client', consent_at: null }, intake: { updated_at: '2026-11-25' }, store }), false);
});

test('DINO-036: Install Guide chỉ tự hiện sau onboarding khi chưa chạy standalone', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  assert.equal(isStandaloneMode({ navStandalone: true, matchMediaFn: null }), true);
  assert.equal(isStandaloneMode({ navStandalone: false, matchMediaFn: (q) => ({ matches: q.includes('standalone') }) }), true);
  assert.equal(shouldAutoShowInstallGuide({ role: 'coach', store, standalone: false }), false);
  assert.equal(shouldAutoShowInstallGuide({ role: 'client', store, standalone: true }), false);
  assert.equal(shouldAutoShowInstallGuide({ role: 'client', store, standalone: false }), true);
  store.setItem(INSTALL_GUIDE_SEEN_KEY, '1');
  assert.equal(shouldAutoShowInstallGuide({ role: 'client', store, standalone: false }), false);
});

test('DINO-036: explainPushError & push-notify test_push hoạt động chuẩn', async () => {
  assert.match(explainPushError('ios_not_installed'), /iOS 16\.4\+|Safari/i);
  assert.match(explainPushError('push_not_configured'), /VAPID/i);
  assert.match(explainPushError('no_subscriptions'), /Bật thông báo/i);

  const mockUserClient = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => ({ data: { id: 'a1', role: 'client', coach_id: 'c1', full_name: 'Minh' }, error: null }),
      };
    },
  };
  const resolved = await resolveNotification(mockUserClient, 'a1', 'test_push', 'self_12345');
  assert.equal(resolved.ok, true);
  assert.equal(resolved.recipientId, 'a1');
  assert.match(resolved.payload.title, /Thông báo thử/);
});

test('DINO-036: mặc định AI Coach là 20 lượt/ngày và edge function chặn theo lượt VN', () => {
  assert.match(mapAiError('quota', 20), /20/);
  const fnSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/ai-coach/index.ts'), 'utf8');
  assert.ok(fnSrc.includes('Number(aiSettings?.daily_limit) || 20'), 'Mặc định daily_limit phía server là 20');
  assert.ok(fnSrc.includes("from('ai_messages')") && fnSrc.includes('ai_take_quota'), 'Kiểm tra cả ai_messages trong ngày VN & ai_take_quota');
  assert.ok(fnSrc.includes('isCoachCaller'), 'Coach không bị giới hạn lượt');
});

test('DINO-036: 4 mẫu email HTML tiếng Việt đạt chuẩn an toàn Gmail/Outlook/iOS', () => {
  const dir = path.join(ROOT, 'docs/dino-coach/email_templates');
  assert.ok(fs.existsSync(path.join(dir, 'subjects.md')));
  for (const name of ['invite.html', 'recovery.html', 'confirm_signup.html', 'email_change.html']) {
    const html = fs.readFileSync(path.join(dir, name), 'utf8');
    assert.ok(!/<script/i.test(html), `${name} không chứa script`);
    assert.ok(!/fonts\.googleapis\.com/i.test(html), `${name} không dùng font ngoài`);
    assert.ok(html.includes('https://dino-tracking-six.vercel.app/coach/icons/logo-full.png'), `${name} dùng logo URL tuyệt đối`);
    assert.ok(html.includes('{{ .ConfirmationURL }}'), `${name} có {{ .ConfirmationURL }}`);
    assert.ok(html.includes('{{ .Email }}'), `${name} có {{ .Email }}`);
    assert.ok(html.includes('{{ .SiteURL }}'), `${name} có {{ .SiteURL }}`);
    assert.ok(html.includes('Coach Dino · DINOMET'), `${name} có chữ ký chuẩn`);
    assert.ok(html.includes('Nếu bạn không yêu cầu, bỏ qua email này'), `${name} có dòng bỏ qua chuẩn`);
  }
});
