-- Kuo: blocking — the foundation for the wider "safety controls" feature
-- (block users, mute phrases, hide categories, report-status updates).
-- Scope, confirmed with the user: personal spaces only — feed, comments,
-- stories, search, likes, notifications, DMs, and connection requests
-- are all block-aware. Shared Kuo (community) chat is deliberately left
-- untouched — blocking someone doesn't remove them from a group you're
-- both already in, matching how most group-chat apps handle this.
--
-- Run after 0063_reports_review_full_revoke.sql.

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint blocks_not_self check (blocker_id <> blocked_id),
  unique (blocker_id, blocked_id)
);

create index blocks_blocker_id_idx on public.blocks (blocker_id);
create index blocks_blocked_id_idx on public.blocks (blocked_id);

alter table public.blocks enable row level security;

-- You can only ever see who YOU blocked — not who blocked you (standard
-- block privacy, same posture as every other social app). Insert/delete
-- go through block_user()/unblock_user() below (SECURITY DEFINER, so
-- they can also tidy up connections on block) rather than direct table
-- access, but the policies are still here as the real enforcement layer
-- regardless of which path is used.
create policy "blocks_select_own" on public.blocks
  for select using (blocker_id = auth.uid());

create policy "blocks_insert_own" on public.blocks
  for insert with check (blocker_id = auth.uid());

create policy "blocks_delete_own" on public.blocks
  for delete using (blocker_id = auth.uid());

-- The one function every block-aware view/policy in this feature calls.
-- SECURITY DEFINER is required here for a real reason, not convenience:
-- blocks_select_own only lets a row be seen by its blocker, so a plain
-- invoker-rights query could never confirm "did THEY block ME" — only
-- "did I block them". Bypassing RLS here is safe because this function
-- returns a single boolean, never row contents, so it can't be used to
-- enumerate who blocked whom.
create or replace function public.is_blocked_either_way(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = auth.uid() and blocked_id = other_user_id)
       or (blocker_id = other_user_id and blocked_id = auth.uid())
  );
$$;
