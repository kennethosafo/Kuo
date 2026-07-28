-- Every migration in this codebase has always assumed `authenticated`
-- (and `service_role`) can reach every table it creates, narrowed only
-- by RLS — 0049's own comment names this explicitly: "the normal,
-- correct Supabase pattern this whole codebase already relies on."
-- That access was never actually granted by any migration here; it
-- came entirely from an implicit, undocumented default-privileges
-- template the hosted Supabase platform applies to new projects
-- (tables end up owned by a role whose default ACL already includes
-- authenticated/service_role).
--
-- Discovered while building the local pgTAP test suite: a fresh local
-- `supabase start` (and, identically, any CI runner using the
-- Supabase CLI) does NOT get that same template — tables come back
-- owned by `postgres`, whose local default ACL grants `authenticated`
-- only TRUNCATE/REFERENCES/TRIGGER/MAINTAIN, none of
-- SELECT/INSERT/UPDATE/DELETE. Every RLS-gated table was completely
-- unreachable — not "empty due to RLS", but permission-denied before
-- RLS is even evaluated. The live hosted project has been fine only
-- because it happens to sit on the platform default; that was never
-- something any migration here actually established.
--
-- This makes the assumption explicit and portable: identical outcome
-- on the already-working hosted project (these grants are a strict
-- subset of what it already effectively has, so this is a no-op
-- there), and now a genuinely fresh environment — local dev, CI,
-- or a brand new project stood up from these migrations — ends up
-- with the same access model instead of silently depending on
-- whichever role owns newly created objects.
--
-- anon is deliberately excluded — 0049 fixed that gap the other
-- direction (anon should get nothing beyond the few explicit grants
-- it already has), and this migration must not reopen it.
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;

-- "ALL TABLES IN SCHEMA" includes views, so the blanket grant above
-- would silently re-open the exact leak 0061 just closed. Preserve
-- that fix's intent (reports_review deliberately never readable by
-- authenticated) rather than have migration order accidentally
-- reverse it.
revoke select on public.reports_review from authenticated;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- Explicit `for role postgres` (matching 0049's own precedent) rather
-- than the bare form, which applies to whichever role is actually
-- executing the migration — that can differ between `supabase db
-- push`, `supabase start`, and `supabase test db`, and this needs to
-- reliably cover the role that actually owns objects created by this
-- migration pipeline locally/in CI (confirmed to be `postgres`).
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to authenticated, service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to authenticated, service_role;
