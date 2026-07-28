import { supabase } from '@/lib/supabase';

export function toggleBookmarkRequest(postId: string, userId: string, wasBookmarked: boolean) {
  return wasBookmarked
    ? supabase.from('bookmarks').delete().eq('post_id', postId).eq('user_id', userId)
    : supabase.from('bookmarks').insert({ post_id: postId, user_id: userId });
}
