import { supabase } from '@/lib/supabase';

export function markAllNotificationsReadRequest(userId: string) {
  return supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', userId)
    .is('read_at', null);
}

// Mute/unmute a Kuo's general chat activity — @mentions still notify
// regardless (enforced at creation time in notify_mentions, not here).
export function toggleKuoMuteRequest(communityId: string, userId: string, wasMuted: boolean) {
  return wasMuted
    ? supabase.from('notification_mutes').delete().eq('community_id', communityId).eq('user_id', userId)
    : supabase.from('notification_mutes').insert({ community_id: communityId, user_id: userId });
}

// Mute/unmute further comment/reply notifications on one Kasa thread.
export function toggleKasaThreadMuteRequest(postId: string, userId: string, wasMuted: boolean) {
  return wasMuted
    ? supabase.from('notification_mutes').delete().eq('post_id', postId).eq('user_id', userId)
    : supabase.from('notification_mutes').insert({ post_id: postId, user_id: userId });
}

// Per-Kuo mentions-only override (independent of the global one on
// profiles.mentions_only).
export function setKuoMentionsOnlyRequest(communityId: string, userId: string, value: boolean) {
  return supabase
    .from('community_members')
    .update({ mentions_only: value })
    .eq('community_id', communityId)
    .eq('user_id', userId);
}
