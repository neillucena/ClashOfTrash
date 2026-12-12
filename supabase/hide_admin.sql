-- Hide admin accounts from players: no name search, no friend requests, never picked in attack search.
-- Run in the Supabase SQL Editor AFTER schema.sql and shield.sql. Safe to run again;
-- run it again after re-running schema.sql or shield.sql.

-- Name search: players cannot read an admin's profile row (admins still see everyone).
drop policy if exists "profiles: admins hidden" on public.profiles;
create policy "profiles: admins hidden" on public.profiles
  as restrictive for select to authenticated
  using (user_id = (select auth.uid())
         or not public.is_admin(user_id)
         or public.is_admin((select auth.uid())));

-- No friend requests between a player and an admin, even from an old copy of the game.
create or replace function public.block_admin_friends() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin(new.from_user) is distinct from public.is_admin(new.to_user) then
    raise exception 'No player with that name';
  end if;
  return new;
end $$;

drop trigger if exists block_admin_friends on public.friend_requests;
create trigger block_admin_friends before insert on public.friend_requests
  for each row execute function public.block_admin_friends();

-- Remove friendships and requests that already exist between players and admins.
delete from public.friend_requests f
 where public.is_admin(f.from_user) is distinct from public.is_admin(f.to_user);

-- Attack search skips shielded players, so admins always count as shielded.
create or replace function public.is_shielded(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.is_admin(uid), false) or coalesce(
    (select (s.inv->>'_shield')::numeric > extract(epoch from now()) * 1000
       from public.saves s where s.user_id = uid),
    false);
$$;

revoke all on function public.is_shielded(uuid) from public, anon;
grant execute on function public.is_shielded(uuid) to authenticated;
