-- BUG FIX (found live in production during real-device testing, not a
-- review): creating a Kuo has never created a default channel to go
-- with it. create-community.tsx (the only app code path that inserts
-- into communities) only ever inserts the communities row and
-- optionally uploads photos — nothing in this codebase has ever
-- inserted the corresponding kuo_channels row. 0042_kuo_channels.sql's
-- own insert is a one-time backfill for communities that already
-- existed at that migration's run time, not an ongoing trigger — every
-- Kuo created since then has had zero channels, meaning its chat is
-- completely unusable (kuo-chat has nothing to send into or load).
-- Confirmed live: of 5 communities on production, the one created
-- after 0042 via the app had 0 kuo_channels rows; the other 4 (all
-- pre-dating 0042, covered by its backfill) had them.
--
-- Fixed the same way auto_join_community_creator
-- (0015_user_created_communities.sql) already solves the identical
-- class of problem for community_members — a trigger, not a client-
-- side step that's one missed call site away from silently regressing
-- again in some other future code path that inserts into communities.
create or replace function public.auto_create_default_channel()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.kuo_channels (community_id, name, is_default, type, created_by)
  values (new.id, 'General', true, 'text', new.created_by);
  return new;
end;
$$;

create trigger trg_auto_create_default_channel
  after insert on public.communities
  for each row execute function public.auto_create_default_channel();
