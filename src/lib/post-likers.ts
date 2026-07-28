import { supabase } from '@/lib/supabase';

export function fetchPostLikers(postId: string) {
  return supabase.rpc('get_post_likers', { target_post_id: postId });
}
