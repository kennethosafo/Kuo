import { supabase } from '@/lib/supabase';

// RLS (kuo_messages_update_pin_admin) is the real enforcement — only
// an owner/admin's update actually satisfies it — this just shapes
// the request. A guard trigger separately rejects touching any column
// here besides pinned_at/pinned_by (see 0041_kuo_pinned_messages.sql).
export function pinKuoMessageRequest(messageId: string, userId: string) {
  return supabase
    .from('kuo_messages')
    .update({ pinned_at: new Date().toISOString(), pinned_by: userId })
    .eq('id', messageId);
}

export function unpinKuoMessageRequest(messageId: string) {
  return supabase.from('kuo_messages').update({ pinned_at: null, pinned_by: null }).eq('id', messageId);
}
