import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { showToast } from '@/components/ui/toast';
import { useAuth } from '@/contexts/auth-context';
import type { ChatMediaType } from '@/lib/chat-media';
import { startTicTacToeRequest } from '@/lib/games';
import { captureException } from '@/lib/sentry';
import {
  addMessageReactionRequest,
  getMessageReactionsRequest,
  removeMessageReactionRequest,
  type MessageReactionEmoji,
} from '@/lib/message-reactions';
import {
  markConversationReadRequest,
  markDmMessageViewedRequest,
  sendDocumentMessageRequest,
  sendMediaMessageRequest,
  sendMessageRequest,
  sendVoiceMessageRequest,
} from '@/lib/messages';
import { supabase } from '@/lib/supabase';
import type { Game, Message, MessageReaction } from '@/types/database';

// One screenful of history per fetch — the thread opens on the latest
// page (fetched descending, then reversed so state stays ascending for
// the grouping/realtime logic below), older pages prepend as you
// scroll up.
const PAGE_SIZE = 30;

// A locally-queued text message: pending until the realtime INSERT for
// the real row lands (or failed if the insert errored). Real rows never
// carry localStatus — its presence is also what makes a bubble
// removable via discardMessage.
export type LocalMessage = Message & { localStatus?: 'pending' | 'failed' };

// Reconciliation window for matching a realtime INSERT back to its
// optimistic bubble. The messages table has no client-txn-id column
// (and may not gain one), so the match is necessarily a heuristic —
// same sender, identical content, optimistic copy stamped within this
// window of client-now. 60s comfortably covers slow networks without
// risking a false match against a genuinely repeated message. Known
// tradeoff of having no real idempotency key: a retry fired after an
// ambiguous failure (request errored client-side but the row actually
// committed) can deliver the same text twice — same edge case every
// heuristic-based messenger shares.
const OPTIMISTIC_MATCH_WINDOW_MS = 60_000;

// Reactions live alongside messages as a messageId → rows map. The
// whole loaded window's reactions are refetched with each page;
// realtime INSERT/DELETE events patch individual rows in between.
export type MessageReactionsMap = Record<string, MessageReaction[]>;

function groupReactions(rows: MessageReaction[]): MessageReactionsMap {
  const map: MessageReactionsMap = {};
  for (const row of rows) {
    (map[row.message_id] ??= []).push(row);
  }
  return map;
}

// Optimistic send for TEXT messages (media/voice upload first, so they
// stay non-optimistic). The bubble renders instantly with a pending
// state; the realtime INSERT handler below reconciles it into the real
// row — the optimistic copy lives in the same array, so pagination and
// grouping treat it like any other message.
export function useMessages(conversationId: string) {
  const { session } = useAuth();
  const instanceId = useId();
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [reactions, setReactions] = useState<MessageReactionsMap>({});
  const [gamesById, setGamesById] = useState<Record<string, Game>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The realtime reaction handlers below can't filter server-side (the
  // table has no conversation_id column to filter on), so they check
  // membership against the loaded window instead — kept in a ref so
  // the subscription never goes stale.
  const loadedIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    loadedIdsRef.current = new Set(messages.map((m) => m.id));
  }, [messages]);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      // Latest page first; id breaks created_at ties so the keyset in
      // loadOlder lines up with a deterministic order.
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGE_SIZE);
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      const rows = data ?? [];
      setMessages([...rows].reverse());
      setHasMore(rows.length === PAGE_SIZE);
      if (rows.length > 0) {
        const { data: reactionRows } = await getMessageReactionsRequest(rows.map((m) => m.id));
        setReactions(groupReactions(reactionRows ?? []));
      }
      // Games in this conversation are few by design (one active at a
      // time, 0106) — fetch them all once and let realtime patch them.
      const { data: gameRows } = await supabase
        .from('games')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(20);
      setGamesById(Object.fromEntries((gameRows ?? []).map((g) => [g.id, g])));
    }
    setIsLoading(false);
  }, [conversationId]);

  useEffect(() => {
    load();
  }, [load]);

  // Keyset on the oldest loaded message — an offset would skip rows
  // the moment a new message lands mid-pagination.
  async function loadOlder() {
    if (isLoading || isLoadingMore || !hasMore || messages.length === 0) return;
    setIsLoadingMore(true);
    const oldest = messages[0];
    const { data, error: fetchError } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      // Timestamps quoted — the or() grammar treats unquoted dots and
      // colons as syntax.
      .or(`created_at.lt."${oldest.created_at}",and(created_at.eq."${oldest.created_at}",id.lt.${oldest.id})`)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGE_SIZE);
    if (fetchError) {
      setError(fetchError.message);
    } else {
      const rows = (data ?? []).reverse();
      // Dedup against the realtime INSERT racing this fetch — a
      // message that arrived between the two queries is already in
      // state and must not land twice.
      setMessages((current) => {
        const seen = new Set(current.map((m) => m.id));
        return [...rows.filter((m) => !seen.has(m.id)), ...current];
      });
      setHasMore((data ?? []).length === PAGE_SIZE);
      if (rows.length > 0) {
        const { data: reactionRows } = await getMessageReactionsRequest(rows.map((m) => m.id));
        // Merge, don't replace — the latest page's reactions are
        // already in state from load().
        setReactions((current) => ({ ...current, ...groupReactions(reactionRows ?? []) }));
      }
    }
    setIsLoadingMore(false);
  }

  useEffect(() => {
    if (!session) return;
    // supabase-js builders are lazy — without .then() the request
    // never fires, which left last_read_at stale and the unread badge
    // stuck (real bug, caught live 2026-07-19).
    markConversationReadRequest(conversationId, session.user.id).then(() => {});
  }, [conversationId, session, messages.length]);

  useEffect(() => {
    // Static channel name would collide if this hook is ever mounted
    // twice for the same conversation at once — e.g. open a thread, tap
    // the partner's avatar to view their profile (thread stays mounted
    // underneath), then tap "Message" there: getOrCreateDm resolves to
    // this exact conversationId and pushes a second thread screen on
    // top. Same root cause as useConnections' collision, same fix.
    const channel = supabase
      .channel(`messages:${conversationId}:${instanceId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const incoming = payload.new as Message;
          setMessages((current) => {
            if (current.some((m) => m.id === incoming.id)) return current;
            // Reconcile the optimistic copy of our own send through
            // this same handler (heuristic — see the window constant
            // above). The OLDEST matching pending bubble is consumed
            // one-for-one, so double-tapping send with identical text
            // still ends up as exactly two bubbles, and a
            // failed-then-retried message is replaced in place rather
            // than duplicated.
            const optimisticIndex = current.findIndex(
              (m) =>
                m.localStatus === 'pending' &&
                m.sender_id === incoming.sender_id &&
                m.content === incoming.content &&
                // Compare against client-now (the same clock that
                // stamped the optimistic bubble) rather than the
                // row's server-side created_at — server/client clock
                // skew would otherwise silently break the match.
                Date.now() - new Date(m.created_at).getTime() < OPTIMISTIC_MATCH_WINDOW_MS
            );
            if (optimisticIndex >= 0) {
              const next = [...current];
              next[optimisticIndex] = incoming;
              return next;
            }
            return [...current, incoming];
          });
        }
      )
      .on(
        // A view-once photo/video disappearing is only visible to the
        // sender if they see the "Opened" state land live — otherwise
        // they'd only find out on next reload.
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const updated = payload.new as Message;
          setMessages((current) => current.map((m) => (m.id === updated.id ? updated : m)));
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'message_reactions' },
        (payload) => {
          const row = payload.new as MessageReaction;
          // No conversation filter possible server-side — ignore
          // reactions for messages outside the loaded window (RLS
          // already limits events to the caller's own conversations).
          if (!loadedIdsRef.current.has(row.message_id)) return;
          setReactions((current) => {
            const existing = current[row.message_id] ?? [];
            if (existing.some((r) => r.id === row.id)) return current;
            // Absorb the optimistic copy of our own reaction from
            // toggleReaction, the same way the messages handler above
            // reconciles optimistic sends.
            const settled = existing.filter(
              (r) => !(r.user_id === row.user_id && r.id.startsWith('optimistic-reaction-'))
            );
            return { ...current, [row.message_id]: [...settled, row] };
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'message_reactions' },
        (payload) => {
          // DELETE payloads carry only the primary key (default
          // replica identity — no migration opts this table into
          // REPLICA IDENTITY FULL), so message_id is recovered by
          // finding the row in state.
          const removedId = (payload.old as { id?: string }).id;
          if (!removedId) return;
          setReactions((current) => {
            for (const [messageId, rows] of Object.entries(current)) {
              if (rows.some((r) => r.id === removedId)) {
                const remaining = rows.filter((r) => r.id !== removedId);
                const next = { ...current };
                if (remaining.length === 0) {
                  delete next[messageId];
                } else {
                  next[messageId] = remaining;
                }
                return next;
              }
            }
            return current;
          });
        }
      )
      .on(
        // Tic-tac-toe (0106): the board card renders the live game row,
        // so both players converge on every move without message edits.
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'games', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const game = payload.new as Game;
          setGamesById((current) => ({ ...current, [game.id]: game }));
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'games', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const game = payload.new as Game;
          setGamesById((current) => ({ ...current, [game.id]: game }));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, instanceId]);

  // Fire-and-forget delivery for one optimistic bubble: an error flips
  // that bubble to failed (nothing else to roll back — the row never
  // existed); on success there is deliberately nothing to do, because
  // the realtime INSERT replaces the pending copy. If the INSERT beats
  // the response (the common race), the entry is already gone and the
  // failure path's id lookup simply finds nothing to mark.
  async function deliverOptimistic(localId: string, content: string, parentMessageId?: string) {
    const { error } = await sendMessageRequest(conversationId, content, parentMessageId);
    if (error) {
      setMessages((current) =>
        current.map((m) => (m.id === localId ? { ...m, localStatus: 'failed' as const } : m))
      );
    }
  }

  // Resolves true as soon as the optimistic bubble is queued — delivery
  // failure is surfaced on the bubble itself (failed state + retry),
  // not through this return value, so callers can clear their draft
  // immediately instead of blocking on the realtime round-trip.
  function sendMessage(content: string, parentMessageId?: string): Promise<boolean> {
    const text = content.trim();
    if (!text || !session) return Promise.resolve(false);
    const optimistic: LocalMessage = {
      id: `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      conversation_id: conversationId,
      sender_id: session.user.id,
      content: text,
      created_at: new Date().toISOString(),
      media_path: null,
      media_type: null,
      audio_url: null,
      audio_duration_seconds: null,
      shared_post_id: null,
      shared_event_id: null,
      shared_profile_id: null,
      game_id: null,
      document_path: null,
      document_name: null,
      document_size: null,
      parent_message_id: parentMessageId ?? null,
      view_once: false,
      viewed_at: null,
      search_vector: null,
      localStatus: 'pending',
    };
    setMessages((current) => [...current, optimistic]);
    void deliverOptimistic(optimistic.id, text, parentMessageId);
    return Promise.resolve(true);
  }

  function retryMessage(localId: string) {
    const target = messages.find((m) => m.id === localId && m.localStatus === 'failed');
    if (!target?.content) return;
    // Re-stamp created_at so the reconciliation window (measured from
    // client-now) still covers this delivery attempt — retrying an
    // hour-old failed message must reconcile, not append a duplicate.
    const retriedAt = new Date().toISOString();
    setMessages((current) =>
      current.map((m) => (m.id === localId ? { ...m, created_at: retriedAt, localStatus: 'pending' as const } : m))
    );
    void deliverOptimistic(localId, target.content, target.parent_message_id ?? undefined);
  }

  // The localStatus guard keeps this from ever removing a real row —
  // only bubbles that exist solely on this client can be discarded.
  function discardMessage(localId: string) {
    setMessages((current) => current.filter((m) => m.id !== localId || !m.localStatus));
  }

  async function sendMedia(mediaPath: string, mediaType: ChatMediaType, parentMessageId?: string): Promise<boolean> {
    const { error } = await sendMediaMessageRequest(conversationId, mediaPath, mediaType, parentMessageId);
    return !error;
  }

  async function sendVoice(audioUrl: string, durationSeconds: number, parentMessageId?: string): Promise<boolean> {
    const { error } = await sendVoiceMessageRequest(conversationId, audioUrl, durationSeconds, parentMessageId);
    return !error;
  }

  // Documents (0107) — upload-first like media, never optimistic.
  async function sendDocument(path: string, name: string, size: number): Promise<boolean> {
    const { error } = await sendDocumentMessageRequest(conversationId, path, name, size);
    return !error;
  }

  // WhatsApp-style toggle: tapping the emoji you already reacted with
  // removes your reaction; tapping a different one replaces it. The
  // replace is a delete + insert (no UPDATE policy server-side — see
  // 0095_dm_replies_and_reactions.sql's header for why that's safe).
  async function toggleReaction(messageId: string, emoji: MessageReactionEmoji) {
    if (!session) return;
    const target = messages.find((m) => m.id === messageId);
    // Reactions only exist on real, delivered rows — an optimistic
    // bubble's id doesn't exist server-side yet (and may never).
    if (!target || target.localStatus) return;
    const userId = session.user.id;
    const previousRows = reactions[messageId] ?? [];
    const mine = previousRows.find((r) => r.user_id === userId);
    const removing = mine?.emoji === emoji;

    // Optimistic — the realtime INSERT/DELETE would land the same
    // shape a moment later; on error the previous rows are restored.
    const nextRows = removing
      ? previousRows.filter((r) => r.user_id !== userId)
      : [
          ...previousRows.filter((r) => r.user_id !== userId),
          {
            id: `optimistic-reaction-${Date.now()}`,
            message_id: messageId,
            user_id: userId,
            emoji,
            created_at: new Date().toISOString(),
          },
        ];
    setReactions((current) => ({ ...current, [messageId]: nextRows }));

    if (mine) {
      const { error } = await removeMessageReactionRequest(messageId, userId);
      if (error) {
        setReactions((current) => ({ ...current, [messageId]: previousRows }));
        return;
      }
    }
    if (!removing) {
      const { error } = await addMessageReactionRequest(messageId, userId, emoji);
      if (error) {
        setReactions((current) => ({ ...current, [messageId]: previousRows }));
      }
    }
  }

  // Optimistic: flips this client's own view to "Opened" immediately
  // rather than waiting on the Realtime round-trip, since the viewer
  // is the one who just consumed it.
  async function markViewed(messageId: string): Promise<boolean> {
    const { error } = await markDmMessageViewedRequest(messageId);
    if (error) return false;
    setMessages((current) =>
      current.map((m) => (m.id === messageId ? { ...m, viewed_at: new Date().toISOString() } : m))
    );
    return true;
  }

  // Starts a tic-tac-toe game (0106) — the RPC creates the game row
  // AND its challenge message; both land here via realtime.
  async function startGame(): Promise<boolean> {
    const { error } = await startTicTacToeRequest(conversationId);
    if (error) {
      captureException(error);
      showToast({ message: error.message, tone: 'danger' });
      return false;
    }
    return true;
  }

  return { messages, reactions, gamesById, isLoading, isLoadingMore, hasMore, error, loadOlder, sendMessage, sendMedia, sendVoice, sendDocument, retryMessage, discardMessage, markViewed, toggleReaction, startGame };
}
