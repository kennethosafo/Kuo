-- ============================================================
-- Story reactions — private, ephemeral, six-emoji reactions to a
-- Story. Deliberately NOT modeled like posts.likes (a public count
-- anyone can see): the whole point here is no public social score.
-- One reaction per viewer per story (unique constraint below), sent
-- via upsert so "changing it replaces the prior one" is just an
-- ON CONFLICT DO UPDATE, no separate update endpoint needed. Expires
-- with the story via ON DELETE CASCADE — nothing extra to clean up
-- when a story is deleted or hits its 24h expiry.
-- ============================================================

create table public.story_reactions (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories (id) on delete cascade,
  reactor_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '🔥', '👏', '😮', '💯')),
  created_at timestamptz not null default now(),
  unique (story_id, reactor_id)
);

create index story_reactions_story_id_idx on public.story_reactions (story_id);

alter table public.story_reactions enable row level security;

-- stories has NO select policy on the raw table (see 0010_stories.sql
-- and delete_story's own header comment on this) — which means a
-- plain policy expression here subquerying stories directly, e.g.
-- `exists (select 1 from stories s where ...)`, would ALWAYS see zero
-- rows for every caller, including the story's own author, since a
-- policy expression runs with the querying role's own (invoker)
-- rights and is therefore still subject to stories' own RLS. Confirmed
-- empirically in a rolled-back local transaction before writing these
-- policies this way. SECURITY DEFINER helpers below sidestep that the
-- same way is_blocked_either_way already does for blocks — each
-- returns only a boolean/id, never row contents, so bypassing RLS
-- inside them can't be used to enumerate anything.
create or replace function public.story_author_id(target_story_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select author_id from public.stories where id = target_story_id;
$$;

create or replace function public.story_is_reactable(target_story_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.stories s
    where s.id = target_story_id
      and s.expires_at > now()
      and not public.is_blocked_either_way(s.author_id)
  );
$$;

revoke all on function public.story_author_id(uuid) from public;
grant execute on function public.story_author_id(uuid) to authenticated;
revoke all on function public.story_is_reactable(uuid) from public;
grant execute on function public.story_is_reactable(uuid) to authenticated;

-- Only the reactor themselves (so the tray can show "you reacted with
-- X" and an upsert's ON CONFLICT path has the SELECT visibility it
-- needs on their own existing row) or the story's own author can see
-- a reaction row. Nobody else — not other viewers, not a public count.
create policy "story_reactions_select_own_or_authored" on public.story_reactions
  for select using (
    reactor_id = auth.uid()
    or public.story_author_id(story_id) = auth.uid()
  );

-- Same is_blocked_either_way + current_user_is_banned + not-expired
-- checks stories_insert_own and story_views already apply elsewhere —
-- a banned or blocked-either-way viewer can't react, and a reaction
-- can't be backdated onto a story that's already gone.
create policy "story_reactions_insert_own" on public.story_reactions
  for insert with check (
    reactor_id = auth.uid()
    and not public.current_user_is_banned()
    and public.story_is_reactable(story_id)
  );

create policy "story_reactions_update_own" on public.story_reactions
  for update using (reactor_id = auth.uid())
  with check (
    reactor_id = auth.uid()
    and not public.current_user_is_banned()
    and public.story_is_reactable(story_id)
  );

-- ============================================================
-- notifications: a new 'story_reaction' type, plus story_id and
-- emoji columns. emoji is stored as a snapshot at notify time (same
-- posture as post_preview/comment_preview being left(content, 140)
-- snapshots) rather than joined live from story_reactions — the
-- reactor may have since changed their reaction to something else by
-- the time the recipient opens this notification.
-- ============================================================

alter table public.notifications add column if not exists story_id uuid references public.stories (id) on delete cascade;
alter table public.notifications add column if not exists emoji text;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like', 'comment', 'reply', 'mention', 'kuo_message', 'connection_request', 'connection_accepted', 'story_reaction'));

-- Fires on both a fresh reaction and a changed one (the WHEN clause on
-- the update trigger below skips a no-op re-send of the same emoji) —
-- same "lighter-weight signal, skip on mentions_only" posture as
-- notify_like.
create or replace function public.notify_story_reaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  story_author uuid;
begin
  select author_id into story_author from public.stories where id = new.story_id;

  if story_author is null or story_author = new.reactor_id then
    return new;
  end if;

  if exists (select 1 from public.profiles where id = story_author and mentions_only) then
    return new;
  end if;

  insert into public.notifications (recipient_id, actor_id, type, story_id, emoji)
  values (story_author, new.reactor_id, 'story_reaction', new.story_id, new.emoji);

  return new;
end;
$$;

drop trigger if exists trg_notify_story_reaction_insert on public.story_reactions;
create trigger trg_notify_story_reaction_insert
  after insert on public.story_reactions
  for each row execute function public.notify_story_reaction();

drop trigger if exists trg_notify_story_reaction_update on public.story_reactions;
create trigger trg_notify_story_reaction_update
  after update on public.story_reactions
  for each row
  when (new.emoji is distinct from old.emoji)
  execute function public.notify_story_reaction();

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
  left(km.content, 140) as kuo_message_preview,
  n.story_id,
  n.emoji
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
-- story_reactions_for_author — the author's own "who reacted" sheet.
-- Same read-through-a-view posture as feed_posts/stories_feed; the
-- real boundary is the `where s.author_id = auth.uid()` clause, not
-- security_invoker (matches feed_posts' own reasoning: this exposes
-- reactor names/avatars to their legitimate audience of exactly one —
-- the story's own author — never to other viewers or reactors).
-- ============================================================
create or replace view public.story_reactions_for_author
with (security_invoker = false)
as
select
  r.id,
  r.story_id,
  r.emoji,
  r.created_at,
  r.reactor_id,
  p.full_name as reactor_display_name,
  p.avatar_url as reactor_avatar_url
from public.story_reactions r
join public.stories s on s.id = r.story_id
join public.profiles p on p.id = r.reactor_id
where s.author_id = auth.uid()
order by r.created_at desc;

grant select on public.story_reactions_for_author to authenticated;
