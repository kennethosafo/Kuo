-- Kuo: SECURITY/FUNCTIONALITY FIX — three tables with real
-- postgres_changes subscriptions in the client were never actually
-- added to the supabase_realtime publication, so every subscription
-- against them (use-notifications.ts, use-unread-notification-count.ts,
-- use-connections.ts, use-unread-message-count.ts's UPDATE leg) has
-- been silently inert since the day each was written — the channel
-- subscribes successfully and never errors, it just never receives a
-- single event, for any account. Only public.messages and
-- public.kuo_messages were ever added (0011, 0023); everything built
-- since then on notifications/connections/conversation_participants
-- was missing this one-line registration. Reported live 2026-07-22
-- (notification badge stuck across a second account, proving it was
-- never account-specific).
--
-- Run after 0056_profile_view_full.sql.

alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.connections;
alter publication supabase_realtime add table public.conversation_participants;
