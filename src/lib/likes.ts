import { supabase } from '@/lib/supabase';

export function toggleLikeRequest(postId: string, userId: string, wasLiked: boolean) {
  // The un-like path goes through the unlike_post RPC (0089), not a
  // raw .delete(): likes has no SELECT policy, and Postgres requires a
  // DELETE target to satisfy SELECT visibility, so the raw call
  // silently affected 0 rows — un-liking never actually persisted.
  return wasLiked
    ? supabase.rpc('unlike_post', { target_post_id: postId })
    : supabase.from('likes').insert({ post_id: postId, user_id: userId });
}
