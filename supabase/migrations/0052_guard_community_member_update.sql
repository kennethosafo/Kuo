-- Kuo: SECURITY FIX — community_members had two UPDATE policies with
-- no column-level guard between them, and RLS is row-level only, so
-- neither policy actually restricted WHICH columns could change once
-- a row was reachable:
--
-- 1. community_members_update_own (0024) lets a member update ANY
--    column on their OWN row (`user_id = auth.uid()`), meant only for
--    self-service settings like mentions_only. Nothing stopped a
--    plain member from setting their own role to 'owner' directly —
--    a real self-promotion privilege-escalation path, confirmed by
--    re-reading the policy while building this fix (worse than the
--    original finding below).
--
-- 2. community_members_update_role_owner (0033) restricts the NEW
--    role value to admin/member (an owner can't grant ownership or
--    touch another owner's row), but Postgres RLS's WITH CHECK can't
--    reference the OLD row, so it never protected user_id/
--    community_id/joined_at from being silently rewritten in the same
--    request — an owner could reassign a membership row to a
--    different user_id or community_id.
--
-- Fix: one guard trigger enforcing the real rule regardless of which
-- policy let the row through — your own row may only ever change
-- mentions_only; anyone else's row (only reachable at all if you're
-- the owner, per policy 2) may only ever change role. Same "RLS
-- decides who, a trigger decides what" split already used for
-- kuo_channels (0043) and kuo_messages (0041).
--
-- Run after 0051_private_voice_notes.sql.

create or replace function public.guard_community_member_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id = auth.uid() then
    if new.role is distinct from old.role
      or new.community_id is distinct from old.community_id
      or new.joined_at is distinct from old.joined_at
      or new.user_id is distinct from old.user_id
    then
      raise exception 'You can only change your own notification settings';
    end if;
    return new;
  end if;

  if new.community_id is distinct from old.community_id
    or new.user_id is distinct from old.user_id
    or new.joined_at is distinct from old.joined_at
    or new.mentions_only is distinct from old.mentions_only
  then
    raise exception 'Only role may be changed on another member''s row';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_community_member_update on public.community_members;
create trigger trg_guard_community_member_update
  before update on public.community_members
  for each row execute function public.guard_community_member_update();
