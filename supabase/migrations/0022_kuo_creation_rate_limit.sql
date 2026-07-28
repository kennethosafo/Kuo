-- Kuo: rate-limit Kuo creation to 1 per user per 24h, server-side.
-- Confirmed genuinely new — 0015_user_created_communities.sql had no
-- such check.
--
-- Enforced in the trigger (not the RLS policy) specifically so it can
-- RAISE EXCEPTION with a friendly, readable message — a bare RLS
-- policy rejection only ever produces the generic "new row violates
-- row-level security policy" string, which isn't good UX for a rule
-- a normal user can legitimately hit. This still can't be bypassed
-- from the client: the trigger runs in the database regardless of
-- what the app sends.
-- Run after 0021_cover_photo.sql.

create or replace function public.set_community_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.created_by := auth.uid();

  if exists (
    select 1 from public.communities c
    where c.created_by = auth.uid()
      and c.created_at > now() - interval '24 hours'
  ) then
    raise exception 'You can only create one Kuo per day. Try again tomorrow.';
  end if;

  return new;
end;
$$;
