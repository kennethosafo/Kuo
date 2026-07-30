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

// Q&A card share into a Kuo channel (0103) — the first share-to-Kuo
// content path; same fallback-content contract as the DM side
// (src/lib/messages.ts sendSharedQaRequest).
export function sendKuoSharedQaRequest(communityId: string, channelId: string, profileId: string) {
  return supabase.from('kuo_messages').insert({
    community_id: communityId,
    channel_id: channelId,
    content: 'Ask me anything on Kuo',
    shared_profile_id: profileId,
  });
}

// Document message into a Kuo channel (0107) — same fallback-content
// contract as the DM side (src/lib/messages.ts
// sendDocumentMessageRequest).
export function sendKuoDocumentMessageRequest(
  communityId: string,
  channelId: string,
  path: string,
  name: string,
  size: number,
  parentMessageId?: string
) {
  return supabase.from('kuo_messages').insert({
    community_id: communityId,
    channel_id: channelId,
    content: name,
    document_path: path,
    document_name: name,
    document_size: size,
    parent_message_id: parentMessageId ?? null,
  });
}
