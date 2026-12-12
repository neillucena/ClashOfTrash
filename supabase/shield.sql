-- Protection shields: lets an attacker ask whether a player is shielded, without reading their save.
-- Run once in the Supabase SQL Editor.
create or replace function public.is_shielded(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (s.inv->>'_shield')::numeric > extract(epoch from now()) * 1000
       from public.saves s where s.user_id = uid),
    false);
$$;

revoke all on function public.is_shielded(uuid) from public, anon;
grant execute on function public.is_shielded(uuid) to authenticated;
