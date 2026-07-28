-- BUG FIX (confirmed live on the actual production database, not
-- just a fresh/local schema artifact): regenerate_kuo_invite_code
-- (0033_kuo_privacy_and_invites.sql) is SECURITY DEFINER with
-- `set search_path = 'public'` — deliberate hardening against
-- search-path hijacking, same pattern every SECURITY DEFINER function
-- in this schema uses. But pgcrypto (which provides gen_random_bytes)
-- is installed in the `extensions` schema on this project, not
-- `public` — confirmed via `select extname, nspname from pg_extension
-- where extname = 'pgcrypto'` on both local and the linked remote
-- project. With search_path narrowed to public only, the function's
-- own unqualified `gen_random_bytes(6)` call can never resolve.
--
-- Reproduced live against the linked project with a rolled-back
-- transaction: calling this function as a real community owner
-- throws `function gen_random_bytes(integer) does not exist` — this
-- has been silently broken for every community owner/admin trying to
-- regenerate an invite link, this whole time.
--
-- Fix: qualify the call. The column DEFAULT and one-time backfill in
-- 0033 (`encode(gen_random_bytes(6), 'hex')`, lines 42/45) are
-- unaffected — those run under a session's normal search_path
-- (includes extensions), not a function's narrowed one, so only this
-- one call site needs the explicit schema.
create or replace function public.regenerate_kuo_invite_code(target_community_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text;
begin
  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  ) then
    raise exception 'Only the owner or an admin can regenerate the invite link';
  end if;

  new_code := encode(extensions.gen_random_bytes(6), 'hex');
  update public.communities set invite_code = new_code where id = target_community_id;

  return new_code;
end;
$$;
