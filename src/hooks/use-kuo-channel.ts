import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import type { ChatMediaType } from '@/lib/chat-media';
import { markKuoChannelReadRequest } from '@/lib/kuo-channels';
import { markKuoMessageViewedRequest, sendKuoDocumentMessageRequest, sendKuoMediaMessageRequest, sendKuoMessageRequest, sendKuoVoiceMessageRequest } from '@/lib/kuo-chat';
import {
  addKuoMessageReactionRequest,
  getKuoMessageReactionsRequest,
  removeKuoMessageReactionRequest,
  type KuoMessageReactionEmoji,
} from '@/lib/kuo-message-reactions';
import { supabase } from '@/lib/supabase';
import type { KuoMessage, KuoMessageReaction, KuoMessageRow } from '@/types/database';

// The channel opens on the latest page (fetched descending, then
// reversed so state stays ascending — matching the view's own
// ORDER BY created_at asc and the realtime append below); older
// pages prepend on demand.
const PAGE_SIZE = 50;
type ReactionsMap = Record<string, KuoMessageReaction[]>;

function groupReactions(rows: KuoMessageReaction[]): ReactionsMap {
  const map: ReactionsMap = {};
  for (const row of rows) (map[row.message_id] ??= []).push(row);
  return map;
}

// Modeled directly on hooks/use-messages.ts (DMs) — same no-optimistic-
// insert reasoning (Realtime broadcasts every INSERT back to the
// sender too, so waiting for the round-trip avoids needing to
// reconcile a local echo against it) and the same mark-as-read-on-view
// pattern. The one thing DMs didn't need: a single Realtime
// subscription here covers both new top-level messages (appended to
// this list) and new replies (which only bump the parent's
// reply_count here — the reply itself lives in the thread view, see
// use-kuo-thread.ts).
//
// Scoped by channel_id, not community_id (Task 4: multiple channels
// per Kuo) — communityId is still needed for sends, since every
// kuo_messages row carries both (the insert policy checks channel_id
// actually belongs to community_id).
export function useKuoChannel(communityId: string, channelId: string) {
  const { session } = useAuth();
  const instanceId = useId();
  const [messages, setMessages] = useState<KuoMessage[]>([]);
  const [reactions, setReactions] = useState<ReactionsMap>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadedIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    loadedIdsRef.current = new Set(messages.map((message) => message.id));
  }, [messages]);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from('kuo_messages_with_reply_count')
      .select('*')
      .eq('channel_id', channelId)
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
      if (rows.length) {
        const { data: reactionRows } = await getKuoMessageReactionsRequest(rows.map((message) => message.id));
        setReactions(groupReactions(reactionRows ?? []));
      }
    }
    setIsLoading(false);
  }, [channelId]);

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
      .from('kuo_messages_with_reply_count')
      .select('*')
      .eq('channel_id', channelId)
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
      if (rows.length) {
        const { data: reactionRows } = await getKuoMessageReactionsRequest(rows.map((message) => message.id));
        setReactions((current) => ({ ...current, ...groupReactions(reactionRows ?? []) }));
      }
    }
    setIsLoadingMore(false);
  }

  useEffect(() => {
    if (!session) return;
    // Lazy builder — must be .then()'d or the request never fires
    // (same stuck-unread-badge bug as use-messages.ts).
    markKuoChannelReadRequest(channelId, session.user.id).then(() => {});
  }, [channelId, session, messages.length]);

  useEffect(() => {
    // Static channel name would collide if this hook mounts twice for
    // the same channel at once — e.g. open a Kuo chat (lands on its
    // default channel), tap search (chat screen stays mounted
    // underneath), tap a result back into the same community: pushes a
    // second kuo-chat/[id] screen that also lands on the same default
    // channel. Same root cause/fix as useConnections' collision.
    const channel = supabase
      .channel(`kuo-chat:${channelId}:${instanceId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'kuo_messages', filter: `channel_id=eq.${channelId}` },
        (payload) => {
          const incoming = payload.new as KuoMessageRow;

          if (incoming.parent_message_id) {
            setMessages((current) =>
              current.map((m) =>
                m.id === incoming.parent_message_id ? { ...m, reply_count: m.reply_count + 1 } : m
              )
            );
            return;
          }

          setMessages((current) =>
            current.some((m) => m.id === incoming.id)
              ? current
              : [
                  ...current,
                  {
                    ...incoming,
                    is_mine: incoming.sender_id === session?.user.id,
                    reply_count: 0,
                    // A message that just arrived can't have been
                    // opened by anyone yet, except the sender, who
                    // can always re-open their own send.
                    viewed_by_me: incoming.sender_id === session?.user.id,
                  },
                ]
          );
        }
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'kuo_message_reactions' }, (payload) => {
        const row = payload.new as KuoMessageReaction;
        if (!loadedIdsRef.current.has(row.message_id)) return;
        setReactions((current) => {
          const rows = current[row.message_id] ?? [];
          return rows.some((reaction) => reaction.id === row.id)
            ? current
            : { ...current, [row.message_id]: [...rows.filter((reaction) => !(reaction.user_id === row.user_id && reaction.id.startsWith('optimistic-'))), row] };
        });
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'kuo_message_reactions' }, (payload) => {
        const removedId = (payload.old as { id?: string }).id;
        if (!removedId) return;
        setReactions((current) => {
          for (const [messageId, rows] of Object.entries(current)) {
            if (!rows.some((reaction) => reaction.id === removedId)) continue;
            const nextRows = rows.filter((reaction) => reaction.id !== removedId);
            const next = { ...current };
            if (nextRows.length) next[messageId] = nextRows;
            else delete next[messageId];
            return next;
          }
          return current;
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [channelId, session, instanceId]);

  async function sendMessage(content: string): Promise<boolean> {
    if (!content.trim()) return false;
    const { error } = await sendKuoMessageRequest(communityId, channelId, content.trim());
    return !error;
  }

  async function sendMedia(mediaPath: string, mediaType: ChatMediaType): Promise<boolean> {
    const { error } = await sendKuoMediaMessageRequest(communityId, channelId, mediaPath, mediaType);
    return !error;
  }

  async function sendVoice(audioUrl: string, durationSeconds: number): Promise<boolean> {
    const { error } = await sendKuoVoiceMessageRequest(communityId, channelId, audioUrl, durationSeconds);
    return !error;
  }

  // Documents (0107) — persistent, never view-once, upload-first.
  async function sendDocument(path: string, name: string, size: number): Promise<boolean> {
    const { error } = await sendKuoDocumentMessageRequest(communityId, channelId, path, name, size);
    return !error;
  }

  async function markViewed(messageId: string): Promise<boolean> {
    const { error } = await markKuoMessageViewedRequest(messageId);
    if (error) return false;
    setMessages((current) => current.map((m) => (m.id === messageId ? { ...m, viewed_by_me: true } : m)));
    return true;
  }

  async function toggleReaction(messageId: string, emoji: KuoMessageReactionEmoji) {
    if (!session || !messages.some((message) => message.id === messageId)) return;
    const userId = session.user.id;
    const previous = reactions[messageId] ?? [];
    const mine = previous.find((reaction) => reaction.user_id === userId);
    const removing = mine?.emoji === emoji;
    const next = removing
      ? previous.filter((reaction) => reaction.user_id !== userId)
      : [...previous.filter((reaction) => reaction.user_id !== userId), { id: `optimistic-${Date.now()}`, message_id: messageId, user_id: userId, emoji, created_at: new Date().toISOString() }];
    setReactions((current) => ({ ...current, [messageId]: next }));
    if (mine) {
      const { error: removeError } = await removeKuoMessageReactionRequest(messageId, userId);
      if (removeError) {
        setReactions((current) => ({ ...current, [messageId]: previous }));
        return;
      }
    }
    if (!removing) {
      const { error: addError } = await addKuoMessageReactionRequest(messageId, userId, emoji);
      if (addError) setReactions((current) => ({ ...current, [messageId]: previous }));
    }
  }

  return { messages, reactions, isLoading, isLoadingMore, hasMore, error, loadOlder, sendMessage, sendMedia, sendVoice, sendDocument, markViewed, toggleReaction };
}
