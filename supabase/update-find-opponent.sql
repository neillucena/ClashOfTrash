-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to re-run.
alter table public.saves add column if not exists trophies integer not null default 0 check (trophies >= 0);
create index if not exists saves_trophies on public.saves (trophies);

create or replace function public.rank_of(t integer)
returns integer language sql immutable set search_path = '' as $$
  select least(10, greatest(1, floor(greatest(0, coalesce(t, 0)) / 1000.0)::integer))
$$;
create index if not exists saves_rank_updated on public.saves (public.rank_of(trophies), updated_at desc);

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
