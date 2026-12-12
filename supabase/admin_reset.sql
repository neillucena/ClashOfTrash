-- Admin "Delete game data": also wipe the data added by newer updates
-- (level/XP, trophies, unit and building levels, shield, battle history, donated guild troops).
-- Run in the Supabase SQL Editor AFTER schema.sql. Safe to run again; run it again after re-running schema.sql.

-- Keep the existing reset (whatever it already does) and call it from the new one.
do $$
begin
  if to_regprocedure('public.admin_reset_player_base(uuid)') is null then
    if to_regprocedure('public.admin_reset_player(uuid)') is null then
      raise exception 'admin_reset_player is missing: run schema.sql first';
    end if;
    alter function public.admin_reset_player(uuid) rename to admin_reset_player_base;
  end if;
end $$;

revoke all on function public.admin_reset_player_base(uuid) from public, anon, authenticated;

create or replace function public.admin_reset_player(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(auth.uid()), false) then
    raise exception 'Admins only';
  end if;

  perform public.admin_reset_player_base(target);

  -- XP, unit levels, shield, history, army and storage live in inv; building levels live in placed.
  -- An empty village makes the game start this player over on their next load.
  update public.saves s set inv = '{}'::jsonb, placed = '[]'::jsonb where s.user_id = target;

  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'saves' and column_name = 'trophies') then
    update public.saves s set trophies = 0 where s.user_id = target;
  end if;

  if to_regclass('public.battle_logs') is not null then
    delete from public.battle_logs b where b.attacker_id = target;
    -- other players keep the record of their own attacks; it just leaves this player's history
    update public.battle_logs b set defender_id = null where b.defender_id = target;
  end if;

  if to_regclass('public.player_wins') is not null then
    delete from public.player_wins w where w.user_id = target;
  end if;
  if to_regclass('public.guild_reserve') is not null then
    delete from public.guild_reserve r where r.user_id = target;
  end if;
  if to_regclass('public.guild_troop_requests') is not null then
    delete from public.guild_troop_requests q where q.user_id = target;
  end if;
end $$;

revoke all on function public.admin_reset_player(uuid) from public, anon;
grant execute on function public.admin_reset_player(uuid) to authenticated;
