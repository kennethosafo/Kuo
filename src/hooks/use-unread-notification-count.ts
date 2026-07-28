import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase';

// Powers the bell icon's badge (Home screen header — Notifications
// isn't one of the five bottom tabs, so this isn't in TabBar). Counted
// against the raw table, not notifications_feed — a plain count
// doesn't touch any of the joined actor/post fields the view exists to
// redact around, and RLS already scopes rows to the caller regardless.
//
// Subscribes to both INSERT and UPDATE — this hook's instance on the
// Home header has no way to know when notifications get marked read
// from a totally different screen (the Notifications list's own
// markAllRead, or accepting a connection request from /connections),
// so without the UPDATE leg the badge only ever grew and never
// shrank until the next full remount. Real bug, reported live
// 2026-07-21: opening Notifications and accepting a request left the
// badge stuck at 1.
export function useUnreadNotificationCount() {
  const { session } = useAuth();
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!session) {
      setCount(0);
      return;
    }
    const { count: unread } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('recipient_id', session.user.id)
      .is('read_at', null);
    setCount(unread ?? 0);
  }, [session]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!session) return;

    const channel = supabase
      .channel(`notifications-badge:${session.user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${session.user.id}` },
        () => setCount((current) => current + 1)
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${session.user.id}` },
        () => refresh()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, refresh]);

  return { count, refresh };
}
