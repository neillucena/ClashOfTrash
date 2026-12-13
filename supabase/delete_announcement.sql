-- Lets admins delete a global announcement from the admin panel.
-- Run once in the Supabase SQL editor.
create or replace function public.admin_delete_announcement(announcement_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(public.is_admin(auth.uid()), false) then
    raise exception 'Not allowed';
  end if;
  delete from public.announcements where id = announcement_id;
end;
$$;

revoke all on function public.admin_delete_announcement(bigint) from public, anon;
grant execute on function public.admin_delete_announcement(bigint) to authenticated;
