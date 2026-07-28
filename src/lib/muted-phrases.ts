import { supabase } from '@/lib/supabase';
import type { FeedPost } from '@/types/database';

export function getMutedPhrases() {
  return supabase.from('muted_phrases').select('*').order('created_at', { ascending: false });
}

export function addMutedPhrase(userId: string, phrase: string) {
  return supabase.from('muted_phrases').insert({ user_id: userId, phrase: phrase.trim() });
}

export function removeMutedPhrase(phraseId: string) {
  return supabase.from('muted_phrases').delete().eq('id', phraseId);
}

// Unlike blocking/hidden-categories, muted phrases are a pure
// client-side filter — the post still loads, the app just doesn't
// display it. That's a deliberate scope choice: this is a personal
// content preference, not a privacy/security boundary the server
// needs to enforce, so there's no view/RPC change involved (see
// 0068_muted_phrases.sql's own header comment).
//
// Applied to every passive scrolling surface where you'd see OTHER
// people's Kasa: Home, Discover, Kasa search, a community's feed, and
// someone else's profile grid. Deliberately NOT applied to your own
// Kasa or Saved posts (profile.tsx) — those are content you wrote or
// deliberately bookmarked yourself; retroactively hiding your own
// post from your own profile because you later muted a word in it
// would read as data loss, not a feature, the same reasoning
// hidden_categories already applies to a post's own author.
export function filterMutedPosts<T extends Pick<FeedPost, 'content'>>(posts: T[], phrases: string[]): T[] {
  if (phrases.length === 0) return posts;
  const lowerPhrases = phrases.map((p) => p.toLowerCase());
  return posts.filter((post) => {
    if (!post.content) return true;
    const lowerContent = post.content.toLowerCase();
    return !lowerPhrases.some((phrase) => lowerContent.includes(phrase));
  });
}
