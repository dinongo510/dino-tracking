-- =====================================================================
-- DINO-042: Khóa push-cron và intervals-sync bằng mã bí mật trong Vault
-- CHỈ VIẾT MIGRATION — KHÔNG TỰ CHẠY (Claude chạy qua SQL Editor).
-- Thứ tự an toàn: chạy 0030 trước → sau đó mới deploy Edge Functions.
-- =====================================================================

-- 1. Tạo mã bí mật ngẫu nhiên trong Vault (chỉ tạo nếu chưa có)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'dinomet_cron_secret') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'dinomet_cron_secret',
      'Xác thực pg_cron -> Edge Functions'
    );
  end if;
end $$;

-- 2. Hàm kiểm tra mã bí mật (chỉ service_role được gọi)
create or replace function public.verify_cron_secret(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    length(p_secret) >= 32
    and p_secret = (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'dinomet_cron_secret'
      limit 1
    ),
    false
  );
$$;

revoke all on function public.verify_cron_secret(text) from public, anon, authenticated;
grant execute on function public.verify_cron_secret(text) to service_role;

-- 3. Cập nhật 3 lịch pg_cron hiện tại để đính kèm header x-cron-secret
-- Giữ nguyên URL, Bearer anon (để qua gateway), lịch ('0 0 * * *', '0 12 * * 0', '*/15 * * * *') và body.
do $$
declare
  j record;
  v_new_cmd text;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    for j in
      select jobid, jobname, command
      from cron.job
      where jobname in (
        'dinomet-push-morning',
        'dinomet-push-checkin',
        'dinomet-intervals-sync'
      )
    loop
      if position('x-cron-secret' in j.command) = 0 then
        v_new_cmd := regexp_replace(
          j.command,
          'jsonb_build_object\s*\(',
          'jsonb_build_object(''x-cron-secret'', (select decrypted_secret from vault.decrypted_secrets where name = ''dinomet_cron_secret'' limit 1), ',
          'i'
        );
        perform cron.alter_job(j.jobid, command := v_new_cmd);
      end if;
    end loop;
  end if;
end $$;
