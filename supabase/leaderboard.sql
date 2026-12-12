-- Leaderboard: top players by level (XP), trophies and games won.
-- Run in the Supabase SQL Editor AFTER schema.sql and battle_history_limit.sql. Safe to run again.

-- battle_logs only keeps the newest 5 attacks per player, so wins get their own running counter.
-- A win is an attack that earned at least 1 star.
do $$
begin
  if to_regclass('public.player_wins') is null then
    create table public.player_wins (
      user_id uuid primary key references auth.users(id) on delete cascade,
      wins    int not null default 0
    );
    -- start with the wins still in the battle history
    insert into public.player_wins (user_id, wins)
      select b.attacker_id, count(*) from public.battle_logs b
       where b.stars >= 1 and b.attacker_id is not null
       group by b.attacker_id;
  end if;
end $$;

alter table public.player_wins enable row level security;
revoke all on public.player_wins from anon, authenticated; -- only the functions below touch it

create or replace function public.count_win() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.stars >= 1 and new.attacker_id is not null then
    insert into public.player_wins as w (user_id, wins) values (new.attacker_id, 1)
    on conflict (user_id) do update set wins = w.wins + 1;
  end if;
  return new;
end $$;

drop trigger if exists count_win on public.battle_logs;
create trigger count_win after insert on public.battle_logs
  for each row execute function public.count_win();

-- Top 50 of one category ('level', 'trophies' or 'wins'), plus the caller's own row if lower down.
create or replace function public.get_leaderboard(category text)
returns table (place bigint, username text, value numeric, is_me boolean)
language sql stable security definer set search_path = public as $$
  with scores as (
    select s.user_id,
      coalesce(nullif(s.username, ''), 'Player') as uname,
      case category
        when 'level' then case when jsonb_typeof(s.inv->'_xp') = 'number' then (s.inv->>'_xp')::numeric else 0 end
        when 'trophies' then case when jsonb_typeof(s.inv->'_trophies') = 'number' then (s.inv->>'_trophies')::numeric else 0 end
        else coalesce(w.wins, 0)::numeric
      end as score
    from public.saves s
    left join public.player_wins w on w.user_id = s.user_id
    where not coalesce(public.is_admin(s.user_id), false) -- admins stay hidden
  ), ranked as (
    select row_number() over (order by c.score desc, c.uname, c.user_id) as pos, c.* from scores c
  )
  select r.pos, r.uname, r.score, r.user_id = auth.uid()
  from ranked r
  where r.pos <= 50 or r.user_id = auth.uid()
  order by r.pos
$$;

revoke all on function public.get_leaderboard(text) from public, anon;
grant execute on function public.get_leaderboard(text) to authenticated;
