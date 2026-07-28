import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { toggleBookmarkRequest } from '@/lib/bookmarks';
import { toggleLikeRequest } from '@/lib/likes';
import { toggleKasaThreadMuteRequest } from '@/lib/notifications';
import { applyOptimisticVote, submitPollVoteRequest } from '@/lib/polls';
import { deletePostRequest } from '@/lib/posts';
import { recordShareRequest } from '@/lib/shares';
import { supabase } from '@/lib/supabase';
import type { FeedPost } from '@/types/database';

export function useSavedPosts() {
  const { session } = useAuth();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // See use-feed.ts for the double-tap race this in-flight guard closes.
  const pendingLikeIds = useRef<Set<string>>(new Set());
  const pendingMuteIds = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from('feed_posts')
      .select('*')
      .eq('bookmarked_by_me', true)
      .order('created_at', { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setPosts(data ?? []);
    }
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function toggleLike(postId: string) {
    if (!session) return;
    if (pendingLikeIds.current.has(postId)) return;
    const target = posts.find((post) => post.id === postId);
    if (!target) return;

    const wasLiked = target.liked_by_me;
    pendingLikeIds.current.add(postId);
    setPosts((current) =>
      current.map((post) =>
        post.id === postId
          ? { ...post, liked_by_me: !wasLiked, like_count: post.like_count + (wasLiked ? -1 : 1) }
          : post
      )
    );

    const { error } = await toggleLikeRequest(postId, session.user.id, wasLiked);
    if (error) {
      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? { ...post, liked_by_me: wasLiked, like_count: post.like_count + (wasLiked ? 1 : -1) }
            : post
        )
      );
    }
    pendingLikeIds.current.delete(postId);
  }

  // Unsaving here removes the post from this list immediately, since a
  // "saved posts" screen only ever holds bookmarked_by_me = true rows.
  async function toggleBookmark(postId: string) {
    if (!session) return;
    const previous = posts;
    setPosts((current) => current.filter((post) => post.id !== postId));

    const { error } = await toggleBookmarkRequest(postId, session.user.id, true);
    if (error) setPosts(previous);
  }

  async function deletePost(postId: string) {
    const previous = posts;
    setPosts((current) => current.filter((post) => post.id !== postId));
    const { error } = await deletePostRequest(postId);
    if (error) setPosts(previous);
  }

  async function submitPollVote(postId: string, optionIndex: number) {
    if (!session) return;
    const target = posts.find((post) => post.id === postId);
    if (!target || target.my_poll_vote !== null) return;

    const previous = posts;
    setPosts((current) =>
      current.map((post) => (post.id === postId ? applyOptimisticVote(post, optionIndex) : post))
    );

    const { error } = await submitPollVoteRequest(postId, optionIndex);
    if (error) setPosts(previous);
  }

  async function recordShare(postId: string) {
    if (!session) return;
    setPosts((current) =>
      current.map((post) => (post.id === postId ? { ...post, share_count: post.share_count + 1 } : post))
    );

    const { error } = await recordShareRequest(postId, session.user.id);
    if (error) {
      setPosts((current) =>
        current.map((post) => (post.id === postId ? { ...post, share_count: post.share_count - 1 } : post))
      );
    }
  }

  async function toggleMute(postId: string) {
    if (!session) return;
    if (pendingMuteIds.current.has(postId)) return;
    const target = posts.find((post) => post.id === postId);
    if (!target) return;

    const wasMuted = target.is_thread_muted;
    pendingMuteIds.current.add(postId);
    setPosts((current) =>
      current.map((post) => (post.id === postId ? { ...post, is_thread_muted: !wasMuted } : post))
    );

    const { error } = await toggleKasaThreadMuteRequest(postId, session.user.id, wasMuted);
    if (error) {
      setPosts((current) =>
        current.map((post) => (post.id === postId ? { ...post, is_thread_muted: wasMuted } : post))
      );
    }
    pendingMuteIds.current.delete(postId);
  }

  return { posts, isLoading, error, toggleLike, toggleBookmark, toggleMute, deletePost, submitPollVote, recordShare };
}
