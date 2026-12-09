-- =====================================================================
-- DINO-041: Trung tâm thông báo (notifications) + Coach gửi thông báo chung
-- CHỈ VIẾT MIGRATION — KHÔNG TỰ CHẠY (Claude/Dino chạy qua SQL Editor).
-- =====================================================================

-- 1. Bảng notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null check (char_length(title) <= 120),
  body text not null default '' check (char_length(body) <= 500),
  link text not null default '#/client',
  ref_id uuid null,
  created_at timestamptz not null default now(),
  read_at timestamptz null
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, created_at desc)
  where read_at is null;

create index if not exists notifications_dedup_idx
  on public.notifications (user_id, kind, ref_id, created_at desc)
  where ref_id is not null;

alter table public.notifications enable row level security;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Khóa mọi cột trừ read_at khi client update (không cho sửa nội dung / user_id / created_at)
create or replace function private.lock_notification_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    if new.id is distinct from old.id
       or new.user_id is distinct from old.user_id
       or new.kind is distinct from old.kind
       or new.title is distinct from old.title
       or new.body is distinct from old.body
       or new.link is distinct from old.link
       or new.ref_id is distinct from old.ref_id
       or new.created_at is distinct from old.created_at then
      raise exception 'Chỉ được đánh dấu đã đọc';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists notifications_lock on public.notifications;
create trigger notifications_lock before update on public.notifications
  for each row execute function private.lock_notification_fields();

-- Không cấp INSERT / DELETE từ client
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;

-- Bật Realtime cho notifications nếu publication tồn tại
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.notifications';
    exception when duplicate_object then
      null;
    end;
  end if;
end $$;

-- 2. Bảng lịch sử thông báo chung của Coach (1c)
create table if not exists public.coach_broadcasts (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 500),
  recipient_ids uuid[] not null default '{}'::uuid[],
  recipient_count int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists coach_broadcasts_coach_created_idx
  on public.coach_broadcasts (coach_id, created_at desc);

alter table public.coach_broadcasts enable row level security;

drop policy if exists coach_broadcasts_select_own on public.coach_broadcasts;
create policy coach_broadcasts_select_own on public.coach_broadcasts
  for select to authenticated
  using (coach_id = (select auth.uid()) and private.is_coach());

grant select on public.coach_broadcasts to authenticated;
grant select, insert, update, delete on public.coach_broadcasts to service_role;

-- 3. Hàm ghi thông báo chống trùng 10 phút (chỉ dùng phía server/trigger)
create or replace function private.insert_notification_dedup(
  p_user_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_link text,
  p_ref_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_title text := left(coalesce(nullif(trim(p_title), ''), 'DINOMET'), 120);
  v_body text := left(coalesce(trim(p_body), ''), 500);
  v_link text := coalesce(nullif(trim(p_link), ''), '#/client');
  v_id uuid;
begin
  if p_user_id is null or coalesce(trim(p_kind), '') = '' then
    return null;
  end if;

  if p_ref_id is not null then
    if exists (
      select 1 from public.notifications
      where user_id = p_user_id
        and kind = p_kind
        and ref_id = p_ref_id
        and created_at >= now() - interval '10 minutes'
    ) then
      return null;
    end if;
  else
    if exists (
      select 1 from public.notifications
      where user_id = p_user_id
        and kind = p_kind
        and ref_id is null
        and title = v_title
        and created_at >= now() - interval '10 minutes'
    ) then
      return null;
    end if;
  end if;

  insert into public.notifications (user_id, kind, title, body, link, ref_id)
  values (p_user_id, p_kind, v_title, v_body, v_link, p_ref_id)
  returning id into v_id;

  return v_id;
end $$;

revoke all on function private.insert_notification_dedup(uuid, text, text, text, text, uuid) from public;

-- 4. RPC Coach gửi thông báo chung cho tất cả hoặc từng khách (kiểm role coach + khách thuộc coach)
create or replace function public.send_coach_broadcast(
  p_client_ids uuid[],
  p_title text,
  p_body text
) returns table (broadcast_id uuid, recipient_ids uuid[], sent_count int)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := left(trim(coalesce(p_title, '')), 120);
  v_body text := left(trim(coalesce(p_body, '')), 500);
  v_targets uuid[];
  v_bid uuid;
  v_cid uuid;
begin
  if v_uid is null or not private.is_coach() then
    raise exception 'Chỉ Coach mới được gửi thông báo chung';
  end if;
  if v_title = '' or v_body = '' then
    raise exception 'Tiêu đề và nội dung không được để trống';
  end if;

  if p_client_ids is null or cardinality(p_client_ids) = 0 then
    select coalesce(array_agg(p.id order by p.full_name), '{}'::uuid[])
      into v_targets
      from public.profiles p
      where p.role = 'client' and p.coach_id = v_uid and p.status = 'active';
  else
    select coalesce(array_agg(p.id order by p.full_name), '{}'::uuid[])
      into v_targets
      from public.profiles p
      where p.role = 'client' and p.coach_id = v_uid and p.id = any(p_client_ids);
  end if;

  if v_targets is null or cardinality(v_targets) = 0 then
    raise exception 'Không có khách hàng hợp lệ để gửi';
  end if;

  insert into public.coach_broadcasts (coach_id, title, body, recipient_ids, recipient_count)
  values (v_uid, v_title, v_body, v_targets, cardinality(v_targets))
  returning id into v_bid;

  foreach v_cid in array v_targets loop
    perform private.insert_notification_dedup(
      v_cid,
      'coach_broadcast',
      v_title,
      v_body,
      '#/client',
      v_bid
    );
  end loop;

  return query select v_bid, v_targets, cardinality(v_targets);
end $$;

revoke all on function public.send_coach_broadcast(uuid[], text, text) from public;
grant execute on function public.send_coach_broadcast(uuid[], text, text) to authenticated;

-- 5. Triggers DB cho các sự kiện chưa đi qua push-notify

-- 5a. Coach trả lời check-in tuần -> khách
create or replace function private.notify_checkin_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.coach_reply is not null
     and length(trim(new.coach_reply)) > 0
     and new.coach_reply is distinct from old.coach_reply then
    perform private.insert_notification_dedup(
      new.client_id,
      'checkin_reply',
      'Coach Dino đã trả lời check-in',
      new.coach_reply,
      '#/client/checkin?w=' || new.week_start::text,
      new.id
    );
  end if;
  return new;
end $$;

revoke all on function private.notify_checkin_reply() from public;
drop trigger if exists trg_notify_checkin_reply on public.weekly_checkins;
create trigger trg_notify_checkin_reply
  after update of coach_reply on public.weekly_checkins
  for each row execute function private.notify_checkin_reply();

-- 5b. Giao / cập nhật mục tiêu & thực đơn -> khách
create or replace function private.notify_nutrition_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    perform private.insert_notification_dedup(
      new.client_id,
      'new_nutrition',
      'Mục tiêu dinh dưỡng mới',
      format('Mục tiêu %s kcal · P %sg · C %sg · F %sg đã sẵn sàng.', new.kcal, new.protein_g, new.carb_g, new.fat_g),
      '#/client/eat',
      new.client_id
    );
  end if;
  return new;
end $$;

revoke all on function private.notify_nutrition_target() from public;
drop trigger if exists trg_notify_nutrition_target on public.nutrition_targets;
create trigger trg_notify_nutrition_target
  after insert or update of status on public.nutrition_targets
  for each row execute function private.notify_nutrition_target();

create or replace function private.notify_meal_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.insert_notification_dedup(
    new.client_id,
    'new_nutrition',
    'Thực đơn mới từ Coach Dino',
    'Coach vừa cập nhật thực đơn theo bữa cho bạn. Xem ở tab Ăn!',
    '#/client/eat',
    new.client_id
  );
  return new;
end $$;

revoke all on function private.notify_meal_slot() from public;
drop trigger if exists trg_notify_meal_slot on public.meal_slots;
create trigger trg_notify_meal_slot
  after insert on public.meal_slots
  for each row execute function private.notify_meal_slot();

-- 5c. Sửa buổi tập trong giai đoạn đã phát hành -> khách (chống trùng 10 phút theo phase_id)
create or replace function private.notify_plan_session_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_published boolean;
  v_is_client boolean;
begin
  if coalesce(new.adhoc, false) or new.phase_id is null then
    return new;
  end if;
  select exists (
    select 1 from public.phases ph where ph.id = new.phase_id and ph.status = 'published'
  ) into v_published;
  if not coalesce(v_published, false) then
    return new;
  end if;
  select exists (
    select 1 from public.profiles pr where pr.id = new.client_id and pr.role = 'client'
  ) into v_is_client;
  if not coalesce(v_is_client, false) then
    return new;
  end if;

  perform private.insert_notification_dedup(
    new.client_id,
    'plan_updated',
    'Giáo án được cập nhật',
    coalesce(nullif(trim(new.title), ''), 'Lịch tập của bạn vừa được Coach điều chỉnh.'),
    '#/client/plan',
    new.phase_id
  );
  return new;
end $$;

revoke all on function private.notify_plan_session_change() from public;
drop trigger if exists trg_notify_plan_session_change on public.sessions;
create trigger trg_notify_plan_session_change
  after insert or update of title, scheduled_on, session_type, coach_note on public.sessions
  for each row execute function private.notify_plan_session_change();

-- 5d. Mở khóa thành tựu mới -> khách
create or replace function private.notify_achievement_unlocked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.insert_notification_dedup(
    new.client_id,
    'achievement',
    'Mở khóa thành tựu mới',
    'Bạn vừa đạt thêm một huy hiệu mới. Chạm để xem tủ huy hiệu!',
    '#/client/achievements',
    null
  );
  return new;
end $$;

revoke all on function private.notify_achievement_unlocked() from public;
drop trigger if exists trg_notify_achievement_unlocked on public.achievements;
create trigger trg_notify_achievement_unlocked
  after insert on public.achievements
  for each row execute function private.notify_achievement_unlocked();

-- 5e. Cờ AI jailbreak / unsafe -> Coach
create or replace function private.notify_ai_flag() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_coach_id uuid;
  v_name text;
begin
  if new.flag is null or new.role <> 'user' then
    return new;
  end if;
  select coach_id, full_name into v_coach_id, v_name
    from public.profiles where id = new.client_id;
  if v_coach_id is null or v_coach_id = new.client_id then
    return new;
  end if;

  perform private.insert_notification_dedup(
    v_coach_id,
    'ai_flag',
    case when new.flag = 'jailbreak' then 'Cảnh báo AI: thử bẻ khóa' else 'Cảnh báo AI: nội dung không an toàn' end,
    coalesce(nullif(trim(v_name), ''), 'Khách') || ': ' || left(coalesce(new.content, ''), 120),
    '#/coach/client/' || new.client_id::text || '?tab=profile',
    new.id
  );
  return new;
end $$;

revoke all on function private.notify_ai_flag() from public;
drop trigger if exists trg_notify_ai_flag on public.ai_messages;
create trigger trg_notify_ai_flag
  after insert on public.ai_messages
  for each row execute function private.notify_ai_flag();

-- 5f. Cảnh báo đau / RPE cao / bỏ buổi -> Coach
create or replace function private.notify_coach_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_coach_id uuid;
  v_name text;
begin
  select coach_id, full_name into v_coach_id, v_name
    from public.profiles where id = new.client_id;
  if v_coach_id is null or v_coach_id = new.client_id then
    return new;
  end if;

  perform private.insert_notification_dedup(
    v_coach_id,
    'alert',
    'Cảnh báo: ' || coalesce(nullif(trim(v_name), ''), 'Khách'),
    coalesce(new.message, 'Có cảnh báo mới từ học viên.'),
    case when new.ref_id is not null then '#/coach/review/' || new.ref_id::text else '#/coach/inbox' end,
    new.id
  );
  return new;
end $$;

revoke all on function private.notify_coach_alert() from public;
drop trigger if exists trg_notify_coach_alert on public.alerts;
create trigger trg_notify_coach_alert
  after insert on public.alerts
  for each row execute function private.notify_coach_alert();

-- 6. Tự dọn bản ghi > 90 ngày (pg_cron nếu đã bật; nếu chưa bật, push-cron cũng gọi dọn hàng ngày)
create or replace function public.cleanup_old_notifications() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_deleted int;
begin
  delete from public.notifications
  where created_at < now() - interval '90 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;

revoke all on function public.cleanup_old_notifications() from public;
grant execute on function public.cleanup_old_notifications() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'dinomet-notifications-cleanup';
    perform cron.schedule(
      'dinomet-notifications-cleanup',
      '0 3 * * *',
      $cron$ select public.cleanup_old_notifications(); $cron$
    );
  end if;
end $$;
