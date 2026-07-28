import { supabase } from '@/lib/supabase';

export function recordShareRequest(postId: string, userId: string) {
  return supabase.from('shares').insert({ post_id: postId, user_id: userId });
}
