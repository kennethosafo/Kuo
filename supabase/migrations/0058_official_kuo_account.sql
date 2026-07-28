-- Kuo: an official Kuo account — a real, ordinary account
-- (progcentral1010@gmail.com, created through the same signup flow
-- every user goes through, not a synthetic row) flagged is_official,
-- giving the app a genuine channel to talk to its own users: a
-- welcome DM the moment someone finishes onboarding, official
-- announcements as normal Kasa/Kuo posts, and a real sender identity
-- for any future system-level notification. Deliberately just a flag
-- on an ordinary profile, not a new privilege tier — an official
-- account can be muted, blocked, reported, and its posts behave
-- exactly like anyone else's; the only difference is the badge and
-- the one automated welcome message below.
--
-- Run after 0057_realtime_publication_gaps.sql.

-- ============================================================
-- 1. profiles.is_official
-- ============================================================
alter table public.profiles add column if not exists is_official boolean not null default false;

-- The account itself — auth.users row created via the real signup API
-- (POST /auth/v1/signup) and email-confirmed by hand, exactly the
-- same account creation path a real user goes through end to end.
-- That row only exists on the actual deployed project (not on a fresh
-- local/CI database spun up from these migrations), so this insert is
-- guarded rather than unconditional — a fresh environment just skips
-- provisioning this specific system account instead of failing every
-- later migration in the file.
do $$
begin
  if exists (select 1 from auth.users where id = '1cd00db4-f886-46cc-9b26-4e7575f1a233') then
    insert into public.profiles (id, full_name, year_level, school, bio, is_official)
    values (
      '1cd00db4-f886-46cc-9b26-4e7575f1a233',
      'Kuo',
      'Official',
      'Kuo Team',
      'The official Kuo account. Updates, announcements, and a welcome for everyone new here.',
      true
    )
    on conflict (id) do update set is_official = true;
  end if;
end $$;

-- ============================================================
-- 2. feed_posts: append author_is_official. Column order matches
-- 0047_discover.sql exactly, appended after bookmark_count (the last
-- column). Live join, not a snapshot like author_display_name/
-- author_avatar_url — is_official is a fixed system attribute of the
-- account, not point-in-time post content, so there's nothing to
-- preserve historically the way an author's display name is.
-- ============================================================
create or replace view public.feed_posts
with (security_invoker = false)
as
select
  p.id,
  p.content,
  p.image_url,
  p.is_anonymous,
  p.is_spotlight,
  p.category,
  p.lost_or_found,
  p.poll_options,
  p.created_at,
  case when p.is_anonymous then null else p.author_display_name end as author_display_name,
  case
    when p.is_anonymous then null
    when not coalesce((select pr.show_year_level from public.profiles pr where pr.id = p.author_id), true) then null
    else p.author_year_level
  end as author_year_level,
  case when p.is_anonymous then null else p.author_school end as school,
  (p.author_id = auth.uid()) as is_mine,
  (select count(*) from public.likes l where l.post_id = p.id) as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (
    select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()
  ) as liked_by_me,
  exists (
    select 1 from public.bookmarks b where b.post_id = p.id and b.user_id = auth.uid()
  ) as bookmarked_by_me,
  (
    select jsonb_agg(coalesce(counts.cnt, 0) order by opt_idx)
    from generate_series(0, jsonb_array_length(coalesce(p.poll_options, '[]'::jsonb)) - 1) as opt_idx
    left join lateral (
      select count(*) as cnt from public.poll_votes v where v.post_id = p.id and v.selected_option = opt_idx
    ) counts on true
  ) as poll_vote_counts,
  (
    select v.selected_option from public.poll_votes v where v.post_id = p.id and v.user_id = auth.uid()
  ) as my_poll_vote,
  (select count(*) from public.shares s where s.post_id = p.id) as share_count,
  case
    when public.post_likers_visible(p) then (
      select coalesce(jsonb_agg(x), '[]'::jsonb)
      from (
        select pr.full_name
        from public.likes l
        join public.profiles pr on pr.id = l.user_id
        where l.post_id = p.id
        order by l.created_at desc
        limit 3
      ) x
    )
    else '[]'::jsonb
  end as recent_likers,
  p.community_id,
  case when p.is_anonymous then null else p.author_avatar_url end as author_avatar_url,
  p.audio_url,
  p.audio_duration_seconds,
  exists (
    select 1 from public.notification_mutes nm where nm.post_id = p.id and nm.user_id = auth.uid()
  ) as is_thread_muted,
  p.search_vector,
  (select count(*) from public.bookmarks b where b.post_id = p.id) as bookmark_count,
  case
    when p.is_anonymous then false
    else coalesce((select pr.is_official from public.profiles pr where pr.id = p.author_id), false)
  end as author_is_official
from public.posts p;

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 3. profile_view: append is_official. Column order matches
-- 0056_profile_view_full.sql exactly, appended after created_at.
-- ============================================================
create or replace view public.profile_view
with (security_invoker = false)
as
select
  p.id,
  p.full_name,
  case when p.show_year_level then p.year_level else null end as year_level,
  p.school,
  p.avatar_url,
  p.bio,
  p.cover_url,
  p.created_at,
  p.is_official
from public.profiles p;

grant select on public.profile_view to authenticated;

-- ============================================================
-- 4. conversations_with_preview: append other_user_is_official.
-- Column order matches 0038_conversation_preview_media_labels.sql
-- exactly, appended after other_user_last_active_at (the last
-- column) — the welcome DM below is most people's first-ever look at
-- this account, so the DM list/header should be able to badge it too.
-- ============================================================
create or replace view public.conversations_with_preview
with (security_invoker = false)
as
select
  c.id as conversation_id,
  c.created_at,
  other.user_id as other_user_id,
  other.full_name as other_user_name,
  coalesce(
    lm.content,
    case
      when lm.audio_url is not null then 'Voice note'
      when lm.media_type = 'video' then 'Video'
      when lm.media_path is not null then 'Photo'
    end
  ) as last_message,
  lm.created_at as last_message_at,
  (
    select count(*)
    from public.messages m
    where m.conversation_id = c.id
      and m.sender_id <> auth.uid()
      and m.created_at > coalesce(mine.last_read_at, 'epoch'::timestamptz)
  ) as unread_count,
  other.avatar_url as other_user_avatar_url,
  other.last_read_at as other_user_last_read_at,
  other.last_active_at as other_user_last_active_at,
  other.is_official as other_user_is_official
from public.conversations c
join public.conversation_participants mine
  on mine.conversation_id = c.id and mine.user_id = auth.uid()
join lateral (
  select cp.user_id, pr.full_name, pr.avatar_url, cp.last_read_at, pr.last_active_at, pr.is_official
  from public.conversation_participants cp
  join public.profiles pr on pr.id = cp.user_id
  where cp.conversation_id = c.id and cp.user_id <> auth.uid()
  limit 1
) other on true
left join lateral (
  select m.content, m.created_at, m.audio_url, m.media_path, m.media_type
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true
order by coalesce(lm.created_at, c.created_at) desc;

grant select on public.conversations_with_preview to authenticated;

-- ============================================================
-- 5. send_welcome_dm — fires once, right after someone finishes
-- onboarding (profiles insert, the same moment complete-profile.tsx
-- writes their row). Skips cleanly if there's no official account
-- yet, or if the new row IS the official account itself (its own
-- onboarding shouldn't DM itself). security definer: the new user's
-- own session is what triggers this, but the message has to be sent
-- AS the official account, not as them — same "the trigger decides
-- the system identity, RLS decides the human one" split used for
-- author snapshots elsewhere.
-- ============================================================
create or replace function public.send_welcome_dm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  official_id uuid;
  conv_id uuid;
begin
  select id into official_id from public.profiles where is_official = true limit 1;

  if official_id is null or official_id = new.id then
    return new;
  end if;

  insert into public.conversations default values returning id into conv_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (conv_id, new.id), (conv_id, official_id);

  insert into public.messages (conversation_id, sender_id, content)
  values (
    conv_id,
    official_id,
    'Welcome to Kuo! This is your whole campus in one place — share on Kasa, find your people in a Kuo, and keep up with what''s happening in Events. If anything ever feels off or you''ve got feedback, just reply here — we read every message.'
  );

  return new;
end;
$$;

drop trigger if exists trg_send_welcome_dm on public.profiles;
create trigger trg_send_welcome_dm
  after insert on public.profiles
  for each row execute function public.send_welcome_dm();
