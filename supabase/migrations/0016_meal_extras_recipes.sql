-- DINO-023: Kho công thức + Món tự thêm khi check bữa
-- recipes: mọi tài khoản đăng nhập đọc công thức đã đăng; chỉ coach thêm/sửa/xóa.
-- meal_extras: món khách tự thêm (từ thư viện thực phẩm, công thức, hoặc tự nhập). Khách ghi của mình, coach đọc/ghi khách của mình.

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  name_vi text not null unique,
  category text not null check (category in ('ga','bo','heo','ca_haisan','trung','banhmi','nui','mi_bun_pho','com','chay')),
  is_veg boolean not null default false,
  servings int not null default 1 check (servings between 1 and 20),
  prep_min int check (prep_min between 0 and 600),
  cook_min int check (cook_min between 0 and 600),
  ingredients jsonb not null default '[]'::jsonb,   -- [{"name":"Ức gà","grams":300}]
  steps jsonb not null default '[]'::jsonb,         -- ["Bước 1…","Bước 2…"]
  kcal numeric(6,1) not null check (kcal >= 0),     -- mỗi phần
  protein_g numeric(5,1) check (protein_g >= 0),
  carb_g numeric(5,1) check (carb_g >= 0),
  fat_g numeric(5,1) check (fat_g >= 0),
  tags text[] not null default '{}',
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists recipes_category_idx on public.recipes (category);
alter table public.recipes enable row level security;
drop policy if exists recipes_read on public.recipes;
create policy recipes_read on public.recipes for select to authenticated
  using (published or private.is_coach());
drop policy if exists recipes_coach_write on public.recipes;
create policy recipes_coach_write on public.recipes for all to authenticated
  using (private.is_coach()) with check (private.is_coach());

create table if not exists public.meal_extras (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  check_date date not null default current_date,
  slot_id uuid references public.meal_slots(id) on delete set null,
  source text not null check (source in ('food','recipe','custom')),
  ref_id uuid,                                      -- foods.id hoặc recipes.id (không ràng buộc: món gốc bị xóa vẫn giữ nhật ký)
  name text not null check (length(name) between 1 and 120),
  qty numeric(5,2) not null default 1 check (qty > 0 and qty <= 50),
  kcal numeric(6,1) check (kcal >= 0 and kcal <= 10000),
  protein_g numeric(5,1) check (protein_g >= 0),
  carb_g numeric(5,1) check (carb_g >= 0),
  fat_g numeric(5,1) check (fat_g >= 0),
  photo_path text,
  created_at timestamptz not null default now()
);
create index if not exists meal_extras_client_date_idx on public.meal_extras (client_id, check_date);
alter table public.meal_extras enable row level security;
drop policy if exists meal_extras_rw on public.meal_extras;
create policy meal_extras_rw on public.meal_extras for all to authenticated
  using (private.can_access(client_id)) with check (private.can_access(client_id));

grant select, insert, update, delete on public.recipes to authenticated;
grant select, insert, update, delete on public.meal_extras to authenticated;

select (select count(*) from pg_policies where tablename in ('recipes','meal_extras')) as n_policies;
