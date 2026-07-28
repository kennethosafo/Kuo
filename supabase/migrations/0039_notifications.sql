-- Kuo: notification engine (Task 1 of the notifications/search/pins/
-- channels request). Likes, comments, replies, @mentions (in posts,
-- comments, and Kuo messages), and general Kuo-chat activity all
-- generate a row in `notifications`, created by AFTER INSERT triggers
-- (SECURITY DEFINER, same posture as the author-snapshot triggers
-- elsewhere — a regular user has no INSERT policy on `notifications`
-- at all, it's only ever written by these functions).
--
-- Scoping decisions made here (documented since the request explicitly
-- left "extend as needed" judgment calls to me):
--
--   - No 'kuo_invite' type. Invites in this app are shareable codes/
--     links (join_kuo_by_invite_code), not directed at a specific
--     user — there's no event to hang that notification off of. Left
--     out rather than wiring up a type nothing ever creates.
--   - 'reply' is its own type, distinct from 'comment': a top-level
--     comment notifies the POST author; a reply notifies the PARENT
--     COMMENT's author — different recipients, worth distinguishing
--     in the UI ("replied to your comment" vs "commented on your
--     Kasa").
--   - kuo_message fan-out (notifying every other member) only fires
--     for TOP-LEVEL channel messages, not thread replies — threads
--     already have a natural low-noise ceiling (one level deep, per
--     0023), but fanning every reply out to every member on top of
--     that would make muting a Kuo meaningless within days. Mentions
--     still work at any depth, replies included — see notify_mentions.
--   - "Mute a Kasa thread" is checked for comment/reply notifications
--     only, not likes — a like is a lighter-weight signal than
--     "someone typed more words in this thread," which is what people
--     actually mean when they want a thread to stop bothering them.
--
-- Anonymity: comments (and therefore replies/mentions inside them) are
-- NEVER anonymous regardless of the parent post's category — no
-- identity to redact there. The one real risk is a 'mention'
-- notification surfacing the ANONYMOUS POST AUTHOR's identity to a
-- third party who got @mentioned in a comment on that post — so
-- notifications_feed below deliberately never joins/exposes the
-- post's author at all, only the post's own content (never secret,
-- only the author's name is) and the actor who liked/commented/
-- mentioned (never anonymous in the first place). A 'like'/'comment'/
-- 'reply' notification's recipient is always the post's own author
-- (RLS restricts every row to recipient_id = auth.uid()), so there's
-- no third party in that path to leak to.
--
-- Run after 0038_conversation_preview_media_labels.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028/0031's postmortems).

-- ============================================================
-- 1. notifications
-- ============================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  -- Null reserved for future system notifications (nothing creates
  -- those yet — every current type has a real actor).
  actor_id uuid references public.profiles (id) on delete cascade,
  type text not null check (type in ('like', 'comment', 'reply', 'mention', 'kuo_message')),
  post_id uuid references public.posts (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete cascade,
  community_id uuid references public.communities (id) on delete cascade,
  kuo_message_id uuid references public.kuo_messages (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_recipient_created_idx
  on public.notifications (recipient_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select using (recipient_id = auth.uid());

-- Bulk "mark everything read on open" (see use-notifications.ts),
-- same shape as conversation_participants.last_read_at elsewhere —
-- no per-row insert policy, rows are only ever created by the
-- SECURITY DEFINER trigger functions below.
drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

-- ============================================================
-- 2. notification_mutes — one row is EITHER a muted Kuo OR a muted
-- Kasa thread, never both (mirrors the audio_url/media_path mutual-
-- exclusion check style already used elsewhere). Partial unique
-- indexes rather than a plain UNIQUE(user_id, community_id, post_id):
-- with one column always null, a naive unique constraint wouldn't
-- actually prevent duplicate mutes of the same target (NULL <> NULL).
-- ============================================================
create table if not exists public.notification_mutes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  community_id uuid references public.communities (id) on delete cascade,
  post_id uuid references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint notification_mutes_one_target check (
    (community_id is not null and post_id is null)
    or (community_id is null and post_id is not null)
  )
);

create unique index if not exists notification_mutes_community_unique
  on public.notification_mutes (user_id, community_id) where community_id is not null;
create unique index if not exists notification_mutes_post_unique
  on public.notification_mutes (user_id, post_id) where post_id is not null;

alter table public.notification_mutes enable row level security;

drop policy if exists "notification_mutes_select_own" on public.notification_mutes;
create policy "notification_mutes_select_own" on public.notification_mutes
  for select using (user_id = auth.uid());

drop policy if exists "notification_mutes_insert_own" on public.notification_mutes;
create policy "notification_mutes_insert_own" on public.notification_mutes
  for insert with check (user_id = auth.uid());

drop policy if exists "notification_mutes_delete_own" on public.notification_mutes;
create policy "notification_mutes_delete_own" on public.notification_mutes
  for delete using (user_id = auth.uid());

-- ============================================================
-- 3. Mentions-only mode: a GLOBAL default (profiles.mentions_only)
-- plus a PER-KUO override (community_members.mentions_only) — a
-- Discord-style two-level setting, e.g. "notify me normally
-- everywhere except this one loud Kuo, mentions only there."
-- Both already covered by existing self-update RLS
-- (profiles_update_own / community_members_update_own from
-- 0001/0024) — no new policies needed.
-- ============================================================
alter table public.profiles add column if not exists mentions_only boolean not null default false;
alter table public.community_members add column if not exists mentions_only boolean not null default false;

-- ============================================================
-- 4. notify_mentions — shared by posts/comments/kuo_messages. A
-- mention is "@" followed by a run of word characters, matched
-- (case-insensitively, spaces stripped) against profiles.full_name —
-- there's no separate @handle/username field in this schema, so a
-- mention is typed as one unbroken token (e.g. "@KwameOsei"). Always
-- fires regardless of any mute/mentions-only setting — that's the
-- entire point of mentions-only mode existing as an override.
-- ============================================================
create or replace function public.notify_mentions(
  message_content text,
  actor uuid,
  target_post_id uuid,
  target_comment_id uuid,
  target_community_id uuid,
  target_kuo_message_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  token text;
  mentioned_id uuid;
begin
  if message_content is null then
    return;
  end if;

  for token in
    select distinct lower((regexp_matches(message_content, '@(\w+)', 'g'))[1])
  loop
    select id into mentioned_id
    from public.profiles
    where lower(replace(full_name, ' ', '')) = token
    limit 1;

    if mentioned_id is null or mentioned_id = actor then
      continue;
    end if;

    -- Skip a Kuo-message mention of someone who isn't actually a
    -- member — they have no way to see the message either way.
    if target_community_id is not null and not exists (
      select 1 from public.community_members
      where community_id = target_community_id and user_id = mentioned_id
    ) then
      continue;
    end if;

    insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id, community_id, kuo_message_id)
    values (mentioned_id, actor, 'mention', target_post_id, target_comment_id, target_community_id, target_kuo_message_id);
  end loop;
end;
$$;

-- ============================================================
-- 5. notify_like
-- ============================================================
create or replace function public.notify_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_author uuid;
begin
  select author_id into post_author from public.posts where id = new.post_id;

  if post_author is null or post_author = new.user_id then
    return new;
  end if;

  if exists (select 1 from public.profiles where id = post_author and mentions_only) then
    return new;
  end if;

  insert into public.notifications (recipient_id, actor_id, type, post_id)
  values (post_author, new.user_id, 'like', new.post_id);

  return new;
end;
$$;

drop trigger if exists trg_notify_like on public.likes;
create trigger trg_notify_like
  after insert on public.likes
  for each row execute function public.notify_like();

-- ============================================================
-- 6. notify_comment — handles top-level "comment" (notifies the
-- post's author), nested "reply" (notifies the parent comment's
-- author), and mention detection at any depth.
-- ============================================================
create or replace function public.notify_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recipient uuid;
  notif_type text;
  is_muted boolean;
begin
  if new.parent_comment_id is null then
    select author_id into recipient from public.posts where id = new.post_id;
    notif_type := 'comment';
  else
    select author_id into recipient from public.comments where id = new.parent_comment_id;
    notif_type := 'reply';
  end if;

  if recipient is not null and recipient <> new.author_id then
    is_muted := exists (select 1 from public.profiles where id = recipient and mentions_only)
      or exists (
        select 1 from public.notification_mutes
        where user_id = recipient and post_id = new.post_id
      );

    if not is_muted then
      insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
      values (recipient, new.author_id, notif_type, new.post_id, new.id);
    end if;
  end if;

  perform public.notify_mentions(new.content, new.author_id, new.post_id, new.id, null, null);

  return new;
end;
$$;

drop trigger if exists trg_notify_comment on public.comments;
create trigger trg_notify_comment
  after insert on public.comments
  for each row execute function public.notify_comment();

-- ============================================================
-- 6b. notify_post — a mention can also be typed directly into a
-- post's own content, not just a comment. But a post's "actor" IS its
-- own author, and posts (unlike comments) CAN be anonymous — so
-- unlike notify_comment, this one explicitly skips mention-scanning
-- entirely when is_anonymous, rather than ever setting actor_id to a
-- real profile id that would deanonymize the author to whoever they
-- mentioned. No "comment"/"reply" notification here — a post has no
-- notion of "commenting on itself."
-- ============================================================
create or replace function public.notify_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_anonymous then
    return new;
  end if;

  perform public.notify_mentions(new.content, new.author_id, new.id, null, null, null);
  return new;
end;
$$;

drop trigger if exists trg_notify_post on public.posts;
create trigger trg_notify_post
  after insert on public.posts
  for each row execute function public.notify_post();

-- ============================================================
-- 7. notify_kuo_message — fans a "kuo_message" notification out to
-- every OTHER member for top-level channel messages only (see the
-- header note on why thread replies are excluded from the fan-out),
-- respecting each member's own global/per-Kuo mentions-only setting
-- and their own Kuo mute. Mention detection runs at any depth.
-- ============================================================
create or replace function public.notify_kuo_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  member record;
begin
  if new.parent_message_id is null then
    for member in
      select cm.user_id, cm.mentions_only as kuo_mentions_only, p.mentions_only as global_mentions_only
      from public.community_members cm
      join public.profiles p on p.id = cm.user_id
      where cm.community_id = new.community_id and cm.user_id <> new.sender_id
    loop
      if member.global_mentions_only or member.kuo_mentions_only then
        continue;
      end if;

      if exists (
        select 1 from public.notification_mutes
        where user_id = member.user_id and community_id = new.community_id
      ) then
        continue;
      end if;

      insert into public.notifications (recipient_id, actor_id, type, community_id, kuo_message_id)
      values (member.user_id, new.sender_id, 'kuo_message', new.community_id, new.id);
    end loop;
  end if;

  perform public.notify_mentions(new.content, new.sender_id, null, null, new.community_id, new.id);

  return new;
end;
$$;

drop trigger if exists trg_notify_kuo_message on public.kuo_messages;
create trigger trg_notify_kuo_message
  after insert on public.kuo_messages
  for each row execute function public.notify_kuo_message();

-- ============================================================
-- 8. notifications_feed — the only read path (same "view, not the
-- raw table" posture as feed_posts). Deliberately never joins the
-- post's author/is_anonymous — post content itself is never secret,
-- only the author's identity is, and that's not needed for anything
-- rendered here. actor_display_name is always safe to show: liking/
-- commenting/mentioning are never anonymous acts.
-- ============================================================
create or replace view public.notifications_feed
with (security_invoker = false)
as
select
  n.id,
  n.type,
  n.read_at,
  n.created_at,
  n.actor_id,
  actor.full_name as actor_display_name,
  actor.avatar_url as actor_avatar_url,
  n.post_id,
  left(p.content, 140) as post_preview,
  n.comment_id,
  left(c.content, 140) as comment_preview,
  n.community_id,
  comm.name as community_name,
  n.kuo_message_id,
  left(km.content, 140) as kuo_message_preview
from public.notifications n
left join public.profiles actor on actor.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.communities comm on comm.id = n.community_id
left join public.kuo_messages km on km.id = n.kuo_message_id
where n.recipient_id = auth.uid()
order by n.created_at desc;

grant select on public.notifications_feed to authenticated;

-- ============================================================
-- 9. feed_posts: append is_thread_muted (the viewer's own "mute this
-- Kasa thread" status) after audio_duration_seconds, the last column
-- as of 0035_voice_notes_posts_comments.sql — same per-viewer-boolean
-- shape as liked_by_me/bookmarked_by_me already in this view, so
-- PostCard's menu has it without a separate fetch.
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
  ) as is_thread_muted
from public.posts p;

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 10. communities_with_membership: append is_muted + my_mentions_only
-- (the viewer's own settings for this Kuo) after invite_code, the
-- last column as of 0033_kuo_privacy_and_invites.sql.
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
  ) as my_mentions_only
from public.communities c
where
  c.visibility = 'public'
  or exists (
    select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
  )
order by c.name asc;

grant select on public.communities_with_membership to authenticated;
