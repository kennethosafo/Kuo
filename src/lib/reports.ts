import { supabase } from '@/lib/supabase';

export function submitReport(postId: string, reason: string) {
  return supabase.from('reports').insert({ post_id: postId, reason });
}

export function reportCommunity(communityId: string, reason: string) {
  return supabase.from('reports').insert({ community_id: communityId, reason });
}

export function reportKuoMessage(messageId: string, reason: string) {
  return supabase.from('reports').insert({ kuo_message_id: messageId, reason });
}

export function reportEvent(eventId: string, reason: string) {
  return supabase.from('reports').insert({ event_id: eventId, reason });
}

export function reportUser(userId: string, reason: string) {
  return supabase.from('reports').insert({ reported_user_id: userId, reason });
}

export function getMyReports() {
  return supabase.from('my_reports').select('*');
}
