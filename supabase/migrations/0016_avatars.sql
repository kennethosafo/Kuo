-- Kuo: profile photos.
--
-- ANONYMITY NOTE (read this before touching any of the redacted
-- fields below): avatar_url is snapshotted onto posts/comments/
-- stories at write time, exactly like author_display_name/
-- author_year_level/author_school already are. On feed_posts it goes
-- through the *exact same* `case when p.is_anonymous then null else
-- ... end` redaction as those fields — an anonymous post's avatar
-- must never reach the client, for the same reason its name doesn't.
-- Comments and Stories were never anonymous to begin with (documented
-- in 0001_init.sql and 0010_stories.sql respectively), so their
-- avatar_url is unredacted, consistent with how their name/year_level
-- already work.
-- Run after 0015_user_created_communities.sql.

alter table public.profiles add column avatar_url text;

-- ============================================================
-- 1. posts: snapshot avatar_url, redacted downstream in feed_posts
-- ============================================================
alter table public.posts add column author_avatar_url text;

create or replace function public.set_post_author_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();

  if new.category in ('confession', 'anonymous_advice') then
    new.is_anonymous := true;
  end if;

  select full_name, year_level, school, avatar_url
    into new.author_display_name, new.author_year_level, new.author_school, new.author_avatar_url
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;

-- ============================================================
-- 2. comments: snapshot avatar_url, never redacted (comments aren't
-- anonymous, same as author_display_name/author_year_level already)
-- ============================================================
alter table public.comments add column author_avatar_url text;

create or replace function public.set_comment_author_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();
  select full_name, year_level, avatar_url
    into new.author_display_name, new.author_year_level, new.author_avatar_url
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;

-- ============================================================
-- 3. stories: snapshot avatar_url, never redacted (stories aren't
-- anonymous either, same posture as comments)
-- ============================================================
alter table public.stories add column author_avatar_url text;

create or replace function public.set_story_author_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();
  select full_name, year_level, avatar_url
    into new.author_display_name, new.author_year_level, new.author_avatar_url
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;

-- ============================================================
-- 4. feed_posts: append author_avatar_url, redacted like the other
-- author fields. Column order matches 0009_communities.sql exactly,
-- with only this one new trailing column added after community_id —
-- CREATE OR REPLACE VIEW errors if any existing column is reordered.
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
  case when p.is_anonymous then null else p.author_year_level end as author_year_level,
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
  case when p.is_anonymous then null else p.author_avatar_url end as author_avatar_url
from public.posts p;

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 5. stories_feed: append author_avatar_url. Column order matches
-- 0010_stories.sql exactly, new column appended after viewed_by_me.
-- ============================================================
create or replace view public.stories_feed
with (security_invoker = false)
as
select
  s.id,
  s.author_id,
  s.author_display_name,
  s.author_year_level,
  s.image_url,
  s.created_at,
  s.expires_at,
  (s.author_id = auth.uid()) as is_mine,
  exists (
    select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = auth.uid()
  ) as viewed_by_me,
  s.author_avatar_url
from public.stories s
where s.expires_at > now()
order by s.created_at asc;

grant select on public.stories_feed to authenticated;

-- ============================================================
-- 6. profiles_search: append avatar_url. Column order matches
-- 0014_profile_search.sql exactly, new column appended at the end.
-- ============================================================
create or replace view public.profiles_search
with (security_invoker = false)
as
select id, full_name, year_level, school, avatar_url
from public.profiles
where id <> auth.uid();

grant select on public.profiles_search to authenticated;

-- ============================================================
-- 7. conversations_with_preview: append other_user_avatar_url.
-- Column order matches 0011_direct_messages.sql exactly, new column
-- appended after unread_count. The lateral "other" subquery now also
-- selects avatar_url so it's available to project.
-- ============================================================
create or replace view public.conversations_with_preview
with (security_invoker = false)
as
select
  c.id as conversation_id,
  c.created_at,
  other.user_id as other_user_id,
  other.full_name as other_user_name,
  lm.content as last_message,
  lm.created_at as last_message_at,
  (
    select count(*)
    from public.messages m
    where m.conversation_id = c.id
      and m.sender_id <> auth.uid()
      and m.created_at > coalesce(mine.last_read_at, 'epoch'::timestamptz)
  ) as unread_count,
  other.avatar_url as other_user_avatar_url
from public.conversations c
join public.conversation_participants mine
  on mine.conversation_id = c.id and mine.user_id = auth.uid()
join lateral (
  select cp.user_id, pr.full_name, pr.avatar_url
  from public.conversation_participants cp
  join public.profiles pr on pr.id = cp.user_id
  where cp.conversation_id = c.id and cp.user_id <> auth.uid()
  limit 1
) other on true
left join lateral (
  select m.content, m.created_at
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true
order by coalesce(lm.created_at, c.created_at) desc;

grant select on public.conversations_with_preview to authenticated;

-- ============================================================
-- 8. get_post_likers: add avatar_url to the returned columns. This is
-- a function, not a view — CREATE OR REPLACE FUNCTION can't change an
-- existing RETURNS TABLE shape, so it has to be dropped first.
-- ============================================================
drop function if exists public.get_post_likers(uuid);

create function public.get_post_likers(target_post_id uuid)
returns table (user_id uuid, full_name text, year_level text, avatar_url text)
language sql
security definer
set search_path = public
as $$
  select pr.id, pr.full_name, pr.year_level, pr.avatar_url
  from public.likes l
  join public.profiles pr on pr.id = l.user_id
  join public.posts p on p.id = l.post_id
  where l.post_id = target_post_id
    and public.post_likers_visible(p)
  order by l.created_at desc;
$$;

grant execute on function public.get_post_likers(uuid) to authenticated;

-- ============================================================
-- 9. avatars storage bucket. Owner-column-based RLS from the start
-- (see 0013_storage_owner_based_policies.sql for why — same posture,
-- though avatars aren't an anonymity concern since they're always
-- shown attached to your real identity, never on an anonymous post).
-- Filenames aren't randomized here on purpose: a stable per-user path
-- with upsert lets re-uploading replace the old avatar in place
-- instead of accumulating orphaned files.
-- ============================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "avatars_insert_own" on storage.objects
  for insert with check (bucket_id = 'avatars' and owner = auth.uid());

create policy "avatars_update_own" on storage.objects
  for update using (bucket_id = 'avatars' and owner = auth.uid());

create policy "avatars_delete_own" on storage.objects
  for delete using (bucket_id = 'avatars' and owner = auth.uid());
