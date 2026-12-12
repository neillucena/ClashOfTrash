-- Battle history: keep only the newest 5 attacks and 5 defenses per player.
-- Run in the Supabase SQL Editor (after schema.sql). Safe to run again.
--
-- Every recorded battle now deletes that player's older attacks beyond the newest 5 and the
-- defender's older defenses beyond the newest 5, so battle_logs cannot keep growing with
-- events/defender_placed JSON for old battles. The history RPC also returns at most 5 of each,
-- and the one-time DELETE at the bottom trims rows that were already stored before this update.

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
  v_me uuid := auth.uid();
  v_defender uuid;
begin
  if v_me is null then return; end if;
  v_defender := case when coalesce(is_bot, false) then null else defender_id end;
  select coalesce(nullif(p.username, ''), 'Player') into aname
    from public.profiles p where p.user_id = v_me;
  insert into public.battle_logs (
    attacker_id, attacker_name, attacker_trophies,
    defender_id, defender_name, defender_trophies,
    is_bot, stars, pct, gold_looted, grains_looted, trophy_delta,
    events, defender_placed
  ) values (
    v_me, coalesce(aname, 'Player'), greatest(0, coalesce(attacker_trophies, 0)),
    v_defender,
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

  -- This player keeps only their 5 newest attacks (bot raids included).
  delete from public.battle_logs b
   where b.attacker_id = v_me
     and b.id not in (
       select k.id from public.battle_logs k
        where k.attacker_id = v_me
        order by k.created_at desc, k.id desc
        limit 5
     );

  -- The defender keeps only their 5 newest defenses (a bot attack has no defender row).
  if v_defender is not null and v_defender <> v_me then
    delete from public.battle_logs b
     where b.defender_id = v_defender
       and b.id not in (
         select k.id from public.battle_logs k
          where k.defender_id = v_defender
          order by k.created_at desc, k.id desc
          limit 5
       );
  end if;
end $$;
revoke all on function public.record_battle(uuid, text, integer, integer, boolean, integer, integer, integer, integer, integer, jsonb, jsonb) from public, anon;
grant execute on function public.record_battle(uuid, text, integer, integer, boolean, integer, integer, integer, integer, integer, jsonb, jsonb) to authenticated;

-- Same columns as before, but the newest 5 attacks and newest 5 defenses only.
drop function if exists public.get_battle_history(integer);
create or replace function public.get_battle_history(lim integer default 5)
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
  with mine as (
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
  ), ranked as (
    select m.*,
           row_number() over (partition by m.kind order by m.created_at desc, m.id desc) as rn
      from mine m
  )
  select r.id, r.kind, r.opponent_name, r.opponent_trophies, r.is_bot,
         r.stars, r.pct, r.gold_looted, r.grains_looted, r.trophy_delta,
         r.events, r.defender_placed, r.created_at
    from ranked r
   where r.rn <= greatest(1, least(5, coalesce(lim, 5)))
   order by r.created_at desc, r.id desc;
$$;
revoke all on function public.get_battle_history(integer) from public, anon;
grant execute on function public.get_battle_history(integer) to authenticated;

-- One-time cleanup of rows stored before this update. Two passes so both limits really hold:
-- first keep each attacker's newest 5 attacks, then keep each defender's newest 5 defenses.
delete from public.battle_logs b
 where b.id not in (
   select a.id from (
     select id, row_number() over (partition by attacker_id order by created_at desc, id desc) as rn
       from public.battle_logs
   ) a where a.rn <= 5
 );

delete from public.battle_logs b
 where b.defender_id is not null
   and b.id not in (
     select d.id from (
       select id, row_number() over (partition by defender_id order by created_at desc, id desc) as rn
         from public.battle_logs
        where defender_id is not null
     ) d where d.rn <= 5
   );
