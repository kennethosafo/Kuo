import { supabase } from '@/lib/supabase';
import { STORY_REACTION_EMOJIS, type StoryReactionEmoji } from '@/lib/story-reactions';

// Same fixed set as story reactions — the DB check constraint in
// 0095_dm_replies_and_reactions.sql mirrors 0085_story_reactions.sql
// exactly, so the client reuses the one source of truth instead of
// drifting into two lists.
export const MESSAGE_REACTION_EMOJIS = STORY_REACTION_EMOJIS;
export type MessageReactionEmoji = StoryReactionEmoji;

// One reaction per user per message (unique (message_id, user_id)).
// There is deliberately no UPDATE policy server-side — replacing your
// reaction is a delete of your own row plus a fresh insert. That's
// race-free here because a row's only possible writer is the user who
// created it (insert check pins user_id = auth.uid()), unlike story
// reactions' single-call upsert which needed an UPDATE policy.
export function addMessageReactionRequest(messageId: string, userId: string, emoji: MessageReactionEmoji) {
  return supabase.from('message_reactions').insert({ message_id: messageId, user_id: userId, emoji });
}

export function removeMessageReactionRequest(messageId: string, userId: string) {
  return supabase.from('message_reactions').delete().eq('message_id', messageId).eq('user_id', userId);
}

// All reactions on a set of messages (the loaded thread window) —
// RLS limits this to conversations the caller participates in, so no
// conversation filter is needed beyond the message ids themselves.
export function getMessageReactionsRequest(messageIds: string[]) {
  return supabase.from('message_reactions').select('*').in('message_id', messageIds);
}
