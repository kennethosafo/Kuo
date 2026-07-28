import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useId, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { removeConnection, respondConnectionRequest } from '@/lib/connections';
import { supabase } from '@/lib/supabase';
import type { Connection } from '@/types/database';

// Backs the Connections screen: incoming requests (accept/decline),
// outgoing requests you've sent (cancel), and accepted connections
// (unfriend). Also used on the Profile tab just for the stat count,
// which means two instances of this hook can genuinely be mounted at
// once (Profile stays mounted underneath when Connections is pushed
// on top of it in the stack). Supabase's client reuses a Realtime
// channel by name rather than creating a fresh one per call, so a
// fixed `connections:${uid}` name across both instances made the
// second one crash trying to attach listeners to a channel the first
// had already subscribed. Real bug, reported live 2026-07-21. useId()
// keeps every mount's channel name unique so this can't collide again,
// however many places end up using this hook.
export function useConnections() {
  const { session } = useAuth();
  const instanceId = useId();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase.from('connections_with_profile').select('*');
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setConnections(data ?? []);
    }
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (!session) return;

    const channel = supabase
      .channel(`connections:${session.user.id}:${instanceId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'connections', filter: `requester_id=eq.${session.user.id}` },
        () => load()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'connections', filter: `addressee_id=eq.${session.user.id}` },
        () => load()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, load, instanceId]);

  const incomingRequests = connections.filter((c) => c.status === 'pending' && !c.is_requester);
  const outgoingRequests = connections.filter((c) => c.status === 'pending' && c.is_requester);
  const accepted = connections.filter((c) => c.status === 'accepted');

  async function accept(connection: Connection) {
    setConnections((current) => current.map((c) => (c.id === connection.id ? { ...c, status: 'accepted' } : c)));
    const { error } = await respondConnectionRequest(connection.id, true);
    if (error) load();
  }

  async function decline(connection: Connection) {
    setConnections((current) => current.filter((c) => c.id !== connection.id));
    const { error } = await respondConnectionRequest(connection.id, false);
    if (error) load();
  }

  async function cancel(connection: Connection) {
    setConnections((current) => current.filter((c) => c.id !== connection.id));
    const { error } = await removeConnection(connection.other_user_id);
    if (error) load();
  }

  async function remove(connection: Connection) {
    setConnections((current) => current.filter((c) => c.id !== connection.id));
    const { error } = await removeConnection(connection.other_user_id);
    if (error) load();
  }

  return {
    incomingRequests,
    outgoingRequests,
    accepted,
    isLoading,
    error,
    accept,
    decline,
    cancel,
    remove,
    refresh: load,
  };
}
