import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import {
  advanceTriviaQuestionRequest,
  answerTriviaQuestionRequest,
  beginTriviaQuestionRequest,
  cancelTriviaGameRequest,
  getTriviaGameStateRequest,
} from '@/lib/trivia';
import { supabase } from '@/lib/supabase';
import type { TriviaAnswer, TriviaGameState } from '@/types/database';

// Game-room state hook for live trivia (migration 0105). The single
// source of truth is the trivia_game_state view — every realtime event
// (and every own action) just triggers a refetch of it, rather than
// trying to patch local state from partial row payloads. Realtime
// discipline follows use-kuo-channel.ts: a useId-suffixed channel name
// (a static name collides when the screen mounts twice), explicit
// removeChannel cleanup, and client-side filtering against the loaded
// game id via a ref (the answers subscription can't filter server-side
// — answers from every game on every channel share the table).
export function useTriviaGame(channelId: string, gameId: string) {
  const { session } = useAuth();
  const instanceId = useId();
  const [state, setState] = useState<TriviaGameState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Read inside realtime callbacks without re-subscribing on every
  // state change — same loaded-ids-ref pattern as use-kuo-channel.
  const gameIdRef = useRef(gameId);
  useEffect(() => {
    gameIdRef.current = gameId;
  }, [gameId]);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await getTriviaGameStateRequest(gameId);
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setState(data);
    }
    setIsLoading(false);
  }, [gameId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!session) return;
    const channel = supabase
      .channel(`trivia:${channelId}:${instanceId}`)
      // Game-row changes (begin/advance/finish flip status and
      // question_started_at) are filterable server-side by channel.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trivia_games', filter: `channel_id=eq.${channelId}` },
        (payload) => {
          const row = (payload.new ?? payload.old) as { id?: string };
          if (row.id && row.id !== gameIdRef.current) return;
          load();
        }
      )
      // Answer inserts: subscribed per the design, but intentionally
      // INERT — trivia_answers has no SELECT policy (0105), Realtime
      // enforces SELECT policies per-subscriber, so nothing is ever
      // delivered here. That's the anti-cheat: a readable answers
      // table would leak everyone's selected_index live. Scores reach
      // this screen on every advance via the trivia_games update →
      // refetch above instead.
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trivia_answers' }, (payload) => {
        if ((payload.new as TriviaAnswer).game_id !== gameIdRef.current) return;
        load();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [channelId, session, instanceId, load]);

  // Every action refetches after the RPC resolves instead of relying
  // on the realtime echo — the caller's own UI should never wait on a
  // round-trip through the publication.
  async function begin(): Promise<string | null> {
    const { error: rpcError } = await beginTriviaQuestionRequest(gameId);
    if (rpcError) return rpcError.message;
    await load();
    return null;
  }

  async function answer(chosen: number): Promise<string | null> {
    const { error: rpcError } = await answerTriviaQuestionRequest(gameId, chosen);
    if (rpcError) return rpcError.message;
    await load();
    return null;
  }

  async function advance(): Promise<string | null> {
    const { error: rpcError } = await advanceTriviaQuestionRequest(gameId);
    if (rpcError) return rpcError.message;
    await load();
    return null;
  }

  async function cancel(): Promise<string | null> {
    const { error: rpcError } = await cancelTriviaGameRequest(gameId);
    if (rpcError) return rpcError.message;
    await load();
    return null;
  }

  const isHost = !!session && state?.host_id === session.user.id;

  return { state, isLoading, error, isHost, begin, answer, advance, cancel, refresh: load };
}
