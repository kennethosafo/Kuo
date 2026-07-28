-- Kuo: view-once photo/video messages in both DMs and Kuo chat.
-- Every other media bucket in this app (avatars, covers, posts,
-- stories, community-icons) is a permanent PUBLIC url — public
-- buckets serve bytes with no RLS check at all once the url is known,
-- so they can never give a real "disappears after viewing" guarantee.
-- chat-media is deliberately PRIVATE: the client always needs
-- createSignedUrl(), which still runs through the SELECT policy below,
-- so revoking access after a view is real, not just a UI hide.
-- Run after 0027_kuo_photo_and_member_edit.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027's postmortem — this project has hit that twice).

-- ============================================================
-- 1. messages (DMs): one shared viewed_at per message. A DM only ever
-- has two participants, so "has this been opened" needs no per-viewer
-- table — one timestamp is enough, and once it's set the content is
-- gone for BOTH sides, same as it disappearing from the thread for
-- everyone in Snapchat/WhatsApp once opened.
-- ============================================================
alter table public.messages alter column content drop not null;
alter table public.messages drop constraint if exists messages_content_check;

alter table public.messages add column if not exists media_path text;
alter table public.messages add column if not exists media_type text;
alter table public.messages add column if not exists view_once boolean not null default false;
alter table public.messages add column if not exists viewed_at timestamptz;

alter table public.messages drop constraint if exists messages_media_type_check;
alter table public.messages add constraint messages_media_type_check
  check (media_type is null or media_type in ('image', 'video'));

alter table public.messages drop constraint if exists messages_media_consistency_check;
alter table public.messages add constraint messages_media_consistency_check
  check (
    (media_path is null) = (media_type is null)
    and (view_once = false or media_path is not null)
  );

alter table public.messages drop constraint if exists messages_content_or_media_check;
alter table public.messages add constraint messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
  );

-- ============================================================
-- 2. kuo_messages (group chat): a message is shared by every member,
-- so "opened" can't be one shared flag the way it is for a DM —
-- each member gets their own independent one-time view (per the
-- product decision: WhatsApp-group semantics, not old-Snapchat
-- gone-after-first-open semantics). Tracked in the new
-- kuo_message_views table below, mirroring the existing
-- last_read_at-on-a-membership-row pattern used everywhere else in
-- this project for "have I seen this" state.
-- ============================================================
alter table public.kuo_messages alter column content drop not null;
alter table public.kuo_messages drop constraint if exists kuo_messages_content_check;

alter table public.kuo_messages add column if not exists media_path text;
alter table public.kuo_messages add column if not exists media_type text;
alter table public.kuo_messages add column if not exists view_once boolean not null default false;

alter table public.kuo_messages drop constraint if exists kuo_messages_media_type_check;
alter table public.kuo_messages add constraint kuo_messages_media_type_check
  check (media_type is null or media_type in ('image', 'video'));

alter table public.kuo_messages drop constraint if exists kuo_messages_media_consistency_check;
alter table public.kuo_messages add constraint kuo_messages_media_consistency_check
  check (
    (media_path is null) = (media_type is null)
    and (view_once = false or media_path is not null)
  );

alter table public.kuo_messages drop constraint if exists kuo_messages_content_or_media_check;
alter table public.kuo_messages add constraint kuo_messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
  );

create table if not exists public.kuo_message_views (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.kuo_messages (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (message_id, viewer_id)
);

create index if not exists kuo_message_views_message_id_idx on public.kuo_message_views (message_id);
create index if not exists kuo_message_views_viewer_id_idx on public.kuo_message_views (viewer_id);

alter table public.kuo_message_views enable row level security;

-- Only your own view records — enough for the client to know what it
-- has already consumed. No insert policy: rows are only ever written
-- by mark_kuo_message_viewed() below (SECURITY DEFINER), never
-- directly by the client, same "no insert policy, RPC-only" posture
-- as get_or_create_dm()/conversation_participants.
drop policy if exists "kuo_message_views_select_own" on public.kuo_message_views;
create policy "kuo_message_views_select_own" on public.kuo_message_views
  for select using (viewer_id = auth.uid());

-- ============================================================
-- 3. mark_*_viewed RPCs — the ONLY way viewed_at/kuo_message_views
-- get written. Doing this as an RPC rather than a client .update()
-- lets us atomically enforce "not the sender" and "not already
-- viewed" server-side, matching the "never trust the client" posture
-- used throughout this project (set_message_sender, etc.) — a client
-- could otherwise mark its own sent message as viewed, or re-mark an
-- already-viewed one to defeat the one-time guarantee.
-- ============================================================
create or replace function public.mark_dm_message_viewed(target_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  msg record;
begin
  select id, conversation_id, sender_id, view_once, viewed_at
    into msg
    from public.messages
    where id = target_message_id;

  if not found then
    raise exception 'Message not found';
  end if;

  if msg.view_once is not true then
    raise exception 'Message is not view-once';
  end if;

  if msg.sender_id = auth.uid() then
    raise exception 'Cannot consume your own message';
  end if;

  if msg.viewed_at is not null then
    raise exception 'Message already viewed';
  end if;

  if not exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = msg.conversation_id and cp.user_id = auth.uid()
  ) then
    raise exception 'Not a participant in this conversation';
  end if;

  update public.messages set viewed_at = now() where id = target_message_id;
end;
$$;

grant execute on function public.mark_dm_message_viewed(uuid) to authenticated;

create or replace function public.mark_kuo_message_viewed(target_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  msg record;
begin
  select id, community_id, sender_id, view_once
    into msg
    from public.kuo_messages
    where id = target_message_id;

  if not found then
    raise exception 'Message not found';
  end if;

  if msg.view_once is not true then
    raise exception 'Message is not view-once';
  end if;

  if msg.sender_id = auth.uid() then
    raise exception 'Cannot consume your own message';
  end if;

  if not exists (
    select 1 from public.community_members cm
    where cm.community_id = msg.community_id and cm.user_id = auth.uid()
  ) then
    raise exception 'Not a member of this Kuo';
  end if;

  insert into public.kuo_message_views (message_id, viewer_id)
  values (target_message_id, auth.uid())
  on conflict (message_id, viewer_id) do nothing;
end;
$$;

grant execute on function public.mark_kuo_message_viewed(uuid) to authenticated;

-- ============================================================
-- 4. chat_media_can_view — the single gate the chat-media storage
-- bucket's SELECT policy defers to. Looks the path up in whichever of
-- messages/kuo_messages actually has it (a path only ever belongs to
-- one, since both use disjoint folder prefixes: conversation_id vs
-- community_id), then applies that table's own consumption rule.
-- SECURITY DEFINER so it can read across both tables regardless of
-- the caller's own row-level access, same reasoning as
-- kuo_message_is_top_level from 0026.
-- ============================================================
create or replace function public.chat_media_can_view(path text, requester uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  dm_sender uuid;
  dm_viewed_at timestamptz;
  dm_conversation uuid;
  kuo_id uuid;
  kuo_sender uuid;
  kuo_community uuid;
begin
  select sender_id, viewed_at, conversation_id
    into dm_sender, dm_viewed_at, dm_conversation
    from public.messages
    where media_path = path;

  if found then
    -- Once viewed_at is set, gone for both sides — including the
    -- sender, who can preview their own send right up until the
    -- recipient consumes it, then loses access too.
    if dm_viewed_at is not null then
      return false;
    end if;
    return exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = dm_conversation and cp.user_id = requester
    );
  end if;

  select id, sender_id, community_id
    into kuo_id, kuo_sender, kuo_community
    from public.kuo_messages
    where media_path = path;

  if found then
    -- The sender can always re-open their own send; every other
    -- member gets exactly one look, tracked in kuo_message_views.
    if kuo_sender = requester then
      return true;
    end if;
    if exists (
      select 1 from public.kuo_message_views v
      where v.message_id = kuo_id and v.viewer_id = requester
    ) then
      return false;
    end if;
    return exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_community and cm.user_id = requester
    );
  end if;

  return false;
end;
$$;

grant execute on function public.chat_media_can_view(text, uuid) to authenticated;

-- ============================================================
-- 5. chat-media storage bucket. PRIVATE — see the note at the top of
-- this file for why. Folder-keyed on conversation_id (DMs) or
-- community_id (Kuo), same folder-prefix pattern as community-icons.
-- INSERT only needs a membership/participancy check (no SELECT+UPDATE
-- needed the way avatars did — every upload here is upsert:false,
-- a brand new uniquely-named file every time, never overwritten).
-- ============================================================
insert into storage.buckets (id, name, public)
values ('chat-media', 'chat-media', false)
on conflict (id) do update set public = false;

drop policy if exists "chat_media_insert_authorized" on storage.objects;
create policy "chat_media_insert_authorized" on storage.objects
  for insert with check (
    bucket_id = 'chat-media'
    and (
      exists (
        select 1 from public.conversation_participants cp
        where cp.conversation_id = ((storage.foldername(name))[1])::uuid and cp.user_id = auth.uid()
      )
      or exists (
        select 1 from public.community_members cm
        where cm.community_id = ((storage.foldername(name))[1])::uuid and cm.user_id = auth.uid()
      )
    )
  );

drop policy if exists "chat_media_select_authorized" on storage.objects;
create policy "chat_media_select_authorized" on storage.objects
  for select using (
    bucket_id = 'chat-media' and public.chat_media_can_view(name, auth.uid())
  );

-- ============================================================
-- 6. kuo_messages_with_reply_count: append media columns + a
-- per-caller viewed_by_me (mirrors messages.viewed_at's role for DMs,
-- but computed from kuo_message_views since it's per-member here).
-- Column order matches 0027_kuo_photo_and_member_edit.sql exactly,
-- new columns appended after reply_count.
-- ============================================================
create or replace view public.kuo_messages_with_reply_count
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
  (select count(*) from public.kuo_messages r where r.parent_message_id = m.id) as reply_count,
  m.media_path,
  m.media_type,
  m.view_once,
  (
    m.sender_id = auth.uid()
    or exists (
      select 1 from public.kuo_message_views v
      where v.message_id = m.id and v.viewer_id = auth.uid()
    )
  ) as viewed_by_me
from public.kuo_messages m
where m.parent_message_id is null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.created_at asc;

grant select on public.kuo_messages_with_reply_count to authenticated;
