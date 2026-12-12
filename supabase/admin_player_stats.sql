-- Admin panel: level (XP), trophies, Town Hall level, troop levels and shield of the listed players.
-- Run in the Supabase SQL Editor AFTER schema.sql. Safe to run again.
create or replace function public.admin_player_stats(ids uuid[])
returns table (user_id uuid, xp numeric, trophies numeric, town_hall int, unit_levels jsonb, shield_until numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(auth.uid()), false) then
    raise exception 'Admins only';
  end if;

  return query
  select s.user_id,
    case when jsonb_typeof(s.inv->'_xp') = 'number' then (s.inv->>'_xp')::numeric else 0 end,
    case when jsonb_typeof(s.inv->'_trophies') = 'number' then (s.inv->>'_trophies')::numeric else 0 end,
    coalesce((
      select max(case when jsonb_typeof(b->'lvl') = 'number' then (b->>'lvl')::numeric::int else 1 end)
      from jsonb_array_elements(case when jsonb_typeof(s.placed) = 'array' then s.placed else '[]'::jsonb end) b
      where b->>'id' = 'isometricroomtileset (67).png'  -- TOWN_HALL_ID in public/game.js
    ), 1),
    coalesce(s.inv->'_unitLv', '{}'::jsonb),
    case when jsonb_typeof(s.inv->'_shield') = 'number' then (s.inv->>'_shield')::numeric else 0 end
  from public.saves s
  where s.user_id = any(ids);
end $$;

revoke all on function public.admin_player_stats(uuid[]) from public, anon;
grant execute on function public.admin_player_stats(uuid[]) to authenticated;
