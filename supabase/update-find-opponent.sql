-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to re-run.
drop function if exists public.find_opponent();
create or replace function public.find_opponent()
returns table (user_id uuid, username text, placed jsonb, gold integer, grains integer)
language sql stable security definer set search_path = '' as $$
  (
    select s.user_id, coalesce(nullif(s.username, ''), 'Player'), s.placed, s.gold, s.grains
    from public.saves s
    where s.updated_at > now() - interval '30 days'
      and s.user_id <> auth.uid()
      and jsonb_array_length(s.placed) > 1
    order by random()
    limit 1
  )
  union all
  (
    select s.user_id, coalesce(nullif(s.username, ''), 'Player'), s.placed, s.gold, s.grains
    from public.saves s
    where s.user_id <> auth.uid()
      and jsonb_array_length(s.placed) > 1
    order by random()
    limit 1
  )
  limit 1;
$$;
revoke all on function public.find_opponent() from public, anon;
grant execute on function public.find_opponent() to authenticated;
