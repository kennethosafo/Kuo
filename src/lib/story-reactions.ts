import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

// Fixed set, matching the DB check constraint exactly (0085_story_reactions.sql)
// — no free-form emoji, no public reaction "shop" to maintain.
export const STORY_REACTION_EMOJIS = ['❤️', '😂', '🔥', '👏', '😮', '💯'] as const;
export type StoryReactionEmoji = (typeof STORY_REACTION_EMOJIS)[number];

export type StoryReactorSummary = Database['public']['Views']['story_reactions_for_author']['Row'];

// One reaction per viewer per story — sending a new emoji replaces
// whatever this viewer previously picked, via upsert rather than a
// separate "change my reaction" call.
export function reactToStoryRequest(storyId: string, reactorId: string, emoji: StoryReactionEmoji) {
  return supabase
    .from('story_reactions')
    .upsert({ story_id: storyId, reactor_id: reactorId, emoji }, { onConflict: 'story_id,reactor_id' });
}

// The viewer's own current reaction to this story, if any — lets the
// tray/badge show "you reacted with X" instead of asking again from
// scratch every time they reopen it.
export async function getMyStoryReactionRequest(storyId: string, reactorId: string) {
  return supabase
    .from('story_reactions')
    .select('emoji')
    .eq('story_id', storyId)
    .eq('reactor_id', reactorId)
    .maybeSingle();
}

// Author-only — RLS (story_reactions_for_author) only ever returns
// rows for stories the caller themselves authored, so there's no
// separate ownership check needed here.
export function getStoryReactionsForAuthorRequest(storyId: string) {
  return supabase.from('story_reactions_for_author').select('*').eq('story_id', storyId);
}
