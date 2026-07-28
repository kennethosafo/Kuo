-- Non-security lint cleanup flagged by `supabase db lint`:
-- chat_media_can_view (0028_chat_media.sql) selects sender_id into
-- dm_sender but never reads it — the DM branch's access rule is
-- purely viewed_at + conversation participancy, unlike the Kuo branch
-- below it (kuo_sender IS used, for "the sender can always re-open
-- their own send"). A DM attachment loses access for the sender too
-- once viewed_at is set (see that branch's own comment), so there was
-- never a symmetrical use for dm_sender here. No behavior change,
-- just drops the dead variable/select column.
create or replace function public.chat_media_can_view(path text, requester uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  dm_viewed_at timestamptz;
  dm_conversation uuid;
  kuo_id uuid;
  kuo_sender uuid;
  kuo_community uuid;
begin
  select viewed_at, conversation_id
    into dm_viewed_at, dm_conversation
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
