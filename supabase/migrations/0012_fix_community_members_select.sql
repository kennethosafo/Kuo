-- Kuo: fix a bug found in a security/RLS review — community_members
-- had no SELECT policy at all (only insert_own/delete_own from
-- 0009_communities.sql). That silently broke posting into a
-- community: posts_insert_own's membership check does
--   exists (select 1 from community_members m where m.user_id = auth.uid() ...)
-- and RLS applies to community_members even when it's only being
-- read *inside another table's policy* — with no SELECT policy, that
-- exists() always saw zero rows, so every community post insert was
-- rejected by RLS, even for actual members. Same bug class already
-- caught and fixed for conversation_participants in
-- 0011_direct_messages.sql; missed here because no community post was
-- ever actually inserted against a live database this session, only
-- typechecked client-side.
--
-- Fix: narrow "own row only" SELECT policy, same posture as
-- conversation_participants_select_own — enough for the exists()
-- check to see the caller's own membership row, without opening up a
-- scrapeable full member roster (that stays aggregate-only, via
-- communities_with_membership).
-- Run after 0011_direct_messages.sql.

create policy "community_members_select_own" on public.community_members
  for select using (user_id = auth.uid());
