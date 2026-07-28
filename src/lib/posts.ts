import { supabase } from '@/lib/supabase';

// posts has no SELECT policy on the raw table (reads go through
// feed_posts — see 0001/0080), and Postgres requires a DELETE target
// to satisfy SELECT visibility, so a plain .delete() call silently
// affects 0 rows: the UI would hide the post and it would reappear on
// refetch. delete_post (0089) does the ownership check itself via
// SECURITY DEFINER instead — same fix as delete_story (0084).
export function deletePostRequest(postId: string) {
  return supabase.rpc('delete_post', { target_post_id: postId });
}
