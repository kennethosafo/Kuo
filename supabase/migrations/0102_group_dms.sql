-- Kuo: group DMs — friend-group chats ("me and my 5 boys"), distinct
-- from Kuos/communities: no channels, no roles, no membership graph,
-- just the existing conversations/conversation_participants/messages
-- model with more than 2 people in it.
--
-- The model was already generic — the ONLY thing enforcing 1:1 was
-- get_or_create_dm() (0011), which this migration deliberately does
-- NOT touch: it still finds/creates exactly-2-person conversations,
-- so existing DM behaviour is bit-for-bit unchanged. Groups come into
-- existence exclusively through create_group_conversation() below, and
-- grow through add_group_member() — both SECURITY DEFINER, same "no
-- direct client inserts into conversations/conversation_participants"
-- posture as 0011.
--
-- Everything message-level (reactions 0095, quote-replies 0095,
-- view-once media 0028, voice notes 0034, read receipts 0037) keys off
-- conversation PARTICIPATION, not participant COUNT, so it all works
-- for groups with zero changes.
--
-- conversations_with_preview gains TRAILING columns only (is_group,
-- group_title, member_count) — the create-or-replace column-order rule
-- (same prefix, append at the end) every previous recreation of this
-- view has followed (0016/0037/0038/0058). The 1:1 "other" lateral is
-- untouched; for groups it returns an arbitrary single member, which
-- is harmless because the client prefers the group columns when
-- is_group is true.
--
-- Run after 0101_daily_prompts.sql.

-- ============================================================
-- 1. conversations: is_group + optional name. name is nullable
-- because an unnamed group is fine — the client falls back to a
-- comma-joined member-name title (group_title in the view below),
-- WhatsApp-style.
-- ============================================================
alter table public.conversations
  add column is_group boolean not null default false,
  add column name text check (name is null or char_length(trim(name)) between 1 and 60);

-- ============================================================
-- 2. create_group_conversation — the only way a group comes into
-- existence. Minimum a REAL group: creator + 2 others (creator + 1
-- is a DM, and get_or_create_dm already owns that shape). Hard cap
-- of 20 total participants keeps these friend-sized — anything
-- bigger is a Kuo/community's job.
-- ============================================================
create or replace function public.create_group_conversation(group_name text, member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  cleaned uuid[];
  new_id uuid;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned users cannot create groups';
  end if;

  -- Dedupe and drop the caller if they included themselves — the
  -- caller is always a participant, added explicitly below.
  select array_agg(distinct member_id) into cleaned
  from unnest(member_ids) as member_id
  where member_id <> auth.uid();

  if coalesce(array_length(cleaned, 1), 0) < 2 then
    raise exception 'A group needs at least 2 other members';
  end if;

  if array_length(cleaned, 1) + 1 > 20 then
    raise exception 'Groups are limited to 20 members';
  end if;

  insert into public.conversations (is_group, name)
  values (true, nullif(trim(group_name), ''))
  returning id into new_id;

  insert into public.conversation_participants (conversation_id, user_id)
  select new_id, member_id from unnest(cleaned) as member_id
  union all
  select new_id, auth.uid();

  return new_id;
end;
$$;

revoke execute on function public.create_group_conversation(text, uuid[]) from public;
grant execute on function public.create_group_conversation(text, uuid[]) to authenticated;

-- ============================================================
-- 3. add_group_member — any current participant can pull someone
-- else in (friend-group dynamics: no admin role to gate on).
-- 1:1 DMs are deliberately NOT growable — a 2-person conversation
-- is a DM forever; turning one into a group would resurrect it as
-- a different thing than both parties agreed to.
-- ============================================================
create or replace function public.add_group_member(target_conversation_id uuid, new_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_is_banned() then
    raise exception 'Banned users cannot add group members';
  end if;

  if not exists (
    select 1 from public.conversations c
    where c.id = target_conversation_id and c.is_group
  ) then
    raise exception 'Not a group conversation';
  end if;

  if not exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = target_conversation_id and cp.user_id = auth.uid()
  ) then
    raise exception 'Only group members can add people';
  end if;

  if exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = target_conversation_id and cp.user_id = new_user_id
  ) then
    raise exception 'Already a member of this group';
  end if;

  if (
    select count(*) from public.conversation_participants cp
    where cp.conversation_id = target_conversation_id
  ) >= 20 then
    raise exception 'Groups are limited to 20 members';
  end if;

  insert into public.conversation_participants (conversation_id, user_id)
  values (target_conversation_id, new_user_id);
end;
$$;

revoke execute on function public.add_group_member(uuid, uuid) from public;
grant execute on function public.add_group_member(uuid, uuid) to authenticated;

-- ============================================================
-- 4. Leaving: delete your OWN participant row, group conversations
-- ONLY. 1:1 DMs deliberately can't be "left" this way — a dangling
-- 1-person DM breaks conversations_with_preview's inner "other"
-- lateral join (the row would vanish from the remaining person's
-- inbox entirely, with their messages still inside it). Leaving a
-- group just shrinks the member list, which the model handles
-- naturally. No ban-check needed — removing yourself can't harass
-- anyone (same reasoning as notes_delete_own, 0100).
-- ============================================================
create policy "conversation_participants_delete_own_group" on public.conversation_participants
  for delete using (
    user_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_participants.conversation_id and c.is_group
    )
  );

-- ============================================================
-- 5. conversations_with_preview: append is_group, group_title,
-- member_count. Column order matches 0058_official_kuo_account.sql
-- exactly, new columns appended after other_user_is_official (the
-- last column) — see the header for why the prefix must not move.
-- group_title is the explicit name when set, else a comma-joined
-- list of up to 3 other members' first names plus "+N more".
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
  other.is_official as other_user_is_official,
  c.is_group,
  case
    when not c.is_group then null
    else coalesce(
      c.name,
      (
        -- Window count is evaluated BEFORE the limit, so others is
        -- the true other-member total even though only 3 names come
        -- out of the subquery.
        select string_agg(t.first_name, ', ') ||
          case when max(t.others) > 3 then ' +' || (max(t.others) - 3)::text || ' more' else '' end
        from (
          select split_part(pr.full_name, ' ', 1) as first_name,
                 count(*) over () as others
          from public.conversation_participants cp
          join public.profiles pr on pr.id = cp.user_id
          where cp.conversation_id = c.id and cp.user_id <> auth.uid()
          order by pr.full_name
          limit 3
        ) t
      )
    )
  end as group_title,
  (
    select count(*)
    from public.conversation_participants cp
    where cp.conversation_id = c.id
  ) as member_count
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
