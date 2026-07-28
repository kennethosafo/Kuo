import { supabase } from '@/lib/supabase';

export function blockUser(targetUserId: string) {
  return supabase.rpc('block_user', { target_user_id: targetUserId });
}

export function unblockUser(targetUserId: string) {
  return supabase.rpc('unblock_user', { target_user_id: targetUserId });
}

export function getBlockedUsers() {
  return supabase.from('blocks_with_profile').select('*').order('created_at', { ascending: false });
}
