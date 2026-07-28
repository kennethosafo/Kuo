-- Kuo: Discover tab redesign — the "Kuo" tab (communities.tsx) was a
-- flat, identical-looking list with no imagery, no category
-- filtering, and no activity signal, while the Discovery tab's own
-- Kuo lenses (Trending/New/Suggested, 0047) already existed but were
-- never surfaced on the actual Kuo tab. This migration adds the two
-- pieces of data the redesign needs: a cover/banner image per Kuo
-- (Discord/Facebook-Groups-style, distinct from the small circular
-- avatar_url) and a category tag for filter chips, plus a 7-day
-- message-activity count so cards can show a real "active" signal
-- instead of a static member count.
--
-- Run after 0052_guard_community_member_update.sql.

-- ============================================================
-- 1. communities: banner_url + category
-- ============================================================
alter table public.communities add column if not exists banner_url text;
alter table public.communities add column if not exists category text;

alter table public.communities drop constraint if exists communities_category_check;
alter table public.communities add constraint communities_category_check
  check (category is null or category in (
    'academics',
    'arts_and_culture',
    'sports_and_fitness',
    'tech_and_gaming',
    'business_and_career',
    'social_and_hangout',
    'faith_and_spirituality',
    'hall_and_hostel',
    'volunteering_and_causes',
    'other'
  ));

-- ============================================================
-- 2. communities_with_membership: append banner_url, category,
-- messages_last_7d. Column order matches 0042_kuo_channels.sql
-- exactly, new columns appended after my_mentions_only (the last
-- column) — CREATE OR REPLACE VIEW errors on reordering.
--
-- messages_last_7d counts across every channel in the Kuo (not
-- gated on membership the way unread_message_count is) — it's an
-- aggregate activity signal, not message content, and the view's own
-- WHERE clause already keeps non-members out of private Kuo rows
-- entirely, so there's nothing extra to protect here.
-- ============================================================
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
  case
    when exists (
      select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
    ) then (
      select coalesce(sum(kcu.unread_count), 0)::bigint
      from public.kuo_channels_with_unread kcu
      where kcu.community_id = c.id
    )
    else 0
  end as unread_message_count,
  c.avatar_url,
  c.visibility,
  (
    select m.role from public.community_members m
    where m.community_id = c.id and m.user_id = auth.uid()
  ) as my_role,
  case
    when exists (
      select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
    ) then c.invite_code
    else null
  end as invite_code,
  exists (
    select 1 from public.notification_mutes nm where nm.community_id = c.id and nm.user_id = auth.uid()
  ) as is_muted,
  coalesce(
    (select m.mentions_only from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()),
    false
  ) as my_mentions_only,
  c.banner_url,
  c.category,
  (
    select count(*) from public.kuo_messages km
    where km.community_id = c.id and km.created_at > now() - interval '7 days'
  ) as messages_last_7d
from public.communities c
where
  c.visibility = 'public'
  or exists (
    select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
  )
order by c.name asc;

grant select on public.communities_with_membership to authenticated;
