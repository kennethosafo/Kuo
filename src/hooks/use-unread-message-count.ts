import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase';

// Powers the Messages tab's badge. Refetching used to depend entirely
// on TabBar's own "refresh on every tab switch" effect plus a 20s
// poll — but opening a conversation (a stack screen pushed on top of
// the Messages tab, not a tab switch itself) marks it read without
// ever changing the tab bar's focused index, so the badge stayed
// stuck until you switched to a *different* tab and back. Real bug,
// reported live 2026-07-21. Subscribing directly to
// conversation_participants — the table markConversationReadRequest
// actually updates on open — fixes it at the source: the badge now
// reacts to "my last_read_at changed" regardless of which screen
// caused it, on top of (not instead of) the existing tab-switch/
// interval refreshes.
const REFRESH_INTERVAL_MS = 20_000;

export function useUnreadMessageCount() {
  const { session } = useAuth();
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    const { data } = await supabase.from('conversations_with_preview').select('unread_count');
    setCount((data ?? []).reduce((sum, row) => sum + row.unread_count, 0));
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [refresh]);

  useEffect(() => {
    if (!session) return;

    const channel = supabase
      .channel(`unread-messages-badge:${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversation_participants',
          filter: `user_id=eq.${session.user.id}`,
        },
        () => refresh()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, refresh]);

  return { count, refresh };
}
