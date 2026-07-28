-- profiles_update_own (0001_init.sql) has no `with check`, so its
-- implicit check is identical to its `using`: auth.uid() = id. That
-- only constrains WHICH ROW an authenticated user can touch, not
-- WHICH COLUMNS — so any authenticated user could call
-- `.update({ is_official: true })` on their own row and it would pass
-- RLS outright. Confirmed live via a rolled-back transaction
-- impersonating a real non-official user: the update succeeded.
-- That's a direct privilege escalation into the "Verified Organization"
-- badge this app is meant to sell — removing the checkmark from the
-- UI (this session, same day) means nothing if the underlying flag is
-- still self-servable through the client SDK.
--
-- Fix follows the same "trigger decides the privileged value, not the
-- client" pattern already used for message sender_id elsewhere in this
-- schema: authenticated callers can update every other column on their
-- own profile as before, but any attempted change to is_official is
-- silently reverted unless the call isn't running as 'authenticated'
-- (service_role, the Supabase dashboard, migrations, this CLI — all of
-- which run outside that role and are the only legitimate way to grant
-- the flag).
create or replace function public.guard_profiles_is_official()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_official is distinct from old.is_official and auth.role() = 'authenticated' then
    new.is_official := old.is_official;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profiles_is_official on public.profiles;
create trigger trg_guard_profiles_is_official
  before update on public.profiles
  for each row
  execute function public.guard_profiles_is_official();
