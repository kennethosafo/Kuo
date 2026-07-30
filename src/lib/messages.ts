import { supabase } from '@/lib/supabase';
import type { ChatMediaType } from '@/lib/chat-media';

export function getOrCreateDm(otherUserId: string) {
  return supabase.rpc('get_or_create_dm', { other_user_id: otherUserId });
}

// Group DMs (0102): name is optional — an empty string stores null and
// the inbox falls back to a comma-joined member-name title
// (conversations_with_preview.group_title).
export function createGroupRequest(name: string, memberIds: string[]) {
  return supabase.rpc('create_group_conversation', { group_name: name, member_ids: memberIds });
}

export function addGroupMemberRequest(conversationId: string, userId: string) {
  return supabase.rpc('add_group_member', { target_conversation_id: conversationId, new_user_id: userId });
}

export function sendMessageRequest(conversationId: string, content: string, parentMessageId?: string) {
  return supabase
    .from('messages')
    .insert({ conversation_id: conversationId, content, parent_message_id: parentMessageId ?? null });
}

export function sendMediaMessageRequest(
  conversationId: string,
  mediaPath: string,
  mediaType: ChatMediaType,
  parentMessageId?: string
) {
  return supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      media_path: mediaPath,
      media_type: mediaType,
      view_once: true,
      parent_message_id: parentMessageId ?? null,
    });
}

export function sendVoiceMessageRequest(
  conversationId: string,
  audioUrl: string,
  durationSeconds: number,
  parentMessageId?: string
) {
  return supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      audio_url: audioUrl,
      audio_duration_seconds: durationSeconds,
      parent_message_id: parentMessageId ?? null,
    });
}

// content is a minimal fallback, not what actually renders — the
// bubble shows a live preview fetched by shared_post_id (see
// MessageBubble in message/[conversationId].tsx), which stays correct
// even if the post is later edited. It's still necessary: if the
// shared post is later deleted, shared_post_id gets set to null (see
// 0081/0082) — without a real content value already sitting there,
// that update would itself fail messages_content_or_media_check, and
// the post could never be deleted at all.
export function sendSharedPostRequest(conversationId: string, postId: string) {
  return supabase.from('messages').insert({ conversation_id: conversationId, content: 'Shared a Kasa', shared_post_id: postId });
}

// Q&A card share (0103) — same fallback-content contract as shared
// posts/events: the bubble renders the live card from
// shared_profile_id, the text carries the row if the profile is
// deleted (on delete set null) and feeds inbox previews/push copy.
export function sendSharedQaRequest(conversationId: string, profileId: string) {
  return supabase
    .from('messages')
    .insert({ conversation_id: conversationId, content: 'Ask me anything on Kuo', shared_profile_id: profileId });
}

// Document message (0107) — the filename rides as content so inbox
// previews, quote blocks, and push copy all show it with no extra
// work; the card itself renders from the document_* columns.
export function sendDocumentMessageRequest(conversationId: string, path: string, name: string, size: number) {
  return supabase
    .from('messages')
    .insert({ conversation_id: conversationId, content: name, document_path: path, document_name: name, document_size: size });
}

// Same fallback-content posture as sendSharedPostRequest above: the
// bubble renders a live preview fetched by shared_event_id through the
// viewer's own events_feed (see MessageBubble in
// message/[conversationId].tsx), but a real content value must already
// be sitting on the row — if the event is later deleted,
// shared_event_id gets set to null (see 0094) and without content that
// update would itself fail messages_content_or_media_check, so the
// event could never be deleted at all. The fallback is also what the
// inbox preview shows.
export function sendSharedEventRequest(conversationId: string, eventId: string) {
  return supabase.from('messages').insert({ conversation_id: conversationId, content: 'Shared an event', shared_event_id: eventId });
}

export function markDmMessageViewedRequest(messageId: string) {
  return supabase.rpc('mark_dm_message_viewed', { target_message_id: messageId });
}

export function markConversationReadRequest(conversationId: string, userId: string) {
  return supabase
    .from('conversation_participants')
    .update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);
}
