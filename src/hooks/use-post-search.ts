import { useEffect, useState } from 'react';

import { usePostInteractions } from '@/hooks/use-post-interactions';
import { deletePostRequest } from '@/lib/posts';
import { supabase } from '@/lib/supabase';
import type { FeedPost } from '@/types/database';

export function usePostSearch(query: string) {
  const [results, setResults] = useState<FeedPost[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { toggleLike, toggleBookmark, toggleMute, submitPollVote, recordShare } = usePostInteractions(
    results,
    setResults
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    // `ignore` guards against a slower earlier response landing after
    // a faster later one and overwriting it with stale results — the
    // debounce timer alone only stops new timers piling up, it
    // doesn't cancel a request already in flight. React's standard
    // fix for this race (react.dev/learn/synchronizing-with-effects):
    // flip it true in this effect's own cleanup, which runs before
    // the next keystroke's effect.
    let ignore = false;
    const timeout = setTimeout(async () => {
      // Postgres full-text search over feed_posts.search_vector — the
      // same redacting view every other read already goes through, so
      // a search can never surface more about an anonymous Kasa than
      // the normal feed already would (see 0040_search.sql). websearch
      // syntax tolerates arbitrary typed input (quotes, "-exclude")
      // without erroring the way a raw tsquery would.
      const { data, error: fetchError } = await supabase
        .from('feed_posts')
        .select('*')
        .textSearch('search_vector', trimmed, { type: 'websearch', config: 'english' })
        .order('created_at', { ascending: false })
        .limit(30);

      if (ignore) return;
      if (fetchError) {
        setError(fetchError.message);
      } else {
        setError(null);
        setResults(data ?? []);
      }
      setIsLoading(false);
    }, 300);

    return () => {
      ignore = true;
      clearTimeout(timeout);
    };
  }, [query]);

  async function deletePost(postId: string) {
    const previous = results;
    setResults((current) => current.filter((post) => post.id !== postId));
    const { error } = await deletePostRequest(postId);
    if (error) setResults(previous);
  }

  return {
    results,
    isLoading,
    error,
    toggleLike,
    deletePost,
    toggleBookmark,
    toggleMute,
    submitPollVote,
    recordShare,
  };
}
