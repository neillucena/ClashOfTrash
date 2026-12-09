-- Clash of Trash: Supabase schema. Run this in Supabase > SQL Editor.
-- Safe to run more than once. Accounts (email + password) live in Supabase Auth (auth.users).

-- 1. Table: one save row per user (gold, bought-but-unplaced buildings, placed buildings)
create table if not exists public.saves (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  username   text,
  gold       integer     not null default 2000 check (gold >= 0),
  inv        jsonb       not null default '{}'::jsonb,  -- { "<building id>": count } bought, not placed
  placed     jsonb       not null default '[]'::jsonb,  -- [ { "id": "...", "x": 0, "y": 0 } ]
  updated_at timestamptz not null default now()
);

-- 2. Security: each player can only read and write their own row
alter table public.saves enable row level security;

drop policy if exists "saves_select_own" on public.saves;
drop policy if exists "saves_insert_own" on public.saves;
drop policy if exists "saves_update_own" on public.saves;
drop policy if exists "saves_delete_own" on public.saves;

create policy "saves_select_own" on public.saves
  for select to authenticated using (auth.uid() = user_id);
create policy "saves_insert_own" on public.saves
  for insert to authenticated with check (auth.uid() = user_id);
create policy "saves_update_own" on public.saves
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "saves_delete_own" on public.saves
  for delete to authenticated using (auth.uid() = user_id);

-- 3. Keep updated_at fresh on every write
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists saves_touch on public.saves;
create trigger saves_touch before update on public.saves
  for each row execute function public.touch_updated_at();

-- 4. Create an empty save row automatically when someone signs up
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.saves (user_id, username)
  values (new.id, new.raw_user_meta_data ->> 'username')
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5. Backfill: add a save row for accounts created before the trigger existed
insert into public.saves (user_id, username)
select u.id, u.raw_user_meta_data ->> 'username'
from auth.users u
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------
-- Admin view: every user's gold and buildings (run separately in the SQL Editor)
-- ---------------------------------------------------------------
-- select
--   s.username,
--   u.email,
--   s.gold,
--   jsonb_array_length(s.placed) as buildings_placed,
--   s.inv   as buildings_in_storage,
--   s.placed as building_positions,
--   s.updated_at
-- from public.saves s
-- join auth.users u on u.id = s.user_id
-- order by s.updated_at desc;

-- ---------------------------------------------------------------
-- Reset one account back to a fresh world (replace the username)
-- ---------------------------------------------------------------
-- update public.saves
-- set placed = '[]'::jsonb, inv = '{}'::jsonb, gold = 2000
-- where username = 'SECOND_ACCOUNT_USERNAME';
