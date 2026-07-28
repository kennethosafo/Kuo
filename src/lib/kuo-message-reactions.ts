import { supabase } from '@/lib/supabase';
import { MESSAGE_REACTION_EMOJIS, type MessageReactionEmoji } from '@/lib/message-reactions';

export const KUO_MESSAGE_REACTION_EMOJIS = MESSAGE_REACTION_EMOJIS;
export type KuoMessageReactionEmoji = MessageReactionEmoji;

export function addKuoMessageReactionRequest(messageId: string, userId: string, emoji: KuoMessageReactionEmoji) {
  return supabase.from('kuo_message_reactions').insert({ message_id: messageId, user_id: userId, emoji });
}

export function removeKuoMessageReactionRequest(messageId: string, userId: string) {
  return supabase.from('kuo_message_reactions').delete().eq('message_id', messageId).eq('user_id', userId);
}

export function getKuoMessageReactionsRequest(messageIds: string[]) {
  return supabase.from('kuo_message_reactions').select('*').in('message_id', messageIds);
}
