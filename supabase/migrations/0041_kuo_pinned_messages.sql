-- Kuo: Task 3 — pinned messages in Kuo chat. A nullable `pinned_at`
-- (not a plain boolean) mirrors the last_read_at/read_at pattern
-- already used throughout this schema: not-null doubles as the flag,
-- and gives natural chronological ordering for the pinned list for
-- free. `pinned_by` records who pinned it, same spirit as the
-- Spotlight comparison in the request (an admin-curated highlight,
-- worth attributing).
--
-- Permissions: kuo_messages had NO update policy at all before this —
-- messages were always insert-once. This adds exactly one, scoped to
-- owner/admin (reusing the exact role-check shape from
-- 0033_kuo_privacy_and_invites.sql), and a BEFORE UPDATE trigger that
-- rejects changes to any column other than pinned_at/pinned_by —
-- without it, this same UPDATE policy would double as a backdoor for
-- an admin to silently rewrite someone else's message content, which
-- is not what "pin" is supposed to mean.
--
-- Run after 0040_search.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028/0031's postmortems).

alter table public.kuo_messages add column if not exists pinned_at timestamptz;
alter table public.kuo_messages add column if not exists pinned_by uuid references public.profiles (id) on delete set null;

create index if not exists kuo_messages_pinned_idx on public.kuo_messages (community_id, pinned_at desc) where pinned_at is not null;

drop policy if exists "kuo_messages_update_pin_admin" on public.kuo_messages;
create policy "kuo_messages_update_pin_admin" on public.kuo_messages
  for update using (
    exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_messages.community_id and cm.user_id = auth.uid() and cm.role in ('owner', 'admin')
    )
  ) with check (
    exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_messages.community_id and cm.user_id = auth.uid() and cm.role in ('owner', 'admin')
    )
  );

create or replace function public.guard_kuo_message_pin_only_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.content is distinct from old.content
    or new.sender_id is distinct from old.sender_id
    or new.sender_display_name is distinct from old.sender_display_name
    or new.sender_avatar_url is distinct from old.sender_avatar_url
    or new.media_path is distinct from old.media_path
    or new.media_type is distinct from old.media_type
    or new.view_once is distinct from old.view_once
    or new.parent_message_id is distinct from old.parent_message_id
    or new.audio_url is distinct from old.audio_url
    or new.audio_duration_seconds is distinct from old.audio_duration_seconds
    or new.community_id is distinct from old.community_id
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Only pinned_at/pinned_by may be changed on an existing Kuo message';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_kuo_message_pin_only_update on public.kuo_messages;
create trigger trg_guard_kuo_message_pin_only_update
  before update on public.kuo_messages
  for each row execute function public.guard_kuo_message_pin_only_update();

-- ============================================================
-- kuo_pinned_messages — read path for the Pinned section. Raw table
-- read would work fine RLS-wise (kuo_messages_select_member already
-- covers it), but a view keeps the "who pinned it" name lookup in one
-- place rather than every caller re-joining profiles by hand.
-- ============================================================
create or replace view public.kuo_pinned_messages
with (security_invoker = false)
as
select
  m.id,
  m.community_id,
  m.sender_id,
  m.sender_display_name,
  m.sender_avatar_url,
  m.content,
  m.media_path,
  m.media_type,
  m.audio_url,
  m.audio_duration_seconds,
  m.created_at,
  m.pinned_at,
  m.pinned_by,
  pinner.full_name as pinned_by_name
from public.kuo_messages m
left join public.profiles pinner on pinner.id = m.pinned_by
where m.pinned_at is not null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.pinned_at desc;

grant select on public.kuo_pinned_messages to authenticated;

-- ============================================================
-- kuo_messages_with_reply_count: append pinned_at after
-- audio_duration_seconds, the last column as of
-- 0034_voice_notes_chat.sql — the main channel list needs to know
-- which messages are already pinned (to show "Unpin" vs "Pin" and a
-- pin indicator) without a second query per message.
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
  m.pinned_at
from public.kuo_messages m
where m.parent_message_id is null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.created_at asc;

grant select on public.kuo_messages_with_reply_count to authenticated;
