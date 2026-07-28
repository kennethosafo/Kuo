-- Kuo: unread tracking for Kuo chat, same shape as
-- conversation_participants.last_read_at from 0011 — reused on
-- community_members (the existing membership table) rather than a
-- new one, since membership already is the per-user-per-Kuo row this
-- needs to live on.
-- Run after 0023_kuo_chat.sql.

alter table public.community_members add column last_read_at timestamptz;

-- Mirrors conversation_participants_update_own exactly.
create policy "community_members_update_own" on public.community_members
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Append unread_message_count. Column order matches
-- 0015_user_created_communities.sql exactly, new column appended
-- after created_by_me — CREATE OR REPLACE VIEW errors on reordering.
create or replace view public.communities_with_membership
with (security_invoker = false)
as
select
  c.id,
  c.name,
  c.description,
  c.created_at,
  (select count(*) from public.community_members m where m.community_id = c.id) as member_count,
  exists (
    select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
  ) as joined_by_me,
  (c.created_by = auth.uid()) as created_by_me,
  -- Guarded on membership explicitly: this view runs with
  -- security_invoker=false (bypasses kuo_messages' own RLS), so
  -- without this the count would tally messages in ANY Kuo, including
  -- ones the caller never joined and can't otherwise see a single
  -- message of — a real bug, caught before this ever shipped.
  case
    when exists (
      select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
    ) then (
      select count(*)
      from public.kuo_messages km
      where km.community_id = c.id
        and km.sender_id <> auth.uid()
        and km.created_at > coalesce(
          (select cm2.last_read_at from public.community_members cm2 where cm2.community_id = c.id and cm2.user_id = auth.uid()),
          'epoch'::timestamptz
        )
    )
    else 0
  end as unread_message_count
from public.communities c
order by c.name asc;

grant select on public.communities_with_membership to authenticated;
