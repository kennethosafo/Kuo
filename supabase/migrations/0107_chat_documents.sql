-- Document messages (PDF, DOCX, …) in DMs and Kuo channels. Mirrors
-- the chat-media architecture (0028) with one deliberate difference:
-- documents are PERSISTENT, not view-once — a past paper or lecture
-- slide stays downloadable for everyone in the conversation forever,
-- like WhatsApp/Telegram document messages. So: same private-bucket +
-- signed-url + membership-gated-read pattern, minus the consumption
-- logic (no viewed_at, no per-member view tracking, no deletion of
-- access after opening).
--
-- The filename doubles as the message's fallback content client-side
-- ('Past paper 2023.pdf'), so inbox previews, quote blocks, and push
-- copy all read sensibly with zero extra work — same trick as
-- 'Shared a Kasa' (0081).
--
-- Run after 0106_tic_tac_toe.sql.

-- ============================================================
-- 1. Columns + consistency + content checks (both tables)
-- ============================================================
alter table public.messages add column document_path text;
alter table public.messages add column document_name text;
alter table public.messages add column document_size bigint;

alter table public.messages drop constraint messages_content_or_media_check;
alter table public.messages add constraint messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
    or shared_post_id is not null
    or shared_event_id is not null
    or shared_profile_id is not null
    or game_id is not null
    or document_path is not null
  );

alter table public.messages drop constraint if exists messages_document_consistency_check;
alter table public.messages add constraint messages_document_consistency_check
  check (
    (document_path is null) = (document_name is null)
    and (document_path is null or document_size is not null)
  );

alter table public.kuo_messages add column document_path text;
alter table public.kuo_messages add column document_name text;
alter table public.kuo_messages add column document_size bigint;

alter table public.kuo_messages drop constraint kuo_messages_content_or_media_check;
alter table public.kuo_messages add constraint kuo_messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
    or shared_profile_id is not null
    or document_path is not null
  );

alter table public.kuo_messages drop constraint if exists kuo_messages_document_consistency_check;
alter table public.kuo_messages add constraint kuo_messages_document_consistency_check
  check (
    (document_path is null) = (document_name is null)
    and (document_path is null or document_size is not null)
  );

-- ============================================================
-- 2. chat_document_can_view — the gate for the bucket's SELECT
-- policy. Like chat_media_can_view (0028) minus consumption: DM
-- documents are readable by either participant forever, Kuo documents
-- by any current member forever. Paths resolve to at most one table
-- (disjoint folder prefixes: conversation_id vs community_id).
-- ============================================================
create or replace function public.chat_document_can_view(path text, requester uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  dm_conversation uuid;
  kuo_community uuid;
begin
  select conversation_id into dm_conversation
  from public.messages
  where document_path = path;

  if found then
    return exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = dm_conversation and cp.user_id = requester
    );
  end if;

  select community_id into kuo_community
  from public.kuo_messages
  where document_path = path;

  if found then
    return exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_community and cm.user_id = requester
    );
  end if;

  return false;
end;
$$;

grant execute on function public.chat_document_can_view(text, uuid) to authenticated;

-- ============================================================
-- 3. chat-documents bucket — PRIVATE, same reasoning as chat-media
-- (0028): access must be enforceable per-request via the SELECT
-- policy, which public buckets can't do. INSERT gates on folder
-- membership exactly like chat-media; every upload is a brand new
-- uniquely-named file, so no UPDATE/DELETE policies are needed.
-- ============================================================
insert into storage.buckets (id, name, public)
values ('chat-documents', 'chat-documents', false)
on conflict (id) do update set public = false;

create policy "chat_documents_insert_authorized" on storage.objects
  for insert with check (
    bucket_id = 'chat-documents'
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

create policy "chat_documents_select_authorized" on storage.objects
  for select using (
    bucket_id = 'chat-documents' and public.chat_document_can_view(name, auth.uid())
  );

-- ============================================================
-- 4. kuo_messages_with_reply_count: append the document columns
-- (trailing, per the CREATE OR REPLACE column-order rule; 0103's
-- recreation is the current definition).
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
  ) as viewed_by_me,
  m.audio_url,
  m.audio_duration_seconds,
  m.pinned_at,
  m.channel_id,
  m.shared_profile_id,
  m.document_path,
  m.document_name,
  m.document_size
from public.kuo_messages m
where m.parent_message_id is null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.created_at asc;

grant select on public.kuo_messages_with_reply_count to authenticated;
