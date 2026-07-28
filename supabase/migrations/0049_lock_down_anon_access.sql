-- Kuo: SECURITY FIX — the `anon` Postgres role (the role behind the
-- public anon key shipped inside the mobile app bundle, extractable
-- by anyone) had SELECT — and on several tables, full INSERT/UPDATE/
-- DELETE/TRUNCATE — access to essentially the entire public schema:
-- messages (DM content), profiles, kuo_messages, notifications,
-- reports, community_members, conversation_participants, and more.
--
-- Root cause: pg_default_acl showed a default-privileges rule
-- (`ALTER DEFAULT PRIVILEGES ... GRANT ALL ON TABLES/SEQUENCES/
-- FUNCTIONS TO anon, authenticated, service_role`) tied to whichever
-- role creates new objects in this project (postgres/supabase_admin —
-- this is Supabase's own project-template default, not something any
-- migration in this codebase set). Every migration in this project
-- explicitly writes `grant select ... to authenticated` and NEVER
-- grants anon anything — the intent was always "anon gets nothing
-- unless a table's own RLS policies allow it" — but the default ACL
-- silently gave anon full access regardless, on every single object
-- ever created here, including ones from this very session.
--
-- Confirmed empirically live: a bare unauthenticated curl request
-- using only the public anon key returned real rows from feed_posts,
-- events_feed, and communities_with_membership. Those specifically
-- leaked (rather than just returning RLS-filtered empty results, the
-- way messages/profiles/stories_feed happened to) because they're
-- `security_invoker = false` views with no `auth.uid() is not null`
-- guard — that bypasses row-level security by design for
-- authenticated readers (needed for anonymous-post redaction to work
-- at all), and that same bypass unintentionally extended to anon once
-- anon had the underlying grant.
--
-- Fix: revoke anon's access everywhere, revoke the default-privileges
-- rule so this can't silently reappear on the next new table/view/
-- function, then re-grant only the one thing that's actually supposed
-- to be public — public_event_shares (0048), built specifically for
-- the unauthenticated share-page.
--
-- Scoped to `anon` only — `authenticated`'s broad grants are
-- untouched and are the normal, correct Supabase pattern this whole
-- codebase already relies on (RLS narrows what authenticated can
-- actually do per-row; revoking its grants would break every insert/
-- update in the app). `service_role` is untouched too — it's meant to
-- bypass RLS entirely, by design, for trusted backend use.
--
-- Run after 0048_public_event_shares.sql.

revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;
revoke all privileges on all functions in schema public from anon;

alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke all on functions from anon;

-- supabase_admin's own default-privileges rule is the other half of
-- the same leak (confirmed live 2026-07-22: this never actually took
-- effect, so any table/view/function later created via the Studio
-- table editor — owned by supabase_admin, not postgres — silently
-- reopens full anon access). Left as a best-effort attempt rather
-- than removed, but wrapped so a fresh `supabase start`/CI run
-- doesn't hard-fail on it: confirmed live that supabase_admin role
-- membership is reserved by the platform ("only superusers can grant
-- them"), so neither postgres nor this migration's own role can ever
-- satisfy ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin's
-- membership requirement here, on any environment. Closing this
-- specific half of the gap needs the Supabase dashboard/support, not
-- a migration — see 0061_reports_review_and_default_acl.sql.
do $$
begin
  execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from anon';
  execute 'alter default privileges for role supabase_admin in schema public revoke all on sequences from anon';
  execute 'alter default privileges for role supabase_admin in schema public revoke all on functions from anon';
exception when insufficient_privilege then
  raise notice 'skipping supabase_admin default-privileges revoke: insufficient_privilege on this role/environment (expected — see comment above)';
end $$;

grant select on public.public_event_shares to anon;
