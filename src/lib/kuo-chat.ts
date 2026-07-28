import { supabase } from '@/lib/supabase';
import type { ChatMediaType } from '@/lib/chat-media';

export function sendKuoMessageRequest(
  communityId: string,
  channelId: string,
  content: string,
  parentMessageId?: string
) {
  return supabase.from('kuo_messages').insert({
    community_id: communityId,
    channel_id: channelId,
    content,
    parent_message_id: parentMessageId ?? null,
  });
}

export function sendKuoMediaMessageRequest(
  communityId: string,
  channelId: string,
  mediaPath: string,
  mediaType: ChatMediaType,
  parentMessageId?: string
) {
  return supabase.from('kuo_messages').insert({
    community_id: communityId,
    channel_id: channelId,
    media_path: mediaPath,
    media_type: mediaType,
    view_once: true,
    parent_message_id: parentMessageId ?? null,
  });
}

export function sendKuoVoiceMessageRequest(
  communityId: string,
  channelId: string,
  audioUrl: string,
  durationSeconds: number,
  parentMessageId?: string
) {
  return supabase.from('kuo_messages').insert({
    community_id: communityId,
    channel_id: channelId,
    audio_url: audioUrl,
    audio_duration_seconds: durationSeconds,
    parent_message_id: parentMessageId ?? null,
  });
}

export function markKuoMessageViewedRequest(messageId: string) {
  return supabase.rpc('mark_kuo_message_viewed', { target_message_id: messageId });
}
