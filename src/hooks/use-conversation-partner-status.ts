import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

// Within this window of their last heartbeat, show "Online" instead of
// "Active {relative time} ago" — matches the ~heartbeat cadence in
// AuthProvider (60s) with slack for the poll interval below and normal
// network lag, so someone mid-session doesn't flicker to "offline"
// between heartbeats.
export const ONLINE_THRESHOLD_MS = 2 * 60_000;

interface ConversationPartnerStatus {
  lastReadAt: string | null;
  lastActiveAt: string | null;
}

// Polled rather than pushed via Realtime: the other participant's
// conversation_participants/profiles rows are only ever exposed
// through conversations_with_preview (a security_invoker=false view),
// and Realtime's postgres_changes only watches base tables under
// their OWN RLS — which deliberately blocks reading another
// participant's row directly (see 0011_direct_messages.sql) — so a
// live subscription isn't available here without a new, more
// permissive table. A short poll while the thread is open is the
// simple tradeoff, consistent with the "cheap, no persistent
// connection" presence approach elsewhere in this feature.
const POLL_INTERVAL_MS = 15_000;

export function useConversationPartnerStatus(conversationId: string, enabled = true) {
  const [status, setStatus] = useState<ConversationPartnerStatus | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('conversations_with_preview')
      .select('other_user_last_read_at, other_user_last_active_at')
      .eq('conversation_id', conversationId)
      .maybeSingle();

    if (data) {
      setStatus({ lastReadAt: data.other_user_last_read_at, lastActiveAt: data.other_user_last_active_at });
    }
  }, [conversationId]);

  useEffect(() => {
    // Group conversations have no single "partner" — presence and read
    // receipts are 1:1 concepts, so callers pass enabled=false and the
    // poll never starts.
    if (!enabled) return;
    load();
    const interval = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [load, enabled]);

  return status;
}

export function isRecentlyActive(lastActiveAt: string | null): boolean {
  if (!lastActiveAt) return false;
  return Date.now() - new Date(lastActiveAt).getTime() < ONLINE_THRESHOLD_MS;
}
