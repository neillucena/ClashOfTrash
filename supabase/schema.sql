-- Clash of Trash: Supabase schema. Run this in Supabase > SQL Editor.
-- Accounts themselves (email + password) are handled by Supabase Auth (auth.users).

create table if not exists public.saves (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  username   text,
  gold       integer     not null default 2000 check (gold >= 0),
  inv        jsonb       not null default '{}'::jsonb,  -- { "<building id>": count } bought, not placed
  placed     jsonb       not null default '[]'::jsonb,  -- [ { "id": "...", "x": 0, "y": 0 } ]
  updated_at timestamptz not null default now()
);

-- Second currency (produced by Farms). Safe to run on an existing table.
alter table public.saves add column if not exists grains integer not null default 0 check (grains >= 0);

-- Row Level Security: each player can only touch their own save.
alter table public.saves enable row level security;

drop policy if exists "saves_select_own" on public.saves;
drop policy if exists "saves_insert_own" on public.saves;
drop policy if exists "saves_update_own" on public.saves;
drop policy if exists "saves_delete_own" on public.saves;

create policy "saves_select_own" on public.saves
  for select to authenticated using (auth.uid() = user_id);
create policy "saves_insert_own" on public.saves
  for insert to authenticated with check (auth.uid() = user_id);
create policy "saves_update_own" on public.saves
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "saves_delete_own" on public.saves
  for delete to authenticated using (auth.uid() = user_id);

-- Keep updated_at fresh on every write.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists saves_touch on public.saves;
create trigger saves_touch before update on public.saves
  for each row execute function public.touch_updated_at();

-- Optional: create an empty save row automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.saves (user_id, username)
  values (new.id, new.raw_user_meta_data ->> 'username')
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
