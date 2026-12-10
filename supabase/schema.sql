-- Clash of Trash: Supabase schema. Paste the whole file into Supabase > SQL Editor and run it.
-- Safe to run again on an existing project: every statement is idempotent.
-- Accounts themselves (email + password) are handled by Supabase Auth (auth.users).
--
-- Performance notes
--   * Policies use (select auth.uid()) so Postgres evaluates it once per query, not once per row
--     (Supabase's "auth_rls_initplan" advisor).
--   * Foreign keys used in filters have indexes.
--   * Chat usernames are set by the database, so players cannot post under someone else's name.

-- ===================== Saves =====================

create table if not exists public.saves (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  username   text,
  gold       integer     not null default 2000 check (gold >= 0),
  inv        jsonb       not null default '{}'::jsonb,  -- { "<building id>": count } bought, not placed (+ _xp, _army, _trees...)
  placed     jsonb       not null default '[]'::jsonb,  -- [ { "id": "...", "x": 0, "y": 0 } ]
  updated_at timestamptz not null default now()
);

-- Second currency (produced by Farms).
alter table public.saves add column if not exists grains integer not null default 0 check (grains >= 0);

-- Ranking trophies (earned from battle stars).
alter table public.saves add column if not exists trophies integer not null default 0 check (trophies >= 0);
create index if not exists saves_trophies on public.saves (trophies);

-- Counts how often an admin has deleted this player's game data (admin_reset_player below). A game that was
-- already open still carries the old number, so its saves are refused and cannot bring the old village back.
alter table public.saves add column if not exists epoch integer not null default 0;

create or replace function public.saves_refuse_stale()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.epoch < old.epoch then
    raise exception 'save was reset' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists saves_refuse_stale on public.saves;
create trigger saves_refuse_stale before update on public.saves
  for each row execute function public.saves_refuse_stale();

-- Battle matchmaking looks at recently active bases.
create index if not exists saves_updated_at on public.saves (updated_at desc);

alter table public.saves enable row level security;

drop policy if exists "saves_select_own" on public.saves;
drop policy if exists "saves_insert_own" on public.saves;
drop policy if exists "saves_update_own" on public.saves;
drop policy if exists "saves_delete_own" on public.saves;

create policy "saves_select_own" on public.saves
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "saves_insert_own" on public.saves
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "saves_update_own" on public.saves
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "saves_delete_own" on public.saves
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Keep updated_at fresh on every write (the game uses it to catch up offline Farm production).
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists saves_touch on public.saves;
create trigger saves_touch before update on public.saves
  for each row execute function public.touch_updated_at();

-- ===================== Profiles (public usernames) =====================

create table if not exists public.profiles (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 1 and 32)
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

-- Backfill from existing saves (duplicates are skipped).
insert into public.profiles (user_id, username)
  select user_id, left(username, 32) from public.saves where username is not null and username <> ''
  on conflict do nothing;

alter table public.profiles enable row level security;
drop policy if exists "profiles_read" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_read" on public.profiles for select to authenticated using (true);
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "profiles_update_own" on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ===================== Global chat =====================

create table if not exists public.messages (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  username   text not null,
  body       text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists messages_created_at on public.messages (created_at desc);
create index if not exists messages_user_created on public.messages (user_id, created_at desc);

alter table public.messages enable row level security;
drop policy if exists "messages_read" on public.messages;
drop policy if exists "messages_insert_own" on public.messages;
create policy "messages_read" on public.messages for select to authenticated using (true);
create policy "messages_insert_own" on public.messages for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- The database decides who wrote a message and enforces 1 message per second per player.
create or replace function public.messages_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  last_at timestamptz;
  official text;
begin
  new.user_id := auth.uid();
  new.created_at := now();
  new.body := btrim(new.body);
  select p.username into official from public.profiles p where p.user_id = new.user_id;
  new.username := left(coalesce(nullif(official, ''), nullif(btrim(new.username), ''), 'Player'), 32);
  select m.created_at into last_at from public.messages m
    where m.user_id = new.user_id order by m.created_at desc limit 1;
  if last_at is not null and now() - last_at < interval '1 second' then
    raise exception 'Slow down: one message per second' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists messages_before_insert on public.messages;
create trigger messages_before_insert before insert on public.messages
  for each row execute function public.messages_before_insert();

-- Old chat is never shown again (players only see messages sent while they are online),
-- so it can be deleted. Call this from pg_cron (see the bottom of the file) or by hand.
create or replace function public.prune_messages(keep interval default interval '3 days')
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.messages where created_at < now() - keep;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.prune_messages(interval) from public, anon, authenticated;

-- ===================== Friends =====================

create table if not exists public.friend_requests (
  id         bigint generated always as identity primary key,
  from_user  uuid not null references auth.users (id) on delete cascade,
  to_user    uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (from_user <> to_user),
  unique (from_user, to_user)
);
create index if not exists friend_requests_to_user on public.friend_requests (to_user);
-- (from_user, to_user) is already indexed by the unique constraint.

alter table public.friend_requests enable row level security;
drop policy if exists "fr_read" on public.friend_requests;
drop policy if exists "fr_insert" on public.friend_requests;
drop policy if exists "fr_accept" on public.friend_requests;
drop policy if exists "fr_delete" on public.friend_requests;
create policy "fr_read" on public.friend_requests for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));
create policy "fr_insert" on public.friend_requests for insert to authenticated
  with check ((select auth.uid()) = from_user and status = 'pending');
create policy "fr_accept" on public.friend_requests for update to authenticated
  using ((select auth.uid()) = to_user) with check ((select auth.uid()) = to_user and status = 'accepted');
create policy "fr_delete" on public.friend_requests for delete to authenticated
  using ((select auth.uid()) in (from_user, to_user));

-- ===================== Visiting a friend =====================
-- The "View" button in the Friends list. Players can normally read only their own save, so this function
-- hands out ONE thing, the building layout, and only to an accepted friend. No gold, grains or army.
create or replace function public.view_friend_base(friend uuid)
returns table (username text, placed jsonb)
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(s.username, ''), 'Player'), s.placed
    from public.saves s
   where s.user_id = friend
     and exists (
       select 1 from public.friend_requests f
        where f.status = 'accepted'
          and ((f.from_user = auth.uid() and f.to_user = friend)
            or (f.to_user = auth.uid() and f.from_user = friend))
     );
$$;
revoke all on function public.view_friend_base(uuid) from public, anon;
grant execute on function public.view_friend_base(uuid) to authenticated;

-- ===================== Realtime =====================
-- Chat messages and friend requests arrive live (friend requests used to be polled every 20 s).

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.friend_requests;
exception when duplicate_object then null; end $$;

-- ===================== New accounts =====================

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===================== Battles =====================
-- Maps trophies to rank 1-10 (Thatch <2000, Root 2000, Scrap 3000, ..., Crown 10000+).
create or replace function public.rank_of(t integer)
returns integer language sql immutable set search_path = '' as $$
  select least(10, greatest(1, floor(greatest(0, coalesce(t, 0)) / 1000.0)::integer))
$$;
create index if not exists saves_rank_updated on public.saves (public.rank_of(trophies), updated_at desc);

-- Lets a player see ONE random other player's base layout plus how much gold, grains and trophies they hold
-- (the attacker can loot up to half of it; see BATTLE_LOOT_SHARE in public/game.js). Nothing else is exposed.
-- Prefers opponents in the same rank first (active in the last 30 days, then any), then falls back to any rank.
drop function if exists public.find_opponent();
drop function if exists public.find_opponent(integer);
create or replace function public.find_opponent(my_trophies integer default 0)
returns table (user_id uuid, username text, placed jsonb, gold integer, grains integer, trophies integer)
language sql stable security definer set search_path = '' as $$
  (
    select s.user_id, coalesce(nullif(s.username, ''), 'Player'), s.placed, s.gold, s.grains, s.trophies
    from public.saves s
    where s.updated_at > now() - interval '30 days'
      and s.user_id <> auth.uid()
      and jsonb_array_length(s.placed) > 1
      and public.rank_of(s.trophies) = public.rank_of(my_trophies)
    order by random()
    limit 1
  )
  union all
  (
    select s.user_id, coalesce(nullif(s.username, ''), 'Player'), s.placed, s.gold, s.grains, s.trophies
    from public.saves s
    where s.user_id <> auth.uid()
      and jsonb_array_length(s.placed) > 1
      and public.rank_of(s.trophies) = public.rank_of(my_trophies)
    order by random()
    limit 1
  )
  union all
  (
    select s.user_id, coalesce(nullif(s.username, ''), 'Player'), s.placed, s.gold, s.grains, s.trophies
    from public.saves s
    where s.updated_at > now() - interval '30 days'
      and s.user_id <> auth.uid()
      and jsonb_array_length(s.placed) > 1
    order by random()
    limit 1
  )
  union all
  (
    select s.user_id, coalesce(nullif(s.username, ''), 'Player'), s.placed, s.gold, s.grains, s.trophies
    from public.saves s
    where s.user_id <> auth.uid()
      and jsonb_array_length(s.placed) > 1
    order by random()
    limit 1
  )
  limit 1;
$$;
revoke all on function public.find_opponent(integer) from public, anon;
grant execute on function public.find_opponent(integer) to authenticated;

-- ===================== Battle history (attacks & defenses) =====================
create table if not exists public.battle_logs (
  id                bigint generated always as identity primary key,
  attacker_id       uuid not null references auth.users (id) on delete cascade,
  attacker_name     text not null default 'Player',
  attacker_trophies integer not null default 0,
  defender_id       uuid references auth.users (id) on delete cascade,
  defender_name     text not null default 'Player',
  defender_trophies integer not null default 0,
  is_bot            boolean not null default false,
  stars             smallint not null check (stars between 0 and 3),
  pct               smallint not null check (pct between 0 and 100),
  gold_looted       integer not null default 0,
  grains_looted     integer not null default 0,
  trophy_delta      integer not null default 0,
  events            jsonb not null default '[]'::jsonb,
  defender_placed   jsonb not null default '[]'::jsonb,
  created_at        timestamptz not null default now()
);
alter table public.battle_logs add column if not exists events jsonb not null default '[]'::jsonb;
alter table public.battle_logs add column if not exists defender_placed jsonb not null default '[]'::jsonb;
create index if not exists battle_logs_attacker on public.battle_logs (attacker_id, created_at desc);
create index if not exists battle_logs_defender on public.battle_logs (defender_id, created_at desc);

alter table public.battle_logs enable row level security;
drop policy if exists "battle_logs_read_own" on public.battle_logs;
create policy "battle_logs_read_own" on public.battle_logs for select to authenticated
  using ((select auth.uid()) in (attacker_id, defender_id));

drop function if exists public.record_battle(uuid, text, integer, integer, boolean, integer, integer, integer, integer, integer);
create or replace function public.record_battle(
  defender_id uuid,
  defender_name text,
  defender_trophies integer,
  attacker_trophies integer,
  is_bot boolean,
  stars integer,
  pct integer,
  gold_looted integer,
  grains_looted integer,
  trophy_delta integer,
  events jsonb default '[]'::jsonb,
  defender_placed jsonb default '[]'::jsonb
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  aname text;
begin
  if auth.uid() is null then return; end if;
  select coalesce(nullif(p.username, ''), 'Player') into aname
    from public.profiles p where p.user_id = auth.uid();
  insert into public.battle_logs (
    attacker_id, attacker_name, attacker_trophies,
    defender_id, defender_name, defender_trophies,
    is_bot, stars, pct, gold_looted, grains_looted, trophy_delta,
    events, defender_placed
  ) values (
    auth.uid(), coalesce(aname, 'Player'), greatest(0, coalesce(attacker_trophies, 0)),
    case when is_bot then null else defender_id end,
    left(coalesce(nullif(btrim(defender_name), ''), 'Player'), 40),
    greatest(0, coalesce(defender_trophies, 0)),
    coalesce(is_bot, false),
    least(3, greatest(0, coalesce(stars, 0))),
    least(100, greatest(0, coalesce(pct, 0))),
    greatest(0, coalesce(gold_looted, 0)),
    greatest(0, coalesce(grains_looted, 0)),
    coalesce(trophy_delta, 0),
    case when jsonb_typeof(events) = 'array' then events else '[]'::jsonb end,
    case when jsonb_typeof(defender_placed) = 'array' then defender_placed else '[]'::jsonb end
  );
end $$;
revoke all on function public.record_battle(uuid, text, integer, integer, boolean, integer, integer, integer, integer, integer, jsonb, jsonb) from public, anon;
grant execute on function public.record_battle(uuid, text, integer, integer, boolean, integer, integer, integer, integer, integer, jsonb, jsonb) to authenticated;

drop function if exists public.get_battle_history(integer);
create or replace function public.get_battle_history(lim integer default 30)
returns table (
  id bigint,
  kind text,
  opponent_name text,
  opponent_trophies integer,
  is_bot boolean,
  stars smallint,
  pct smallint,
  gold_looted integer,
  grains_looted integer,
  trophy_delta integer,
  events jsonb,
  defender_placed jsonb,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select b.id,
         case when b.attacker_id = auth.uid() then 'attack' else 'defense' end as kind,
         case when b.attacker_id = auth.uid() then b.defender_name else b.attacker_name end as opponent_name,
         case when b.attacker_id = auth.uid() then b.defender_trophies else b.attacker_trophies end as opponent_trophies,
         b.is_bot,
         b.stars,
         b.pct,
         b.gold_looted,
         b.grains_looted,
         case when b.attacker_id = auth.uid() then b.trophy_delta else -b.trophy_delta end as trophy_delta,
         b.events,
         b.defender_placed,
         b.created_at
    from public.battle_logs b
   where b.attacker_id = auth.uid() or b.defender_id = auth.uid()
   order by b.created_at desc
   limit least(50, greatest(1, coalesce(lim, 30)));
$$;
revoke all on function public.get_battle_history(integer) from public, anon;
grant execute on function public.get_battle_history(integer) to authenticated;

-- ===================== Admin panel =====================
-- The admin page (/admin) does not use a service key. Instead it calls the SECURITY DEFINER
-- functions below with the admin's own login; each one checks public.is_admin() first.
--
-- Make yourself an admin once (replace the email with the one you sign up with):
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'you@example.com'
--   on conflict do nothing;
--
-- The /admin page prints the exact statement with your user id if you are not an admin yet.

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admins enable row level security;
-- No policies on purpose: only the SECURITY DEFINER functions below (and the service role) can read it.

create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = uid);
$$;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

create table if not exists public.announcements (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users (id) on delete set null,
  username   text not null default 'Admin',
  body       text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists announcements_created_at on public.announcements (created_at desc);

alter table public.announcements enable row level security;
drop policy if exists "announcements_read" on public.announcements;
create policy "announcements_read" on public.announcements for select to authenticated using (true);
-- No insert/update/delete policies: announcements can only be posted through admin_announce().

do $$ begin
  alter publication supabase_realtime add table public.announcements;
exception when duplicate_object then null; end $$;

-- Every player, newest activity first. search is matched against the chief name.
create or replace function public.admin_list_players(search text default '')
returns table (user_id uuid, username text, gold integer, grains integer, buildings integer, army integer, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Admins only' using errcode = 'P0001';
  end if;
  return query
    select s.user_id,
           coalesce(nullif(s.username, ''), 'Player'),
           s.gold,
           s.grains,
           coalesce(case when jsonb_typeof(s.placed) = 'array' then jsonb_array_length(s.placed) else 0 end, 0),
           coalesce(case when jsonb_typeof(s.inv -> '_army') = 'array' then jsonb_array_length(s.inv -> '_army') else 0 end, 0),
           s.updated_at
      from public.saves s
     where coalesce(search, '') = '' or coalesce(s.username, '') ilike '%' || search || '%'
     order by s.updated_at desc
     limit 300;
end $$;
revoke all on function public.admin_list_players(text) from public, anon;
grant execute on function public.admin_list_players(text) to authenticated;

-- Add (or remove, with negative numbers) gold and grains for one player.
create or replace function public.admin_grant(target uuid, add_gold integer default 0, add_grains integer default 0)
returns table (user_id uuid, username text, gold integer, grains integer, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Admins only' using errcode = 'P0001';
  end if;
  if target is null then
    raise exception 'Pick a player first' using errcode = 'P0001';
  end if;
  update public.saves s
     set gold   = greatest(0, s.gold   + coalesce(add_gold, 0)),
         grains = greatest(0, s.grains + coalesce(add_grains, 0))
   where s.user_id = target;
  if not found then
    raise exception 'No such player' using errcode = 'P0001';
  end if;
  return query
    select s.user_id, coalesce(nullif(s.username, ''), 'Player'), s.gold, s.grains, s.updated_at
      from public.saves s where s.user_id = target;
end $$;
revoke all on function public.admin_grant(uuid, integer, integer) from public, anon;
grant execute on function public.admin_grant(uuid, integer, integer) to authenticated;

-- Delete one player's game data: village, gold, grains, troops, XP, items and trees. The account, chief name
-- and friends stay. The empty row makes the game start a fresh village at the player's next load. No undo.
create or replace function public.admin_reset_player(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Admins only' using errcode = 'P0001';
  end if;
  update public.saves s
     set gold = default, grains = default, trophies = default, inv = default, placed = default, epoch = s.epoch + 1
   where s.user_id = target;
  if not found then
    raise exception 'No such player' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public.admin_reset_player(uuid) from public, anon;
grant execute on function public.admin_reset_player(uuid) to authenticated;

-- Permanently delete one player's account (auth.users + cascading saves, profile, messages, friends, guild membership). No undo.
create or replace function public.admin_delete_account(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  gid bigint;
  was_leader boolean;
  heir uuid;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Admins only' using errcode = 'P0001';
  end if;
  if target is null then
    raise exception 'Pick a player first' using errcode = 'P0001';
  end if;
  if target = auth.uid() then
    raise exception 'You cannot delete your own account' using errcode = 'P0001';
  end if;
  -- Cleanly hand off or remove their guild before cascading deletes.
  delete from public.guild_members m where m.user_id = target
    returning m.guild_id, m.role = 'leader' into gid, was_leader;
  if gid is not null then
    select m.user_id into heir from public.guild_members m where m.guild_id = gid order by m.joined_at limit 1;
    if heir is null then
      delete from public.guilds g where g.id = gid;
    elsif was_leader then
      update public.guild_members m set role = 'leader' where m.user_id = heir;
      update public.guilds g set leader = heir where g.id = gid;
    end if;
  end if;
  delete from auth.users where id = target;
  if not found then
    raise exception 'No such account' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public.admin_delete_account(uuid) from public, anon;
grant execute on function public.admin_delete_account(uuid) to authenticated;

-- Post a message that every online player sees in-game.
create or replace function public.admin_announce(message text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  msg text := btrim(coalesce(message, ''));
  uname text;
  new_id bigint;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Admins only' using errcode = 'P0001';
  end if;
  if msg = '' then
    raise exception 'Write a message first' using errcode = 'P0001';
  end if;
  select coalesce(nullif(p.username, ''), 'Admin') into uname
    from public.profiles p where p.user_id = auth.uid();
  insert into public.announcements (user_id, username, body)
  values (auth.uid(), coalesce(uname, 'Admin'), left(msg, 500))
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.admin_announce(text) from public, anon;
grant execute on function public.admin_announce(text) to authenticated;

-- ===================== Guilds =====================
-- A player can create or join a guild once their Guild Hall is repaired (and finished building).
-- Every write goes through the functions below, so the rules (Guild Hall needed, one guild per player,
-- MAX 30 members, unique names) are enforced by the database, not the browser.

create table if not exists public.guilds (
  id         bigint generated always as identity primary key,
  name       text not null check (char_length(name) between 3 and 24),
  leader     uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists guilds_name_lower on public.guilds (lower(name));

create table if not exists public.guild_members (
  user_id   uuid primary key references auth.users (id) on delete cascade, -- one guild per player
  guild_id  bigint not null references public.guilds (id) on delete cascade,
  role      text not null default 'member' check (role in ('leader', 'member')),
  joined_at timestamptz not null default now()
);
create index if not exists guild_members_guild on public.guild_members (guild_id, joined_at);

alter table public.guilds enable row level security;
alter table public.guild_members enable row level security;
drop policy if exists "guilds_read" on public.guilds;
drop policy if exists "guild_members_read" on public.guild_members;
create policy "guilds_read" on public.guilds for select to authenticated using (true);
create policy "guild_members_read" on public.guild_members for select to authenticated using (true);
-- No insert/update/delete policies: only the functions below change guilds.

-- True when this player's saved village has a repaired Guild Hall that has finished building.
create or replace function public.has_guild_hall(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.saves s, jsonb_array_elements(s.placed) e
     where s.user_id = uid
       and e ->> 'id' = 'isometricroomtileset (32).png'
       and coalesce(e ->> 'wrecked', '0') in ('0', 'false')
       and coalesce((e ->> 'buildEnd')::numeric, 0) <= extract(epoch from now()) * 1000
  );
$$;
revoke all on function public.has_guild_hall(uuid) from public, anon, authenticated;

create or replace function public.create_guild(guild_name text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  nm text := btrim(regexp_replace(coalesce(guild_name, ''), '\s+', ' ', 'g'));
  gid bigint;
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = 'P0001'; end if;
  if not public.has_guild_hall(auth.uid()) then
    raise exception 'Repair your Guild Hall first' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.guild_members m where m.user_id = auth.uid()) then
    raise exception 'Leave your guild first' using errcode = 'P0001';
  end if;
  if char_length(nm) < 3 or char_length(nm) > 24 then
    raise exception 'Guild names are 3 to 24 characters' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.guilds g where lower(g.name) = lower(nm)) then
    raise exception 'That guild name is taken' using errcode = 'P0001';
  end if;
  insert into public.guilds (name, leader) values (nm, auth.uid()) returning id into gid;
  insert into public.guild_members (user_id, guild_id, role) values (auth.uid(), gid, 'leader');
  return gid;
end $$;
revoke all on function public.create_guild(text) from public, anon;
grant execute on function public.create_guild(text) to authenticated;

create or replace function public.join_guild(gid bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = 'P0001'; end if;
  if not public.has_guild_hall(auth.uid()) then
    raise exception 'Repair your Guild Hall first' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.guild_members m where m.user_id = auth.uid()) then
    raise exception 'Leave your guild first' using errcode = 'P0001';
  end if;
  perform 1 from public.guilds g where g.id = gid for update; -- one join at a time per guild
  if not found then raise exception 'That guild no longer exists' using errcode = 'P0001'; end if;
  if (select count(*) from public.guild_members m where m.guild_id = gid) >= 30 then
    raise exception 'That guild is full (30 members)' using errcode = 'P0001';
  end if;
  insert into public.guild_members (user_id, guild_id) values (auth.uid(), gid);
end $$;
revoke all on function public.join_guild(bigint) from public, anon;
grant execute on function public.join_guild(bigint) to authenticated;

-- Leaving: the oldest remaining member becomes leader; an empty guild is deleted.
create or replace function public.leave_guild()
returns void language plpgsql security definer set search_path = '' as $$
declare
  gid bigint;
  was_leader boolean;
  heir uuid;
begin
  delete from public.guild_members m where m.user_id = auth.uid()
    returning m.guild_id, m.role = 'leader' into gid, was_leader;
  if gid is null then return; end if;
  select m.user_id into heir from public.guild_members m where m.guild_id = gid order by m.joined_at limit 1;
  if heir is null then
    delete from public.guilds g where g.id = gid;
  elsif was_leader then
    update public.guild_members m set role = 'leader' where m.user_id = heir;
    update public.guilds g set leader = heir where g.id = gid;
  end if;
end $$;
revoke all on function public.leave_guild() from public, anon;
grant execute on function public.leave_guild() to authenticated;

-- Guilds to show in the Join list (biggest first), optionally filtered by name.
create or replace function public.list_guilds(search text default '')
returns table (id bigint, name text, members integer, leader_name text)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name,
         (select count(*)::integer from public.guild_members m where m.guild_id = g.id),
         coalesce((select nullif(p.username, '') from public.profiles p where p.user_id = g.leader), 'Player')
    from public.guilds g
   where coalesce(search, '') = '' or g.name ilike '%' || replace(replace(replace(search, '\', '\\'), '%', '\%'), '_', '\_') || '%'
   order by 3 desc, g.created_at
   limit 30;
$$;
revoke all on function public.list_guilds(text) from public, anon;
grant execute on function public.list_guilds(text) to authenticated;

-- The caller's guild and its members (empty when not in a guild).
create or replace function public.my_guild()
returns table (guild_id bigint, guild_name text, user_id uuid, username text, role text)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, m.user_id, coalesce(nullif(p.username, ''), 'Player'), m.role
    from public.guild_members me
    join public.guilds g on g.id = me.guild_id
    join public.guild_members m on m.guild_id = g.id
    left join public.profiles p on p.user_id = m.user_id
   where me.user_id = auth.uid()
   order by m.role = 'leader' desc, m.joined_at;
$$;
revoke all on function public.my_guild() from public, anon;
grant execute on function public.my_guild() to authenticated;

-- ----- Guild chat -----
-- Only members of a guild can read or post its messages. The database sets who wrote a message and which
-- guild it belongs to, needs a finished Guild Hall, and allows 1 message per second per player.
create table if not exists public.guild_messages (
  id         bigint generated always as identity primary key,
  guild_id   bigint not null references public.guilds (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  username   text not null default '',
  body       text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists guild_messages_guild_created on public.guild_messages (guild_id, created_at desc);
create index if not exists guild_messages_user_created on public.guild_messages (user_id, created_at desc);

alter table public.guild_messages enable row level security;
drop policy if exists "guild_messages_read" on public.guild_messages;
drop policy if exists "guild_messages_insert" on public.guild_messages;
create policy "guild_messages_read" on public.guild_messages for select to authenticated
  using (exists (select 1 from public.guild_members m
                  where m.user_id = (select auth.uid()) and m.guild_id = guild_messages.guild_id));
create policy "guild_messages_insert" on public.guild_messages for insert to authenticated
  with check ((select auth.uid()) = user_id);

create or replace function public.guild_messages_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  gid bigint;
  official text;
  last_at timestamptz;
begin
  new.user_id := auth.uid();
  new.created_at := now();
  new.body := btrim(new.body);
  select m.guild_id into gid from public.guild_members m where m.user_id = new.user_id;
  if gid is null then
    raise exception 'Join a guild first' using errcode = 'P0001';
  end if;
  if not public.has_guild_hall(new.user_id) then
    raise exception 'Repair your Guild Hall first' using errcode = 'P0001';
  end if;
  new.guild_id := gid; -- always the sender's own guild
  select p.username into official from public.profiles p where p.user_id = new.user_id;
  new.username := left(coalesce(nullif(official, ''), 'Player'), 32);
  select g.created_at into last_at from public.guild_messages g
    where g.user_id = new.user_id order by g.created_at desc limit 1;
  if last_at is not null and now() - last_at < interval '1 second' then
    raise exception 'Slow down: one message per second' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists guild_messages_before_insert on public.guild_messages;
create trigger guild_messages_before_insert before insert on public.guild_messages
  for each row execute function public.guild_messages_before_insert();

do $$ begin
  alter publication supabase_realtime add table public.guild_messages;
exception when duplicate_object then null; end $$;

-- Guild chat keeps a short history (players see the last 50 messages when they open it).
create or replace function public.prune_guild_messages(keep interval default interval '7 days')
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.guild_messages where created_at < now() - keep;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.prune_guild_messages(interval) from public, anon, authenticated;

-- ===================== Optional: daily chat cleanup =====================
-- Enable the pg_cron extension (Database > Extensions), then run once:
--   select cron.schedule('prune-chat', '17 3 * * *', $$select public.prune_messages()$$);
--   select cron.schedule('prune-guild-chat', '27 3 * * *', $$select public.prune_guild_messages()$$);
