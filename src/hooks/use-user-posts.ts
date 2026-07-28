import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { supabase } from '@/lib/supabase';
import type { FeedPost } from '@/types/database';

// "Their Kasa" grid on /user/[id] — get_user_posts (0055) already
// excludes anonymous posts server-side, so nothing extra to filter
// here, unlike useMyPosts this can't just select is_mine=true since
// that's only ever true for the caller's own posts.
export function useUserPosts(targetUserId: string) {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase.rpc('get_user_posts', { target_user_id: targetUserId });
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setPosts(data ?? []);
    }
    setIsLoading(false);
  }, [targetUserId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return { posts, isLoading, error, refresh: load };
}
