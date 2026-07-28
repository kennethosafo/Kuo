-- Kuo: voice channels (Stage 1 — schema + join/leave only, no
-- mute/host-controls/live-indicator yet; those come in later
-- migrations once this stage is confirmed working end-to-end).
--
-- LiveKit itself is the source of truth for who's actually connected
-- and transmitting audio — voice_channel_sessions is a separate,
-- app-owned presence log so the UI can show "who's in this channel"
-- without round-tripping to LiveKit's API on every render, same
-- reasoning as kuo_channel_reads existing alongside Kuo chat's own
-- Realtime delivery.
--
-- Run after 0044_stories_video.sql.

-- ============================================================
-- 1. kuo_channels.type — adding a column with a literal default
-- backfills every existing row to 'text' in the same statement, no
-- separate UPDATE needed (unlike channel_id in 0042, which had no
-- sane default and needed an explicit backfill pass).
-- ============================================================
alter table public.kuo_channels add column if not exists type text not null default 'text';

alter table public.kuo_channels drop constraint if exists kuo_channels_type_check;
alter table public.kuo_channels add constraint kuo_channels_type_check
  check (type in ('text', 'voice'));

-- ============================================================
-- 2. voice_channel_sessions — presence log, not LiveKit room state.
-- One active (left_at is null) row per user ACROSS ALL voice
-- channels, not just per-channel — a person only has one microphone,
-- so joining a second voice channel should auto-leave the first
-- rather than leaving a stale "still in" row behind. Enforced by the
-- partial unique index below; join_voice_channel() also closes any
-- prior active session explicitly, so the index is a backstop, not
-- the primary mechanism.
-- ============================================================
create table if not exists public.voice_channel_sessions (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.kuo_channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz
);

create index if not exists voice_channel_sessions_channel_id_idx
  on public.voice_channel_sessions (channel_id) where left_at is null;
create index if not exists voice_channel_sessions_user_id_idx
  on public.voice_channel_sessions (user_id);

create unique index if not exists voice_channel_sessions_one_active_per_user_idx
  on public.voice_channel_sessions (user_id) where left_at is null;

alter table public.voice_channel_sessions enable row level security;

-- Same community-membership gate as every other Kuo-scoped table.
-- No insert/update policy: rows are only ever written by
-- join_voice_channel()/leave_voice_channel() below (SECURITY DEFINER),
-- same "RPC-only" posture as kuo_message_views.
drop policy if exists "voice_channel_sessions_select_member" on public.voice_channel_sessions;
create policy "voice_channel_sessions_select_member" on public.voice_channel_sessions
  for select using (
    exists (
      select 1 from public.kuo_channels kc
      join public.community_members cm on cm.community_id = kc.community_id
      where kc.id = voice_channel_sessions.channel_id and cm.user_id = auth.uid()
    )
  );

-- ============================================================
-- 3. join_voice_channel / leave_voice_channel — the only way
-- voice_channel_sessions rows get written. Re-validates membership +
-- channel type server-side rather than trusting the client, same
-- posture as mark_kuo_message_viewed.
-- ============================================================
create or replace function public.join_voice_channel(target_channel_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ch record;
begin
  select id, community_id, type into ch
    from public.kuo_channels
    where id = target_channel_id;

  if not found then
    raise exception 'Channel not found';
  end if;

  if ch.type is distinct from 'voice' then
    raise exception 'Not a voice channel';
  end if;

  if not exists (
    select 1 from public.community_members cm
    where cm.community_id = ch.community_id and cm.user_id = auth.uid()
  ) then
    raise exception 'Not a member of this Kuo';
  end if;

  update public.voice_channel_sessions
  set left_at = now()
  where user_id = auth.uid() and left_at is null;

  insert into public.voice_channel_sessions (channel_id, user_id)
  values (target_channel_id, auth.uid());
end;
$$;

grant execute on function public.join_voice_channel(uuid) to authenticated;

create or replace function public.leave_voice_channel(target_channel_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.voice_channel_sessions
  set left_at = now()
  where channel_id = target_channel_id and user_id = auth.uid() and left_at is null;
end;
$$;

grant execute on function public.leave_voice_channel(uuid) to authenticated;

-- ============================================================
-- 4. kuo_channels_with_unread: append type. Column order matches
-- 0042_kuo_channels.sql exactly, new column appended after
-- unread_count (the last column in the existing view).
-- ============================================================
create or replace view public.kuo_channels_with_unread
with (security_invoker = false)
as
select
  kc.id,
  kc.community_id,
  kc.name,
  kc.description,
  kc.is_default,
  kc.created_at,
  (
    select count(*)
    from public.kuo_messages km
    where km.channel_id = kc.id
      and km.sender_id <> auth.uid()
      and km.parent_message_id is null
      and km.created_at > coalesce(
        (select cr.last_read_at from public.kuo_channel_reads cr where cr.channel_id = kc.id and cr.user_id = auth.uid()),
        'epoch'::timestamptz
      )
  ) as unread_count,
  kc.type
from public.kuo_channels kc
where exists (
  select 1 from public.community_members cm where cm.community_id = kc.community_id and cm.user_id = auth.uid()
)
order by kc.is_default desc, kc.name asc;

-- ============================================================
-- 5. guard_kuo_channel_update (0043): extend to also reject changing
-- type after creation. Converting an existing text channel's history
-- into a voice channel (or vice versa) isn't a supported operation —
-- closing this now, before any client code exercises rename, the same
-- proactive-gap-closing this trigger itself was originally added for.
-- ============================================================
create or replace function public.guard_kuo_channel_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_default is distinct from old.is_default
    or new.community_id is distinct from old.community_id
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
    or new.type is distinct from old.type
  then
    raise exception 'Only name/description may be changed on an existing Kuo channel';
  end if;
  return new;
end;
$$;
