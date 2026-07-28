-- BUG FIX (discovered while building 0073's voice-eviction regression
-- test — not from any external review): admin-kicks-a-member
-- (community_members_delete_admin_kick) and owner-changes-a-role
-- (community_members_update_role_owner), both from
-- 0033_kuo_privacy_and_invites.sql, have never actually deleted or
-- updated anything. Confirmed via EXPLAIN (VERBOSE) against the
-- planner's actual rewritten filter, locally and reasoned identically
-- for the linked project (same schema, same Postgres RLS semantics).
--
-- Root cause: Postgres requires UPDATE/DELETE targets to also be
-- visible under the table's SELECT policies — for UPDATE/DELETE, the
-- applicable command policies' USING clauses are OR'd together as
-- normal, but the whole thing is additionally AND'd with the OR of
-- all applicable SELECT policies' USING clauses, because the
-- implementation needs to be able to "see" a row to know it exists
-- before modifying it. community_members_select_own
-- (0012_fix_community_members_select.sql) is deliberately narrow —
-- "user_id = auth.uid()", own row only, to keep the member roster
-- non-scrapeable (see that migration's own header comment). That's a
-- second, independently-reasonable security decision that happens to
-- silently defeat the first: an owner/admin can never satisfy
-- "user_id = auth.uid()" for a row that isn't their own, so
-- community_members_delete_admin_kick and
-- community_members_update_role_owner's own USING clauses never
-- matter — the AND'd SELECT requirement fails first, every time,
-- for every OTHER member's row.
--
-- Both silently no-op: Supabase's delete()/update() report no error
-- for a 0-row-affected RLS filter (same class of pitfall documented
-- in supabase/tests/09_my_reports_test.sql), so
-- removeMemberRequest/updateMemberRoleRequest in
-- src/lib/communities.ts have always looked successful client-side —
-- edit-community.tsx's optimistic local state update masked this
-- completely. Kicking a member or promoting/demoting anyone besides
-- yourself has never worked in this app, in production or locally.
--
-- Fix: same pattern already used throughout this schema for any
-- cross-user mutation RLS can't cleanly express (regenerate invite
-- code, block/unblock, connection requests) — move the mutation into
-- a SECURITY DEFINER RPC that authorizes explicitly in its own body
-- and writes as the function owner, bypassing the table's RLS
-- (including the SELECT-visibility requirement that was the actual
-- blocker) entirely. The two old policies are dropped outright rather
-- than left in place: they're not just unused, they're actively
-- misleading — reading them gives the false impression this is
-- already enforced at the RLS layer.

drop policy if exists "community_members_delete_admin_kick" on public.community_members;
drop policy if exists "community_members_update_role_owner" on public.community_members;

create or replace function public.kick_community_member(target_community_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  ) then
    raise exception 'Only the owner or an admin can remove members';
  end if;

  -- Mirrors the old policy's own restriction exactly: only a plain
  -- member can be removed this way — not another admin, not the
  -- owner (promote/demote via set_community_member_role first).
  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = target_user_id and m.role = 'member'
  ) then
    raise exception 'Can only remove a member';
  end if;

  delete from public.community_members
  where community_id = target_community_id and user_id = target_user_id;
end;
$$;

create or replace function public.set_community_member_role(
  target_community_id uuid,
  target_user_id uuid,
  new_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if new_role not in ('admin', 'member') then
    raise exception 'Invalid role';
  end if;

  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid() and m.role = 'owner'
  ) then
    raise exception 'Only the owner can change member roles';
  end if;

  -- Never touch an owner-role row via this path (no self-demotion, no
  -- admin-on-admin power struggles) — same restriction the old policy
  -- had.
  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = target_user_id and m.role <> 'owner'
  ) then
    raise exception 'Cannot change that member''s role';
  end if;

  update public.community_members set role = new_role
  where community_id = target_community_id and user_id = target_user_id;
end;
$$;
