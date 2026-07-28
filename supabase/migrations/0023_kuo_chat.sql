-- Kuo: real-time threaded chat per Kuo (community). Explicitly modeled
-- on 0011_direct_messages.sql's messages table/RLS/Realtime shape —
-- same delivery mechanism (Postgres Changes on a plain table, not a
-- view — Realtime can't stream view rows), same trust boundary
-- pattern (a BEFORE INSERT trigger overwrites sender identity,
-- exactly like set_message_sender()).
--
-- Two differences from DMs, both required by a multi-member context:
--   1. Membership is already tracked (community_members, from
--      0009/0012), so there's no per-chat participants table to add —
--      "can you read/send" reuses the exact same
--      community_members_select_own policy already proven correct for
--      posts_insert_own's membership check.
--   2. DM messages never snapshot the sender's name (a 1:1 thread only
--      ever has "me" or "the other person", resolved from screen
--      context) — a group chat needs to tell N members apart, and
--      Realtime's INSERT payload only ever contains the raw table row,
--      never a live join, so identity has to be snapshotted onto the
--      row itself for it to be visible instantly on delivery. Same
--      snapshot pattern as comments/stories — chat is NOT anonymous,
--      consistent with how those already work. This does not touch
--      is_anonymous, feed_posts, or any redaction logic anywhere.
-- Run after 0022_kuo_creation_rate_limit.sql.

create table public.kuo_messages (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  sender_display_name text,
  sender_avatar_url text,
  content text not null check (char_length(trim(content)) between 1 and 1000),
  -- One level of threading only: a reply's parent must itself be a
  -- top-level message, enforced below in the insert policy, not just
  -- assumed client-side.
  parent_message_id uuid references public.kuo_messages (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index kuo_messages_community_id_idx on public.kuo_messages (community_id, created_at);
create index kuo_messages_parent_message_id_idx on public.kuo_messages (parent_message_id);

alter table public.kuo_messages enable row level security;

create policy "kuo_messages_select_member" on public.kuo_messages
  for select using (
    exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_messages.community_id and cm.user_id = auth.uid()
    )
  );

create policy "kuo_messages_insert_member" on public.kuo_messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_messages.community_id and cm.user_id = auth.uid()
    )
    and (
      parent_message_id is null
      or exists (
        select 1 from public.kuo_messages parent
        where parent.id = kuo_messages.parent_message_id
          and parent.community_id = kuo_messages.community_id
          and parent.parent_message_id is null
      )
    )
  );

-- Same "never trust client-supplied identity" pattern as
-- set_message_sender()/set_comment_author_snapshot() — overwrites
-- sender_id from auth.uid() and snapshots the current name/avatar,
-- ignoring whatever the client sent for either.
create function public.set_kuo_message_sender()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.sender_id := auth.uid();
  select full_name, avatar_url
    into new.sender_display_name, new.sender_avatar_url
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;

create trigger trg_set_kuo_message_sender
  before insert on public.kuo_messages
  for each row execute function public.set_kuo_message_sender();

-- Main-channel read path: top-level messages with reply_count. Same
-- "read only through the view" pattern as feed_posts/stories_feed —
-- security_invoker=false means it bypasses kuo_messages' own RLS, so
-- the membership check is re-implemented here explicitly (same
-- reasoning as conversations_with_preview re-checking participancy).
create view public.kuo_messages_with_reply_count
with (security_invoker = false)
as
select
  m.id,
  m.community_id,
  m.sender_id,
  m.sender_display_name,
  m.sender_avatar_url,
  m.content,
  m.parent_message_id,
  m.created_at,
  (m.sender_id = auth.uid()) as is_mine,
  (select count(*) from public.kuo_messages r where r.parent_message_id = m.id) as reply_count
from public.kuo_messages m
where m.parent_message_id is null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.created_at asc;

grant select on public.kuo_messages_with_reply_count to authenticated;

-- Realtime: broadcast INSERTs (both new top-level messages and new
-- replies) to subscribed members. Realtime enforces the SELECT policy
-- above per-subscriber, same as it does for public.messages already.
alter publication supabase_realtime add table public.kuo_messages;
