-- Kuo: SECURITY FIX — private Kuo invite codes were readable by every
-- authenticated user via the raw communities table.
--
-- 0009 created communities_select_all (`for select using (true)`) when
-- every community was public and the table had no sensitive columns.
-- 0033 then added visibility + invite_code to that same table and
-- carefully redacted invite_code in the communities_with_membership
-- VIEW — but never tightened the raw-table policy, so the redaction
-- was decorative: any signed-in user could run
--   select invite_code from communities where visibility = 'private'
-- and redeem every code via join_kuo_by_invite_code(), instantly
-- joining every private Kuo (chat, voice channels, roster) with no
-- invite ever shared with them. The entire private-Kuo feature was
-- void for anyone willing to make one raw API call.
--
-- Fix: replace the blanket SELECT policy with the same rule the view
-- already uses — public Kuos readable by everyone (Discover and
-- community detail need this), private Kuos readable by members only.
-- invite_code stays on the row but is now only reachable by people
-- who could already see it through the view (members, who need it to
-- share). The invite RPCs (get_kuo_invite_preview,
-- join_kuo_by_invite_code, regenerate_kuo_invite_code) are SECURITY
-- DEFINER and unaffected — redeeming a code you were genuinely given
-- still works, you just can't enumerate codes you were never given.
--
-- Client impact: the app never SELECTs the raw communities table (only
-- INSERT ... select('id') on create, where the creator is already the
-- owner via auto_join_community_creator, and UPDATE as owner/admin,
-- which requires membership) — verified against src/lib/communities.ts.
--
-- Run after 0085_story_reactions.sql.

drop policy "communities_select_all" on public.communities;

create policy "communities_select_public_or_member" on public.communities
  for select using (
    visibility = 'public'
    or exists (
      select 1 from public.community_members m
      where m.community_id = communities.id and m.user_id = auth.uid()
    )
  );
