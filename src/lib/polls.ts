import { supabase } from '@/lib/supabase';
import type { FeedPost } from '@/types/database';

export function submitPollVoteRequest(postId: string, selectedOption: number) {
  return supabase.from('poll_votes').insert({ post_id: postId, selected_option: selectedOption });
}

// Pure state transform shared by every screen that renders a poll
// PostCard, so the optimistic-update logic lives in exactly one
// place instead of being copy-pasted into each feed hook.
export function applyOptimisticVote(post: FeedPost, optionIndex: number): FeedPost {
  const counts = post.poll_vote_counts ? [...post.poll_vote_counts] : [];
  counts[optionIndex] = (counts[optionIndex] ?? 0) + 1;
  return { ...post, poll_vote_counts: counts, my_poll_vote: optionIndex };
}
