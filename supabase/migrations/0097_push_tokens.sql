-- Push notifications (Expo Push). Two pieces: a per-device-install
-- token table the send-push edge function reads when fanning a
-- notifications/messages webhook out to Expo, and a per-user mute list
-- on profiles (the push half of notification preferences — in-app
-- notification rows are still created regardless; this only silences
-- the push).
--
-- Registration is physical-device-only by construction (the client's
-- Device.isDevice guard in src/lib/push.ts silently no-ops on
-- simulators), so nothing here needs simulator accommodation.
--
-- Run after 0096_kuo_message_reactions.sql.

-- ============================================================
-- 1. push_tokens — one row per (device install × account). The
-- UNIQUE is on `token`, not (user_id, token): an Expo push token is
-- device-install-scoped, so the same physical device signing into a
-- different account must not end up with two rows for one token.
--
-- The client upserts ON CONFLICT (token) — which is why an UPDATE
-- policy exists below (Postgres runs an upsert's conflicting half as
-- an UPDATE, and RLS applies to it the same as any other). The policy
-- is deliberately update-OWN only, which has one documented
-- consequence for the "token moves between accounts" case: account B's
-- upsert of a token still owned by account A is denied by RLS rather
-- than re-homed. The realistic paths all still converge correctly —
-- sign-out deletes the device's token row (unregisterPushToken in
-- src/lib/push.ts, wired into auth-context's signOut), and account
-- deletion cascades the row away — so the stale-row case is limited to
-- orphaned sessions (crash/offline sign-out), which self-heal the next
-- time the old account signs in on that device and re-registers.
-- The alternative (an update policy permissive enough to re-home
-- cross-account rows, using (true)) would let any authenticated user
-- reassign OTHER users' token rows to themselves by user_id alone —
-- silently redirecting someone else's notification (and DM preview)
-- pushes to the attacker's devices. That privacy hole is worse than
-- the orphaned-row edge case, so update-own it is.
-- ============================================================
create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  -- Bumped by the client on every re-registration (app open while
  -- signed in) — a "last seen" for the token, useful later for
  -- pruning rows Expo reports as DeviceNotRegistered.
  updated_at timestamptz not null default now()
);

create index push_tokens_user_id_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

-- config.toml no longer auto-exposes new public tables to the Data API
-- roles, so the grants are explicit here (views/functions elsewhere in
-- this repo already are).
grant select, insert, update, delete on public.push_tokens to authenticated;

create policy "push_tokens_select_own" on public.push_tokens
  for select using (user_id = auth.uid());

-- Ban check mirrors every other write path since
-- 0075_admin_moderation_hardening.sql — a banned account shouldn't be
-- able to keep re-registering a device for push either.
create policy "push_tokens_insert_own" on public.push_tokens
  for insert with check (
    user_id = auth.uid()
    and not public.current_user_is_banned()
  );

-- Exists only to serve the client's upsert (see the header note on why
-- it's update-own rather than re-home-permissive). No ban check here:
-- the upsert's UPDATE half only ever touches rows the user already
-- owns, and blocking it for a banned user would strand their token row
-- pointing at a device that then re-registers as someone else anyway.
create policy "push_tokens_update_own" on public.push_tokens
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "push_tokens_delete_own" on public.push_tokens
  for delete using (user_id = auth.uid());

-- ============================================================
-- 2. profiles.push_muted_types — the push categories the user has
-- silenced, edited from src/app/push-preferences.tsx. Same per-reader-
-- preference-array-on-profiles shape as hidden_categories (0067) and
-- covered by the same pre-existing profiles_update_own policy, so no
-- new RLS is needed. The valid domain is the eight notifications.type
-- values (0039, extended by 0054/0085) plus 'dm' — a pseudo-type for
-- direct messages, which deliberately create no notifications rows
-- (0011) but do fan out to push via the send-push edge function's
-- messages webhook.
-- ============================================================
alter table public.profiles add column if not exists push_muted_types text[] not null default '{}';

alter table public.profiles drop constraint if exists profiles_push_muted_types_check;
alter table public.profiles add constraint profiles_push_muted_types_check
  check (push_muted_types <@ array[
    'like', 'comment', 'reply', 'mention', 'kuo_message',
    'connection_request', 'connection_accepted', 'story_reaction', 'dm'
  ]::text[]);
