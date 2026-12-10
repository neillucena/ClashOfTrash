-- Clash of Trash: Supabase schema. Run this in Supabase > SQL Editor.
-- Accounts themselves (email + password) are handled by Supabase Auth (auth.users).

create table if not exists public.saves (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  username   text,
  gold       integer     not null default 2000 check (gold >= 0),
  inv        jsonb       not null default '{}'::jsonb,  -- { "<building id>": count } bought, not placed
  placed     jsonb       not null default '[]'::jsonb,  -- [ { "id": "...", "x": 0, "y": 0 } ]
  updated_at timestamptz not null default now()
);

-- Second currency (produced by Farms). Safe to run on an existing table.
alter table public.saves add column if not exists grains integer not null default 0 check (grains >= 0);

-- Row Level Security: each player can only touch their own save.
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

-- Keep updated_at fresh on every write.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists saves_touch on public.saves;
create trigger saves_touch before update on public.saves
  for each row execute function public.touch_updated_at();

-- Optional: create an empty save row automatically when someone signs up.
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

-- ===================== Global chat + friends (run this too) =====================

-- Public profiles so players can find each other by username.
create table if not exists public.profiles (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 1 and 32)
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

-- Backfill from existing saves (duplicates are skipped).
insert into public.profiles (user_id, username)
  select user_id, username from public.saves where username is not null and username <> ''
  on conflict do nothing;

alter table public.profiles enable row level security;
drop policy if exists "profiles_read" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_read" on public.profiles for select to authenticated using (true);
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (auth.uid() = user_id);
create policy "profiles_update_own" on public.profiles for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Global chat messages: everyone logged in can read, you can only post as yourself.
create table if not exists public.messages (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  username   text not null,
  body       text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists messages_created_at on public.messages (created_at desc);

alter table public.messages enable row level security;
drop policy if exists "messages_read" on public.messages;
drop policy if exists "messages_insert_own" on public.messages;
create policy "messages_read" on public.messages for select to authenticated using (true);
create policy "messages_insert_own" on public.messages for insert to authenticated with check (auth.uid() = user_id);

-- Friend requests (status 'accepted' = they are friends).
create table if not exists public.friend_requests (
  id         bigint generated always as identity primary key,
  from_user  uuid not null references auth.users (id) on delete cascade,
  to_user    uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (from_user <> to_user),
  unique (from_user, to_user)
);

alter table public.friend_requests enable row level security;
drop policy if exists "fr_read" on public.friend_requests;
drop policy if exists "fr_insert" on public.friend_requests;
drop policy if exists "fr_accept" on public.friend_requests;
drop policy if exists "fr_delete" on public.friend_requests;
create policy "fr_read" on public.friend_requests for select to authenticated
  using (auth.uid() in (from_user, to_user));
create policy "fr_insert" on public.friend_requests for insert to authenticated
  with check (auth.uid() = from_user and status = 'pending');
create policy "fr_accept" on public.friend_requests for update to authenticated
  using (auth.uid() = to_user) with check (auth.uid() = to_user and status = 'accepted');
create policy "fr_delete" on public.friend_requests for delete to authenticated
  using (auth.uid() in (from_user, to_user));

-- Live updates for the chat (ignore the error if it is already added).
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

-- New accounts also get a profile.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.saves (user_id, username)
  values (new.id, new.raw_user_meta_data ->> 'username')
  on conflict (user_id) do nothing;
  if coalesce(new.raw_user_meta_data ->> 'username', '') <> '' then
    insert into public.profiles (user_id, username)
    values (new.id, left(new.raw_user_meta_data ->> 'username', 32))
    on conflict do nothing;
  end if;
  return new;
end $$;

-- ===================== Battles (run this too) =====================
-- Lets a player see ONE random other player's base layout (buildings only, nothing else).
create or replace function public.find_opponent()
returns table (user_id uuid, username text, placed jsonb)
language sql security definer set search_path = public as $$
  select s.user_id, coalesce(nullif(s.username, ''), 'Player') as username, s.placed
  from public.saves s
  where s.user_id <> auth.uid() and jsonb_array_length(s.placed) > 1
  order by random()
  limit 1;
$$;
revoke all on function public.find_opponent() from public;
grant execute on function public.find_opponent() to authenticated;
