-- Guild troop requests and donations.
-- Run in the Supabase SQL Editor AFTER the Guilds section of schema.sql (it uses public.my_guild()).
-- Safe to run again.

create table if not exists public.guild_troop_requests (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  guild_id   text not null,
  username   text not null,
  filled     int not null default 0,        -- population already in this player's guild reserve
  open       boolean not null default true,
  updated_at timestamptz not null default now()
);

-- One row per donated troop that has not been used in battle yet.
create table if not exists public.guild_reserve (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  unit       text not null,
  space      int not null,
  donor_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists guild_reserve_user on public.guild_reserve (user_id);

-- How much population this player's Guild Hall holds (10 at level 1, 15 at level 2; troopCapacity in game-config.js).
alter table public.guild_troop_requests add column if not exists capacity int not null default 10;

-- When the player last asked for troops. A request stays open for 5 minutes.
alter table public.guild_troop_requests add column if not exists last_request_at timestamptz;
-- When it ended early (cancelled or filled); null if it is still open or simply ran out.
alter table public.guild_troop_requests add column if not exists closed_at timestamptz;

-- Seconds the player still has to wait before they can request troops again (0 = they can ask now).
-- The 5-minute cooldown starts when the request ends: cancelled, filled, or after its 5 minutes.
create or replace function public.guild_request_cooldown() returns int
language sql stable security definer set search_path = public as $$
  select coalesce((
    select greatest(0, ceil(extract(epoch from (least(q.last_request_at + interval '5 minutes', q.closed_at) + interval '5 minutes' - now()))))::int
    from public.guild_troop_requests q where q.user_id = auth.uid()
  ), 0)
$$;

alter table public.guild_troop_requests enable row level security;
alter table public.guild_reserve enable row level security;

drop policy if exists "troop requests: guild members read" on public.guild_troop_requests;
create policy "troop requests: guild members read" on public.guild_troop_requests
  for select to authenticated
  using (user_id = (select auth.uid())
         or guild_id = (select g.guild_id::text from public.my_guild() g limit 1));

drop policy if exists "guild reserve: owner reads" on public.guild_reserve;
create policy "guild reserve: owner reads" on public.guild_reserve
  for select to authenticated using (user_id = (select auth.uid()));

-- All writes go through the functions below.
revoke all on public.guild_troop_requests, public.guild_reserve from anon, authenticated;
grant select on public.guild_troop_requests, public.guild_reserve to authenticated;

-- Population per troop. Keep in step with TRAIN in server.js.
create or replace function public.guild_troop_space(p_unit text) returns int
language sql immutable as $$
  select case p_unit
    when 'peasantGold' then 1 when 'swordsMan' then 1 when 'arcer' then 1
    when 'pikeman' then 2 when 'fastFreddy' then 1 when 'mage' then 3
    when 'witch' then 4 when 'frozenFranky' then 10 when 'horseMan' then 3
    when 'invincible' then 5 when 'sagebloom' then 10
  end
$$;

drop function if exists public.request_guild_troops();
create or replace function public.request_guild_troops(p_capacity int default 10) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  gid text;
  uname text;
  used int;
  cap int := least(greatest(coalesce(p_capacity, 10), 10), 15); -- never below 10 or above the highest Guild Hall level's capacity
begin
  select g.guild_id::text, g.username::text into gid, uname from public.my_guild() g where g.user_id = uid;
  if gid is null then raise exception 'Join a guild first'; end if;
  if public.guild_request_cooldown() > 0 then
    raise exception 'You can request troops again in % s', public.guild_request_cooldown();
  end if;
  select coalesce(sum(r.space), 0) into used from public.guild_reserve r where r.user_id = uid;
  if used >= cap then raise exception 'Your guild troops are already full'; end if;
  insert into public.guild_troop_requests (user_id, guild_id, username, filled, capacity, open, updated_at, last_request_at)
  values (uid, gid, uname, used, cap, true, now(), now())
  on conflict (user_id) do update
    set guild_id = excluded.guild_id, username = excluded.username,
        filled = excluded.filled, capacity = excluded.capacity, open = true, updated_at = now(), last_request_at = now(), closed_at = null;
end $$;

create or replace function public.cancel_guild_request() returns void
language sql security definer set search_path = public as $$
  update public.guild_troop_requests
    set open = false, updated_at = now(), closed_at = least(now(), last_request_at + interval '5 minutes')
    where user_id = auth.uid() and open
$$;

-- The requests still running in my guild, with the seconds each has left (the server's clock, not the phone's).
create or replace function public.guild_open_requests()
returns table (user_id uuid, username text, filled int, capacity int, seconds_left int)
language sql stable security definer set search_path = public as $$
  select q.user_id, q.username, q.filled, q.capacity,
    ceil(extract(epoch from (q.last_request_at + interval '5 minutes' - now())))::int
  from public.guild_troop_requests q
  where q.open and q.last_request_at > now() - interval '5 minutes'
    and q.guild_id = (select g.guild_id::text from public.my_guild() g where g.user_id = auth.uid() limit 1)
    and exists (select 1 from public.my_guild() g where g.user_id = q.user_id)
  order by q.updated_at
$$;

-- Give one troop to a guild member who is asking. Limit: the capacity stored on their request (10 or 15 population).
create or replace function public.donate_guild_troop(target uuid, p_unit text) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  sp int := public.guild_troop_space(p_unit);
  gid text;
  uname text;
  used int;
  cap int;
begin
  if uid is null then raise exception 'Log in first'; end if;
  if target = uid then raise exception 'You cannot donate to yourself'; end if;
  if sp is null then raise exception 'That troop cannot be donated'; end if;
  select g.guild_id::text, g.username::text into gid, uname from public.my_guild() g where g.user_id = uid;
  if gid is null then raise exception 'Join a guild first'; end if;
  if not exists (select 1 from public.my_guild() g where g.user_id = target) then
    raise exception 'That player is not in your guild';
  end if;
  -- the row lock makes two donors take turns, so the limit cannot be overshot
  select q.capacity into cap from public.guild_troop_requests q
    where q.user_id = target and q.guild_id = gid and q.open and q.last_request_at > now() - interval '5 minutes' for update;
  if not found then raise exception 'That request is closed'; end if;
  select coalesce(sum(r.space), 0) into used from public.guild_reserve r where r.user_id = target;
  if used + sp > cap then raise exception 'Not enough room for that troop'; end if;
  insert into public.guild_reserve (user_id, unit, space, donor_name) values (target, p_unit, sp, uname);
  update public.guild_troop_requests
    set filled = used + sp, open = (used + sp < cap), updated_at = now(),
        closed_at = case when used + sp < cap then null else now() end
    where user_id = target;
end $$;

-- A donated troop was deployed in battle.
create or replace function public.use_guild_troop(troop_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  perform 1 from public.guild_troop_requests q where q.user_id = uid for update;
  delete from public.guild_reserve r where r.id = troop_id and r.user_id = uid;
  if not found then return false; end if;
  update public.guild_troop_requests
    set filled = (select coalesce(sum(r.space), 0) from public.guild_reserve r where r.user_id = uid),
        updated_at = now()
    where user_id = uid;
  return true;
end $$;

-- The troops waiting in a player's Guild Hall, for the attacker's battle (they come out to defend).
create or replace function public.guild_hall_troops(target uuid) returns table (id bigint, unit text)
language sql stable security definer set search_path = public as $$
  select r.id, r.unit from public.guild_reserve r where r.user_id = target order by r.id
$$;

-- Guild Hall defenders that were killed in a battle against this player. Survivors stay in the hall.
create or replace function public.spend_guild_defenders(target uuid, troop_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then raise exception 'Log in first'; end if;
  if target = uid then raise exception 'You cannot attack yourself'; end if;
  if coalesce(array_length(troop_ids, 1), 0) > 15 then raise exception 'Too many troops'; end if;
  perform 1 from public.guild_troop_requests q where q.user_id = target for update;
  delete from public.guild_reserve r where r.user_id = target and r.id = any(troop_ids);
  get diagnostics n = row_count;
  if n > 0 then
    update public.guild_troop_requests
      set filled = (select coalesce(sum(r.space), 0) from public.guild_reserve r where r.user_id = target),
          updated_at = now()
      where user_id = target;
  end if;
  return n;
end $$;

revoke all on function public.request_guild_troops(int), public.cancel_guild_request(), public.guild_request_cooldown(), public.guild_open_requests(),
  public.donate_guild_troop(uuid, text), public.use_guild_troop(bigint),
  public.guild_hall_troops(uuid), public.spend_guild_defenders(uuid, bigint[]) from public, anon;
grant execute on function public.request_guild_troops(int), public.cancel_guild_request(), public.guild_request_cooldown(), public.guild_open_requests(),
  public.donate_guild_troop(uuid, text), public.use_guild_troop(bigint),
  public.guild_hall_troops(uuid), public.spend_guild_defenders(uuid, bigint[]) to authenticated;

-- Live updates in the Guild chat tab.
do $$
begin
  alter publication supabase_realtime add table public.guild_troop_requests;
exception when duplicate_object then null;
end $$;
