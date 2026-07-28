import { useCallback, useEffect, useState } from 'react';

import { usePostInteractions } from '@/hooks/use-post-interactions';
import { deletePostRequest } from '@/lib/posts';
import { supabase } from '@/lib/supabase';
import type { FeedPost } from '@/types/database';

const PAGE_SIZE = 15;

// A fresh random seed each time this hook mounts (or refreshes) —
// discover_feed uses it to deterministically decide which ~15% of
// rows get a randomized rank for this session, so infinite-scroll
// pagination stays stable and duplicate-free (same seed = same
// ordering across pages) while a pulled-to-refresh or freshly-opened
// Discover tab gets a genuinely different mix, same as reopening
// Instagram Explore.
function randomSeed(): number {
  return Math.floor(Math.random() * 2_147_483_647);
}

export function useDiscoverFeed() {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [seed, setSeed] = useState(randomSeed);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { toggleLike, toggleBookmark, toggleMute, submitPollVote, recordShare } = usePostInteractions(
    posts,
    setPosts
  );

  const load = useCallback(async (currentSeed: number, offset: number, append: boolean) => {
    if (append) setIsLoadingMore(true);
    else setIsLoading(true);

    const { data, error: fetchError } = await supabase.rpc('discover_feed', {
      p_seed: currentSeed,
      p_limit: PAGE_SIZE,
      p_offset: offset,
    });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      const rows = data ?? [];
      setPosts((current) => (append ? [...current, ...rows] : rows));
      setHasMore(rows.length === PAGE_SIZE);
    }
    setIsLoading(false);
    setIsLoadingMore(false);
  }, []);

  useEffect(() => {
    load(seed, 0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  function refresh() {
    setSeed(randomSeed());
  }

  function loadMore() {
    if (isLoading || isLoadingMore || !hasMore) return;
    load(seed, posts.length, true);
  }

  async function deletePost(postId: string) {
    const previous = posts;
    setPosts((current) => current.filter((post) => post.id !== postId));
    const { error } = await deletePostRequest(postId);
    if (error) setPosts(previous);
  }

  return {
    posts,
    isLoading,
    isLoadingMore,
    hasMore,
    error,
    refresh,
    loadMore,
    toggleLike,
    deletePost,
    toggleBookmark,
    toggleMute,
    submitPollVote,
    recordShare,
  };
}
