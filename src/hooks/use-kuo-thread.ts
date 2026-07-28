import { useCallback, useEffect, useId, useState } from 'react';

import type { ChatMediaType } from '@/lib/chat-media';
import {
  markKuoMessageViewedRequest,
  sendKuoMediaMessageRequest,
  sendKuoMessageRequest,
  sendKuoVoiceMessageRequest,
} from '@/lib/kuo-chat';
import { supabase } from '@/lib/supabase';
import type { KuoMessage, KuoMessageRow } from '@/types/database';

// A focused view of one top-level message plus its direct replies —
// one level deep only (enforced server-side in kuo_messages_insert_member,
// not just assumed here). Queries the raw kuo_messages table directly
// rather than a view: chat isn't anonymous, so there's no redaction
// concern on read, only the membership gate, which kuo_messages' own
// RLS already covers. viewed_by_me isn't in that raw table (it's
// per-viewer, tracked in kuo_message_views), so it's fetched
// separately and merged in — same shape kuo_messages_with_reply_count
// computes server-side for the main channel view.
//
// channelId is passed in (rather than read off the parent message
// once loaded) since replies need it immediately on send, before the
// parent's own row has necessarily loaded — the channel switcher
// already knows which channel this thread lives in.
export function useKuoThread(communityId: string, channelId: string, parentMessageId: string, currentUserId?: string) {
  const instanceId = useId();
  const [parent, setParent] = useState<KuoMessage | null>(null);
  const [replies, setReplies] = useState<KuoMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from('kuo_messages')
      .select('*')
      .or(`id.eq.${parentMessageId},parent_message_id.eq.${parentMessageId}`)
      .order('created_at', { ascending: true });

    if (fetchError) {
      setError(fetchError.message);
      setIsLoading(false);
      return;
    }
    setError(null);

    const rows = data ?? [];
    const viewedIds = new Set<string>();
    if (rows.length > 0) {
      const { data: viewRows } = await supabase
        .from('kuo_message_views')
        .select('message_id')
        .in('message_id', rows.map((r) => r.id));
      for (const v of viewRows ?? []) viewedIds.add(v.message_id);
    }

    const toKuoMessage = (row: KuoMessageRow, replyCount: number): KuoMessage => ({
      ...row,
      is_mine: row.sender_id === currentUserId,
      reply_count: replyCount,
      viewed_by_me: row.sender_id === currentUserId || viewedIds.has(row.id),
    });

    const parentRow = rows.find((r) => r.id === parentMessageId);
    const replyRows = rows.filter((r) => r.id !== parentMessageId);

    setParent(parentRow ? toKuoMessage(parentRow, replyRows.length) : null);
    setReplies(replyRows.map((r) => toKuoMessage(r, 0)));
    setIsLoading(false);
  }, [parentMessageId, currentUserId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    // Same static-name collision class as useKuoChannel/useMessages —
    // a thread screen could in principle be reachable twice-stacked
    // for the same parent message, so key the channel per mount.
    const channel = supabase
      .channel(`kuo-thread:${parentMessageId}:${instanceId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'kuo_messages',
          filter: `parent_message_id=eq.${parentMessageId}`,
        },
        (payload) => {
          const incoming = payload.new as KuoMessageRow;
          setReplies((current) =>
            current.some((r) => r.id === incoming.id)
              ? current
              : [
                  ...current,
                  {
                    ...incoming,
                    is_mine: incoming.sender_id === currentUserId,
                    reply_count: 0,
                    viewed_by_me: incoming.sender_id === currentUserId,
                  },
                ]
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [parentMessageId, currentUserId, instanceId]);

  async function sendReply(content: string): Promise<boolean> {
    if (!content.trim()) return false;
    const { error } = await sendKuoMessageRequest(communityId, channelId, content.trim(), parentMessageId);
    return !error;
  }

  async function sendMediaReply(mediaPath: string, mediaType: ChatMediaType): Promise<boolean> {
    const { error } = await sendKuoMediaMessageRequest(communityId, channelId, mediaPath, mediaType, parentMessageId);
    return !error;
  }

  async function sendVoiceReply(audioUrl: string, durationSeconds: number): Promise<boolean> {
    const { error } = await sendKuoVoiceMessageRequest(communityId, channelId, audioUrl, durationSeconds, parentMessageId);
    return !error;
  }

  async function markViewed(messageId: string): Promise<boolean> {
    const { error } = await markKuoMessageViewedRequest(messageId);
    if (error) return false;
    const flip = (m: KuoMessage) => (m.id === messageId ? { ...m, viewed_by_me: true } : m);
    setParent((current) => (current ? flip(current) : current));
    setReplies((current) => current.map(flip));
    return true;
  }

  return { parent, replies, isLoading, error, sendReply, sendMediaReply, sendVoiceReply, markViewed };
}
