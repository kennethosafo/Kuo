import { useRef, type Dispatch, type SetStateAction } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { toggleBookmarkRequest } from '@/lib/bookmarks';
import { toggleLikeRequest } from '@/lib/likes';
import { toggleKasaThreadMuteRequest } from '@/lib/notifications';
import { applyOptimisticVote, submitPollVoteRequest } from '@/lib/polls';
import { recordShareRequest } from '@/lib/shares';
import type { FeedPost } from '@/types/database';

// The like/bookmark/poll-vote/share/mute optimistic-toggle logic shared
// by every hook that renders an interactive list of posts (use-feed,
// use-discover-feed, use-post-search). Each caller hands over its posts
// array and setState updater; the returned functions mutate that state
// optimistically and roll back on failure.
//
// Every action carries a per-post in-flight guard — a plain conditional
// insert/delete keyed off client state has no atomicity, so two rapid
// taps before the first request resolves both compute the SAME prior
// state (`wasLiked`, a null `my_poll_vote`, ...) from the same stale
// snapshot and send the SAME mutation twice. The second hits a
// unique-constraint (or no-op) failure and rolls the optimistic UI back
// to what IT thought the prior state was — which can undo the first
// tap's already-successful change (likes/bookmarks/mutes) or inflate a
// one-way counter (shares, poll votes), even though the DB itself ends
// up correct. Blocking a second action on the same post while one is
// still pending removes the race outright, rather than trying to make
// the rollback smarter.
export function usePostInteractions(
  posts: FeedPost[],
  setPosts: Dispatch<SetStateAction<FeedPost[]>>
) {
  const { session } = useAuth();
  const pendingLikeIds = useRef<Set<string>>(new Set());
  const pendingBookmarkIds = useRef<Set<string>>(new Set());
  const pendingMuteIds = useRef<Set<string>>(new Set());
  const pendingVoteIds = useRef<Set<string>>(new Set());
  const pendingShareIds = useRef<Set<string>>(new Set());

  async function toggleLike(postId: string) {
    if (!session) return;
    if (pendingLikeIds.current.has(postId)) return;
    const target = posts.find((post) => post.id === postId);
    if (!target) return;

    const wasLiked = target.liked_by_me;
    pendingLikeIds.current.add(postId);

    // Optimistic update first so the tap feels instant; roll back on failure.
    setPosts((current) =>
      current.map((post) =>
        post.id === postId
          ? { ...post, liked_by_me: !wasLiked, like_count: post.like_count + (wasLiked ? -1 : 1) }
          : post
      )
    );

    const { error: mutationError } = await toggleLikeRequest(postId, session.user.id, wasLiked);

    if (mutationError) {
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

  async function toggleBookmark(postId: string) {
    if (!session) return;
    if (pendingBookmarkIds.current.has(postId)) return;
    const target = posts.find((post) => post.id === postId);
    if (!target) return;

    const wasBookmarked = target.bookmarked_by_me;
    pendingBookmarkIds.current.add(postId);
    setPosts((current) =>
      current.map((post) => (post.id === postId ? { ...post, bookmarked_by_me: !wasBookmarked } : post))
    );

    const { error: mutationError } = await toggleBookmarkRequest(postId, session.user.id, wasBookmarked);
    if (mutationError) {
      setPosts((current) =>
        current.map((post) => (post.id === postId ? { ...post, bookmarked_by_me: wasBookmarked } : post))
      );
    }
    pendingBookmarkIds.current.delete(postId);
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

    const { error: mutationError } = await toggleKasaThreadMuteRequest(postId, session.user.id, wasMuted);
    if (mutationError) {
      setPosts((current) =>
        current.map((post) => (post.id === postId ? { ...post, is_thread_muted: wasMuted } : post))
      );
    }
    pendingMuteIds.current.delete(postId);
  }

  async function submitPollVote(postId: string, optionIndex: number) {
    if (!session) return;
    // The pending guard matters here just as much as on likes: two
    // rapid taps both used to read the same stale null `my_poll_vote`
    // and each increment `poll_vote_counts`, doubling one vote in the UI.
    if (pendingVoteIds.current.has(postId)) return;
    const target = posts.find((post) => post.id === postId);
    if (!target || target.my_poll_vote !== null) return; // already voted, or not found

    pendingVoteIds.current.add(postId);
    const previous = posts;
    setPosts((current) =>
      current.map((post) => (post.id === postId ? applyOptimisticVote(post, optionIndex) : post))
    );

    const { error: mutationError } = await submitPollVoteRequest(postId, optionIndex);
    if (mutationError) {
      setPosts(previous);
    }
    pendingVoteIds.current.delete(postId);
  }

  async function recordShare(postId: string) {
    if (!session) return;
    // Shares only ever increment, so without an in-flight guard a rapid
    // double-tap sent the mutation twice and inflated share_count by 2.
    if (pendingShareIds.current.has(postId)) return;

    pendingShareIds.current.add(postId);
    setPosts((current) =>
      current.map((post) => (post.id === postId ? { ...post, share_count: post.share_count + 1 } : post))
    );

    const { error: mutationError } = await recordShareRequest(postId, session.user.id);
    if (mutationError) {
      setPosts((current) =>
        current.map((post) => (post.id === postId ? { ...post, share_count: post.share_count - 1 } : post))
      );
    }
    pendingShareIds.current.delete(postId);
  }

  return { toggleLike, toggleBookmark, toggleMute, submitPollVote, recordShare };
}
