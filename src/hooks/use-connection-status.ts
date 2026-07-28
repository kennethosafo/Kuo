import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { removeConnection, respondConnectionRequest, sendConnectionRequest } from '@/lib/connections';
import { supabase } from '@/lib/supabase';

export type ConnectionStatus = 'none' | 'pending_sent' | 'pending_received' | 'connected';

// Drives the Connect button on a single person's profile — one row
// (or none) between the viewer and that specific person, re-expressed
// as a simple state machine the button can switch on.
export function useConnectionStatus(targetUserId: string) {
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from('connections_with_profile')
      .select('*')
      .eq('other_user_id', targetUserId)
      .maybeSingle();

    if (fetchError) {
      setError(fetchError.message);
      // On a refresh, leave `status` as whatever it already was rather
      // than falsely reporting 'none' — a network hiccup shouldn't
      // make an actually pending/connected relationship look
      // unconnected. Only the very first load (status still null,
      // which would otherwise hang isLoading forever) falls back to
      // 'none' as a safe default; `error` is still set either way so
      // the caller can show a retry affordance instead of trusting it.
      setStatus((current) => current ?? 'none');
      return;
    }

    setError(null);
    if (!data) {
      setStatus('none');
      setConnectionId(null);
    } else if (data.status === 'accepted') {
      setStatus('connected');
      setConnectionId(data.id);
    } else {
      setStatus(data.is_requester ? 'pending_sent' : 'pending_received');
      setConnectionId(data.id);
    }
  }, [targetUserId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function connect() {
    setIsMutating(true);
    const { error } = await sendConnectionRequest(targetUserId);
    if (!error) await load();
    setIsMutating(false);
    return { error };
  }

  async function accept() {
    if (!connectionId) return;
    setIsMutating(true);
    const { error } = await respondConnectionRequest(connectionId, true);
    if (!error) await load();
    setIsMutating(false);
  }

  async function decline() {
    if (!connectionId) return;
    setIsMutating(true);
    const { error } = await respondConnectionRequest(connectionId, false);
    if (!error) await load();
    setIsMutating(false);
  }

  async function cancelOrRemove() {
    setIsMutating(true);
    const { error } = await removeConnection(targetUserId);
    if (!error) await load();
    setIsMutating(false);
  }

  return { status, isLoading: status === null, isMutating, error, connect, accept, decline, cancelOrRemove };
}
