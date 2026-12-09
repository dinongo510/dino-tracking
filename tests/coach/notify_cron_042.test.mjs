import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatFullTimeVi,
  senderLabelForNotification,
  actionForNotification,
  findNotificationForPush,
} from '../../coach/js/lib/notifications.js';

import {
  extractCronSecret,
  authorizeCronRequest,
} from '../../supabase/functions/push-cron/auth.ts';

import {
  SYNC_USER_COOLDOWN_MS,
  extractBearerToken,
  isSyncRateLimited,
  authorizeIntervalsSync,
} from '../../supabase/functions/intervals-sync/auth.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('DINO-042 §1: formatFullTimeVi & senderLabelForNotification', () => {
  // 2026-12-09T01:05:00Z -> VN (+7) = 08:05 · 09/12/2026
  assert.equal(formatFullTimeVi('2026-12-09T01:05:00Z'), '08:05 · 09/12/2026');
  assert.equal(formatFullTimeVi('invalid'), '');
  assert.equal(formatFullTimeVi(null), '');

  assert.equal(senderLabelForNotification({ kind: 'coach_broadcast' }), 'Coach Dino');
  assert.equal(senderLabelForNotification({ kind: 'new_plan' }), 'Coach Dino');
  assert.equal(senderLabelForNotification({ kind: 'coach_msg' }), 'Coach Dino');
  assert.equal(senderLabelForNotification({ kind: 'morning' }), 'DINOMET');
  assert.equal(senderLabelForNotification({ kind: 'checkin' }), 'DINOMET');
  assert.equal(senderLabelForNotification({ kind: 'achievement' }), 'DINOMET');
});

test('DINO-042 §1: actionForNotification tách rõ loại có trang con và broadcast/Home', () => {
  // Broadcast & link Home -> không có nút điều hướng
  assert.equal(actionForNotification({ kind: 'coach_broadcast', link: '#/client' }), null);
  assert.equal(actionForNotification({ kind: 'coach_broadcast', link: '#/client/plan' }), null);
  assert.equal(actionForNotification({ kind: 'morning', link: '#/client' }), null);
  assert.equal(actionForNotification({ kind: 'morning', link: '#/coach' }), null);
  assert.equal(actionForNotification({ kind: 'checkin', link: '' }), null);

  // Các loại có trang con -> trả nhãn tiếng Việt phù hợp
  assert.deepEqual(actionForNotification({ kind: 'checkin', link: '#/client/checkin' }), {
    label: 'Mở check-in',
    href: '#/client/checkin',
  });
  assert.deepEqual(actionForNotification({ kind: 'new_nutrition', link: '#/client/eat' }), {
    label: 'Xem thực đơn',
    href: '#/client/eat',
  });
  assert.deepEqual(actionForNotification({ kind: 'new_plan', link: '#/client/plan' }), {
    label: 'Xem giáo án',
    href: '#/client/plan',
  });
  assert.deepEqual(actionForNotification({ kind: 'coach_msg', link: '/coach/#/client/session/s1?tab=chat' }), {
    label: 'Mở buổi tập',
    href: '#/client/session/s1?tab=chat',
  });
  assert.deepEqual(actionForNotification({ kind: 'checkin_sent', link: '#/coach/checkin/ci1' }), {
    label: 'Mở check-in',
    href: '#/coach/checkin/ci1',
  });
});

test('DINO-042 §1: findNotificationForPush khớp ưu tiên kind+refId -> kind -> link', () => {
  const list = [
    { id: 'n1', kind: 'coach_broadcast', ref_id: 'bc1', link: '#/client', title: 'Tin 1' },
    { id: 'n2', kind: 'coach_broadcast', ref_id: 'bc2', link: '#/client', title: 'Tin 2' },
    { id: 'n3', kind: 'checkin_reply', ref_id: 'ci9', link: '#/client/checkin', title: 'Check-in' },
  ];
  assert.equal(findNotificationForPush(list, { kind: 'coach_broadcast', refId: 'bc2' })?.id, 'n2');
  assert.equal(findNotificationForPush(list, { kind: 'checkin_reply', refId: 'unknown', hash: '#/client/checkin' })?.id, 'n3');
  assert.equal(findNotificationForPush(list, { kind: 'coach_broadcast' })?.id, 'n1');
  assert.equal(findNotificationForPush(list, { kind: 'unknown', hash: '#/client' }), null);
});

test('DINO-042 §2: push-cron auth chặn gọi thiếu/sai x-cron-secret với 401', async () => {
  const hMissing = new Headers({ Authorization: 'Bearer some-anon-key' });
  assert.equal(extractCronSecret(hMissing), '');
  assert.deepEqual(
    await authorizeCronRequest(extractCronSecret(hMissing), async () => true),
    { ok: false, status: 401, error: 'unauthorized' },
  );

  const shortSecret = 'too-short';
  assert.deepEqual(
    await authorizeCronRequest(shortSecret, async () => true),
    { ok: false, status: 401, error: 'unauthorized' },
  );

  const goodSecret = 'a'.repeat(64);
  assert.deepEqual(
    await authorizeCronRequest(goodSecret, async (s) => s === goodSecret),
    { ok: true },
  );
  assert.deepEqual(
    await authorizeCronRequest(goodSecret, async () => false),
    { ok: false, status: 401, error: 'unauthorized' },
  );
  assert.deepEqual(
    await authorizeCronRequest(goodSecret, async () => { throw new Error('rpc down'); }),
    { ok: false, status: 401, error: 'unauthorized' },
  );
});

test('DINO-042 §2: intervals-sync auth cho cron secret HOẶC user JWT + rate-limit 2 phút', async () => {
  const validCron = 'b'.repeat(64);

  // 1. Sai/thiếu cả cron secret lẫn user JWT -> 401
  assert.deepEqual(
    await authorizeIntervalsSync({
      cronSecret: '',
      authHeader: 'Bearer anon_jwt_not_a_user',
      verifyCronSecret: async () => false,
      getUserByJwt: async () => null,
    }),
    { ok: false, status: 401, error: 'unauthorized' },
  );

  // 2. Có x-cron-secret sai dù có Bearer JWT -> vẫn 401 ngay
  assert.deepEqual(
    await authorizeIntervalsSync({
      cronSecret: 'wrong-secret-length-is-over-32-chars-000',
      authHeader: 'Bearer valid_user_jwt',
      verifyCronSecret: async () => false,
      getUserByJwt: async () => ({ id: 'u1' }),
    }),
    { ok: false, status: 401, error: 'unauthorized' },
  );

  // 3. Cron secret hợp lệ -> mode cron, sync all
  assert.deepEqual(
    await authorizeIntervalsSync({
      cronSecret: validCron,
      authHeader: 'Bearer anon_key',
      verifyCronSecret: async (s) => s === validCron,
      getUserByJwt: async () => null,
    }),
    { ok: true, mode: 'cron', userId: null },
  );

  // 4. User JWT hợp lệ -> mode user, chỉ user đó
  assert.equal(extractBearerToken('Bearer tok_123'), 'tok_123');
  assert.deepEqual(
    await authorizeIntervalsSync({
      cronSecret: '',
      authHeader: 'Bearer tok_123',
      verifyCronSecret: async () => false,
      getUserByJwt: async (t) => (t === 'tok_123' ? { id: 'client-1' } : null),
    }),
    { ok: true, mode: 'user', userId: 'client-1' },
  );

  // 5. Rate-limit 2 phút cho user
  const now = Date.parse('2026-12-09T10:00:00Z');
  assert.equal(SYNC_USER_COOLDOWN_MS, 120_000);
  assert.equal(isSyncRateLimited(null, now), false);
  assert.equal(isSyncRateLimited('2026-12-09T09:58:30Z', now), true);
  assert.equal(isSyncRateLimited('2026-12-09T09:57:59Z', now), false);
});

test('DINO-042 §2: Edge Functions & migration 0030 bảo toàn quy tắc bảo mật', () => {
  const linkSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/intervals-link/index.ts'), 'utf8');
  // intervals-link phải chuyển tiếp caller JWT chứ không gửi anon key tới intervals-sync
  assert.ok(linkSrc.includes('Authorization: `Bearer ${m[1]}`'), 'intervals-link must forward caller JWT');
  assert.ok(!linkSrc.includes('Authorization: `Bearer ${anon}`'), 'intervals-link must not call intervals-sync with anon key');

  const cronSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/push-cron/index.ts'), 'utf8');
  assert.ok(cronSrc.includes('verify_cron_secret'), 'push-cron must verify secret via RPC');
  assert.ok(!cronSrc.includes('console.log(cronSecret') && !cronSrc.includes('console.error(cronSecret'),
    'push-cron must never log cronSecret');

  const syncSrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/intervals-sync/index.ts'), 'utf8');
  assert.ok(syncSrc.includes('authorizeIntervalsSync') && syncSrc.includes('rate_limited'),
    'intervals-sync must enforce authorizeIntervalsSync and rate_limited');

  const migSql = fs.readFileSync(path.join(ROOT, 'supabase/migrations/0030_cron_secret.sql'), 'utf8');
  assert.ok(migSql.includes("'dinomet_cron_secret'"));
  assert.ok(migSql.includes('public.verify_cron_secret(p_secret text)'));
  assert.ok(migSql.includes('revoke all on function public.verify_cron_secret(text) from public, anon, authenticated'));
  assert.ok(migSql.includes('grant execute on function public.verify_cron_secret(text) to service_role'));
  assert.ok(migSql.includes("'dinomet-push-morning'"));
  assert.ok(migSql.includes("'dinomet-push-checkin'"));
  assert.ok(migSql.includes("'dinomet-intervals-sync'"));
});
