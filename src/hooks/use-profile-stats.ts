import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

export function useProfileStats() {
  const [postCount, setPostCount] = useState(0);
  const [likesReceived, setLikesReceived] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    supabase
      .from('feed_posts')
      .select('id, like_count')
      .eq('is_mine', true)
      .then(({ data, error: fetchError }) => {
        if (!isMounted) return;
        if (fetchError) {
          // A failed fetch must not report 0/0 as if that were the
          // real count — a user with real posts seeing "0 Kasa" would
          // reasonably think their account lost data, not that the
          // request merely failed.
          setError(fetchError.message);
        } else {
          setError(null);
          setPostCount(data?.length ?? 0);
          setLikesReceived((data ?? []).reduce((sum, post) => sum + post.like_count, 0));
        }
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return { postCount, likesReceived, isLoading, error };
}
