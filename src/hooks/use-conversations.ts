import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { supabase } from '@/lib/supabase';
import type { ConversationPreview } from '@/types/database';

const PAGE_SIZE = 30;

export function useConversations() {
  const [conversations, setConversations] = useState<ConversationPreview[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (offset: number, append: boolean) => {
    if (append) setIsLoadingMore(true);
    else setIsLoading(true);
    // Deliberately NO client-side .order(): the view itself declares
    // ORDER BY coalesce(last_message_at, created_at) desc (see
    // 0058_official_kuo_account.sql), and PostgREST can't reproduce
    // that ordering — it orders by columns, not expressions, so a
    // coalesce keyset isn't expressible and an explicit
    // last_message_at order would sink never-messaged conversations
    // (null) to the bottom instead of interleaving them by creation
    // time. Offset paging over the view's own ordering keeps the exact
    // current semantics; the dedup-by-id append below absorbs the one
    // offset hazard (a new message shifting rows between pages
    // re-surfacing a conversation on two pages).
    const { data, error: fetchError } = await supabase
      .from('conversations_with_preview')
      .select('*')
      .range(offset, offset + PAGE_SIZE - 1);
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      const rows = data ?? [];
      setConversations((current) => {
        // A focus refetch replaces the list with a fresh page 1,
        // resetting pagination — the head of the inbox changes on
        // every message, so merging would be pointless churn.
        if (!append) return rows;
        const seen = new Set(current.map((c) => c.conversation_id));
        return [...current, ...rows.filter((c) => !seen.has(c.conversation_id))];
      });
      setHasMore(rows.length === PAGE_SIZE);
    }
    setIsLoading(false);
    setIsLoadingMore(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(0, false);
    }, [load])
  );

  function loadMore() {
    if (isLoading || isLoadingMore || !hasMore) return;
    load(conversations.length, true);
  }

  return { conversations, isLoading, isLoadingMore, hasMore, error, loadMore, refresh: () => load(0, false) };
}
