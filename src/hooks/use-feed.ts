import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { usePostInteractions } from '@/hooks/use-post-interactions';
import { deletePostRequest } from '@/lib/posts';
import { supabase } from '@/lib/supabase';
import type { FeedPost, PostCategory } from '@/types/database';

const PAGE_SIZE = 20;

// Keyset cursor over the feed's exact ordering — is_spotlight desc,
// then created_at desc, then id desc as the deterministic tie-break
// (is_spotlight is a boolean and created_at isn't unique, so neither
// alone can paginate without skipping/duplicating rows across pages).
type FeedCursor = { isSpotlight: boolean; createdAt: string; id: string };

// `schoolFilter` is structural readiness for multi-campus, not an
// active feature yet — no caller passes it today, so the feed still
// shows everyone. When it IS wired up (a school picker/context feeding
// a value in), be aware: this filters on the view's `school` output
// column, which is null-redacted for anonymous posts (same as
// author_display_name). That means an anonymous post from the
// filtered school would be incorrectly excluded once this is actually
// turned on. Fine for a single campus; if/when a second campus goes
// live, revisit with a SECURITY DEFINER function that filters on the
// raw (unredacted) posts.author_school while still redacting the
// displayed fields — a plain view can't do both at once.
//
// `categoryFilter`, unlike school, IS active (the feed's category
// tabs pass it in) and has none of the redaction caveat above —
// category isn't an identity field, so it's never null-redacted for
// anonymous posts, and filtering on it can't hide anonymous content.
//
// `communityFilter` picks which world you're looking at: pass a
// community id to get that community's own feed, or omit it for the
// global "For you" feed. The two are mutually exclusive by design —
// community posts stay out of "For you" (`community_id is null`)
// rather than mixing in, so each has its own uncluttered space.
export function useFeed(schoolFilter?: string, categoryFilter?: PostCategory, communityFilter?: string) {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // Separate from isLoading on purpose — isLoading covers every fetch,
  // including the silent one useFocusEffect fires every time you come
  // back to this tab. Binding FlatList's own `refreshing` prop to that
  // made the native pull-to-refresh spinner pop in on its own on every
  // tab-return (not just an actual pull gesture), pushing the feed down
  // and reading as a stray gap under the category tabs. Real bug,
  // reported live 2026-07-22. isRefreshing only turns on for the
  // explicit pull-to-refresh path below.
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { toggleLike, toggleBookmark, toggleMute, submitPollVote, recordShare } = usePostInteractions(
    posts,
    setPosts
  );

  const loadFeed = useCallback(async (cursor: FeedCursor | null, append: boolean) => {
    setError(null);
    if (append) setIsLoadingMore(true);
    else setIsLoading(true);
    let query = supabase
      .from('feed_posts')
      .select('*')
      .order('is_spotlight', { ascending: false })
      .order('created_at', { ascending: false })
      // id only breaks ties so the keyset below is deterministic —
      // it never changes which posts lead the feed.
      .order('id', { ascending: false })
      .limit(PAGE_SIZE);

    if (schoolFilter) {
      query = query.eq('school', schoolFilter);
    }

    if (categoryFilter) {
      query = query.eq('category', categoryFilter);
    }

    query = communityFilter ? query.eq('community_id', communityFilter) : query.is('community_id', null);

    if (cursor) {
      // Tuple comparison "(is_spotlight, created_at, id) sorts strictly
      // after the cursor" expressed as PostgREST or/and — a plain
      // created_at.lt would skip non-spotlight posts created before a
      // spotlight one. Timestamps are quoted because the or() grammar
      // treats unquoted dots/colons as syntax.
      query = query.or(
        `is_spotlight.lt.${cursor.isSpotlight},` +
          `and(is_spotlight.eq.${cursor.isSpotlight},created_at.lt."${cursor.createdAt}"),` +
          `and(is_spotlight.eq.${cursor.isSpotlight},created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`
      );
    }

    const { data, error: fetchError } = await query;

    if (fetchError) {
      setError(fetchError.message);
    } else {
      const rows = data ?? [];
      setPosts((current) => {
        // A refetch (focus/pull-to-refresh) deliberately resets to page
        // 1 — simpler than trying to merge a changed head into loaded
        // pages, and the previously loaded older pages are still just a
        // scroll away. The append path dedups by id so a refetch and an
        // in-flight loadMore resolving in either order can't duplicate
        // a row.
        if (!append) return rows;
        const seen = new Set(current.map((post) => post.id));
        return [...current, ...rows.filter((post) => !seen.has(post.id))];
      });
      setHasMore(rows.length === PAGE_SIZE);
    }
    setIsLoading(false);
    setIsLoadingMore(false);
  }, [schoolFilter, categoryFilter, communityFilter]);

  // Refetches whenever Home regains focus, e.g. after closing the composer
  // or switching back from another tab.
  useFocusEffect(
    useCallback(() => {
      loadFeed(null, false);
    }, [loadFeed])
  );

  function loadMore() {
    if (isLoading || isLoadingMore || !hasMore || posts.length === 0) return;
    const last = posts[posts.length - 1];
    loadFeed({ isSpotlight: last.is_spotlight, createdAt: last.created_at, id: last.id }, true);
  }

  async function refreshByPull() {
    setIsRefreshing(true);
    await loadFeed(null, false);
    setIsRefreshing(false);
  }

  async function deletePost(postId: string) {
    const previous = posts;
    setPosts((current) => current.filter((post) => post.id !== postId));

    const { error: deleteError } = await deletePostRequest(postId);
    if (deleteError) {
      setPosts(previous);
    }
  }

  return {
    posts,
    isLoading,
    isRefreshing,
    isLoadingMore,
    hasMore,
    error,
    refresh: refreshByPull,
    loadMore,
    toggleLike,
    deletePost,
    toggleBookmark,
    toggleMute,
    submitPollVote,
    recordShare,
  };
}
