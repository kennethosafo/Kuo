-- Kuo: Task 4 — multiple channels per Kuo (Discord-style #general/
-- #study/#announcements), restructuring Kuo chat from one flat
-- channel per Kuo. WRITTEN BUT NOT RUN — this is explicitly the
-- highest-risk piece of this whole request (a bulk backfill against
-- kuo_messages, a table with real conversation history) and the
-- working instructions call for confirming the backfill plan in plain
-- terms before it touches real data. See the chat response alongside
-- this file for that plain-language walkthrough (row-count checks,
-- spot-checks, what happens to unread/pins/Realtime) — do not run
-- this migration until that's been reviewed.
--
-- What this does NOT touch, on purpose (per the request):
--   - Kuo membership/roles (community_members.role) — channels are a
--     layer INSIDE a Kuo, not a change to who belongs to the Kuo.
--     Per-channel read state gets its OWN new table
--     (kuo_channel_reads) rather than repurposing community_members,
--     specifically so membership/roles stay untouched.
--   - View-once media / voice notes columns on kuo_messages — entirely
--     unchanged, they just gain a channel_id sibling column like every
--     other message.
--
-- Reversibility: everything here is additive except the backfill UPDATE
-- and the final NOT NULL constraint. A rollback would be:
--   alter table public.kuo_messages alter column channel_id drop not null;
--   alter table public.kuo_messages drop column channel_id;
--   drop view public.kuo_channels_with_unread;
--   drop table public.kuo_channel_reads;
--   drop table public.kuo_channels;
--   -- then re-run 0041's version of communities_with_membership /
--   -- kuo_messages_with_reply_count / kuo_pinned_messages to restore
--   -- their pre-channel column lists.
-- No existing column's data is ever modified or deleted by this
-- migration — content, sender_id, media/voice columns, pinned_at, all
-- untouched. The backfill only ever WRITES a previously-nonexistent
-- column, never rewrites an existing one.
--
-- Run after 0041_kuo_pinned_messages.sql.

-- ============================================================
-- 1. kuo_channels
-- ============================================================
create table if not exists public.kuo_channels (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  description text check (description is null or char_length(trim(description)) <= 200),
  is_default boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists kuo_channels_community_id_idx on public.kuo_channels (community_id);

-- Exactly one default channel per community — the partial unique
-- index (not a plain check) is what actually enforces "at most one",
-- same technique as notification_mutes' one-target constraint.
create unique index if not exists kuo_channels_one_default_idx
  on public.kuo_channels (community_id) where is_default;

alter table public.kuo_channels enable row level security;

drop policy if exists "kuo_channels_select_member" on public.kuo_channels;
create policy "kuo_channels_select_member" on public.kuo_channels
  for select using (
    exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_channels.community_id and cm.user_id = auth.uid()
    )
  );

drop policy if exists "kuo_channels_insert_admin" on public.kuo_channels;
create policy "kuo_channels_insert_admin" on public.kuo_channels
  for insert with check (
    exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_channels.community_id and cm.user_id = auth.uid() and cm.role in ('owner', 'admin')
    )
  );

drop policy if exists "kuo_channels_update_admin" on public.kuo_channels;
create policy "kuo_channels_update_admin" on public.kuo_channels
  for update using (
    exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_channels.community_id and cm.user_id = auth.uid() and cm.role in ('owner', 'admin')
    )
  ) with check (
    exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_channels.community_id and cm.user_id = auth.uid() and cm.role in ('owner', 'admin')
    )
  );

-- Default channel can never be deleted — "not is_default" in the
-- USING clause means an admin's delete of the default channel is
-- simply not a row this policy matches, full stop.
drop policy if exists "kuo_channels_delete_admin_non_default" on public.kuo_channels;
create policy "kuo_channels_delete_admin_non_default" on public.kuo_channels
  for delete using (
    not is_default
    and exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_channels.community_id and cm.user_id = auth.uid() and cm.role in ('owner', 'admin')
    )
  );

-- ============================================================
-- 2. BACKFILL STEP A: one default #general channel for every
-- EXISTING community that doesn't already have one. Safe to re-run
-- (the "not exists" guard skips communities that already got theirs).
-- ============================================================
insert into public.kuo_channels (community_id, name, is_default, created_by)
select c.id, 'general', true, c.created_by
from public.communities c
where not exists (
  select 1 from public.kuo_channels kc where kc.community_id = c.id and kc.is_default
);

-- ============================================================
-- 3. kuo_messages.channel_id — nullable first (so the backfill in
-- step 4 has somewhere to write), NOT NULL only once every row is
-- confirmed populated. Replies inherit the SAME channel_id as their
-- parent automatically here, since the backfill keys off each row's
-- own community_id → that community's one (currently only) channel —
-- threading stays correctly scoped within a channel with no extra
-- logic needed for this specific backfill (this only gets more
-- complex later, if/when a Kuo has multiple non-default channels and
-- new replies must match their parent's channel_id — that's a client-
-- and insert-policy-level concern for new messages going forward, not
-- something this backfill needs to solve for existing rows).
-- ============================================================
alter table public.kuo_messages add column if not exists channel_id uuid references public.kuo_channels (id) on delete cascade;

-- BACKFILL STEP B.
update public.kuo_messages m
set channel_id = (
  select kc.id from public.kuo_channels kc where kc.community_id = m.community_id and kc.is_default
)
where m.channel_id is null;

-- Do not uncomment/run this until the row-count and spot-check
-- queries in the backfill plan have been verified against the update
-- above — this is the line that would start REJECTING new message
-- inserts if any row were still missing a channel_id.
-- alter table public.kuo_messages alter column channel_id set not null;

create index if not exists kuo_messages_channel_id_idx on public.kuo_messages (channel_id, created_at);

-- ============================================================
-- 4. kuo_messages_insert_member: extend to also require channel_id
-- actually belongs to the same community_id being posted to —
-- otherwise a client could post into community A's row while pointing
-- channel_id at a channel from community B.
-- ============================================================
drop policy if exists "kuo_messages_insert_member" on public.kuo_messages;
create policy "kuo_messages_insert_member" on public.kuo_messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_messages.community_id and cm.user_id = auth.uid()
    )
    and exists (
      select 1 from public.kuo_channels kc
      where kc.id = kuo_messages.channel_id and kc.community_id = kuo_messages.community_id
    )
    and (
      parent_message_id is null
      or public.kuo_message_is_top_level(parent_message_id, community_id)
    )
  );

-- ============================================================
-- 5. Per-channel unread tracking — a NEW table, deliberately separate
-- from community_members so Kuo membership/roles stay untouched.
-- ============================================================
create table if not exists public.kuo_channel_reads (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.kuo_channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz,
  unique (channel_id, user_id)
);

alter table public.kuo_channel_reads enable row level security;

drop policy if exists "kuo_channel_reads_select_own" on public.kuo_channel_reads;
create policy "kuo_channel_reads_select_own" on public.kuo_channel_reads
  for select using (user_id = auth.uid());

drop policy if exists "kuo_channel_reads_insert_own" on public.kuo_channel_reads;
create policy "kuo_channel_reads_insert_own" on public.kuo_channel_reads
  for insert with check (user_id = auth.uid());

drop policy if exists "kuo_channel_reads_update_own" on public.kuo_channel_reads;
create policy "kuo_channel_reads_update_own" on public.kuo_channel_reads
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================================================
-- 6. kuo_channels_with_unread — the channel switcher's read path,
-- one row per channel with that viewer's own unread count.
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
  ) as unread_count
from public.kuo_channels kc
where exists (
  select 1 from public.community_members cm where cm.community_id = kc.community_id and cm.user_id = auth.uid()
)
order by kc.is_default desc, kc.name asc;

grant select on public.kuo_channels_with_unread to authenticated;

-- ============================================================
-- 7. communities_with_membership.unread_message_count: SUM across
-- that Kuo's channels (via kuo_channels_with_unread) instead of one
-- Kuo-wide community_members.last_read_at comparison — the "My Kuo"
-- list still shows one number, now correctly aggregated at the new
-- per-channel granularity. community_members.last_read_at is left in
-- place (unused going forward) rather than dropped, to avoid a
-- destructive column drop in the same migration as a live backfill.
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
      -- sum() over count()'s bigint would otherwise return numeric,
      -- which CREATE OR REPLACE VIEW rejects for an existing column
      -- (it requires an exact type match) — cast back to bigint to
      -- match what count(*) originally produced here.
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
  ) as my_mentions_only
from public.communities c
where
  c.visibility = 'public'
  or exists (
    select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
  )
order by c.name asc;

grant select on public.communities_with_membership to authenticated;

-- ============================================================
-- 8. kuo_messages_with_reply_count: append channel_id after
-- pinned_at, the last column as of 0041_kuo_pinned_messages.sql —
-- callers filter by channel_id now instead of (or alongside)
-- community_id.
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
  m.channel_id
from public.kuo_messages m
where m.parent_message_id is null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.created_at asc;

grant select on public.kuo_messages_with_reply_count to authenticated;

-- ============================================================
-- 9. kuo_pinned_messages: append channel_id so pins can be scoped to
-- one channel (a #announcements pin shouldn't show up while looking
-- at #general's pinned list).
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
  pinner.full_name as pinned_by_name,
  m.channel_id
from public.kuo_messages m
left join public.profiles pinner on pinner.id = m.pinned_by
where m.pinned_at is not null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.pinned_at desc;

grant select on public.kuo_pinned_messages to authenticated;
