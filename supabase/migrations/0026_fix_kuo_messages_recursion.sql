-- Kuo: fix "infinite recursion detected in policy for relation
-- kuo_messages" — found by actually sending a message in the live
-- two-account test, not by typechecking (which can't catch this
-- class of bug at all).
--
-- kuo_messages_insert_member's one-level-deep check queried
-- kuo_messages from inside kuo_messages' own INSERT policy. Postgres
-- disallows a table's RLS policy from referencing that same table
-- inside itself — even a read-only lookup — because evaluating the
-- SELECT policy for that inner query happens inside the same RLS
-- evaluation context as the outer INSERT check, and there's no safe
-- way for Postgres to bound that recursively. The fix is the same one
-- already used for get_post_likers()/get_or_create_dm(): a SECURITY
-- DEFINER function bypasses RLS for that one lookup, breaking the
-- cycle instead of re-triggering it.
-- Run after 0025_kuo_reports.sql.

create function public.kuo_message_is_top_level(target_message_id uuid, target_community_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.kuo_messages
    where id = target_message_id
      and community_id = target_community_id
      and parent_message_id is null
  );
$$;

drop policy if exists "kuo_messages_insert_member" on public.kuo_messages;

create policy "kuo_messages_insert_member" on public.kuo_messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_messages.community_id and cm.user_id = auth.uid()
    )
    and (
      parent_message_id is null
      or public.kuo_message_is_top_level(parent_message_id, community_id)
    )
  );
