import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { markAllNotificationsReadRequest } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import type { Notification } from '@/types/database';

const PAGE_SIZE = 30;

// Realtime rather than polling, same postgres_changes approach already
// proven for DMs/Kuo chat. The raw INSERT payload only carries
// notifications' own columns though — not the joined actor/post/
// community fields notifications_feed adds — so a new row is re-fetched
// by id through the view and spliced into the list, rather than the
// old full reload on every INSERT.
export function useNotifications() {
  const { session } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from('notifications_feed')
      .select('*')
      // Same order the view itself declares (created_at desc); id only
      // breaks ties so the keyset in loadMore is deterministic.
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGE_SIZE);
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      const rows = data ?? [];
      setNotifications(rows);
      setHasMore(rows.length === PAGE_SIZE);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function loadMore() {
    if (isLoading || isLoadingMore || !hasMore || notifications.length === 0) return;
    setIsLoadingMore(true);
    const oldest = notifications[notifications.length - 1];
    const { data, error: fetchError } = await supabase
      .from('notifications_feed')
      .select('*')
      // Timestamps quoted — the or() grammar treats unquoted dots and
      // colons as syntax.
      .or(`created_at.lt."${oldest.created_at}",and(created_at.eq."${oldest.created_at}",id.lt.${oldest.id})`)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGE_SIZE);
    if (fetchError) {
      setError(fetchError.message);
    } else {
      const rows = data ?? [];
      // Dedup so a realtime splice landing mid-pagination can't
      // duplicate a row across the page boundary.
      setNotifications((current) => {
        const seen = new Set(current.map((n) => n.id));
        return [...current, ...rows.filter((n) => !seen.has(n.id))];
      });
      setHasMore(rows.length === PAGE_SIZE);
    }
    setIsLoadingMore(false);
  }

  useEffect(() => {
    if (!session) return;

    const channel = supabase
      .channel(`notifications:${session.user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${session.user.id}` },
        (payload) => {
          const newId = (payload.new as { id: string }).id;
          supabase
            .from('notifications_feed')
            .select('*')
            .eq('id', newId)
            .maybeSingle()
            .then(({ data }) => {
              if (!data) return;
              setNotifications((current) => (current.some((n) => n.id === data.id) ? current : [data, ...current]));
            });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session]);

  async function markAllRead() {
    if (!session) return;
    const { error } = await markAllNotificationsReadRequest(session.user.id);
    if (error) return;
    const now = new Date().toISOString();
    setNotifications((current) => current.map((n) => (n.read_at ? n : { ...n, read_at: now })));
  }

  return { notifications, isLoading, isLoadingMore, hasMore, error, loadMore, markAllRead, refresh: load };
}
