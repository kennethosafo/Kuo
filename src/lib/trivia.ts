import { supabase } from '@/lib/supabase';

// Thin RPC wrappers for live trivia (migration 0105) — the database
// owns every rule (host checks, the 20-second answer window, scoring);
// these never try to outsmart it, they just surface success/failure.

export function startTriviaGameRequest(channelId: string) {
  return supabase.rpc('start_trivia_game', { target_channel_id: channelId });
}

export function beginTriviaQuestionRequest(gameId: string) {
  return supabase.rpc('begin_trivia_question', { target_game_id: gameId });
}

export function answerTriviaQuestionRequest(gameId: string, chosen: number) {
  return supabase.rpc('answer_trivia_question', { target_game_id: gameId, chosen });
}

export function advanceTriviaQuestionRequest(gameId: string) {
  return supabase.rpc('advance_trivia_question', { target_game_id: gameId });
}

export function cancelTriviaGameRequest(gameId: string) {
  return supabase.rpc('cancel_trivia_game', { target_game_id: gameId });
}

// The ONLY read path into a game (correct_index is never exposed
// through it — see the view's comment in 0105_trivia.sql).
export function getTriviaGameStateRequest(gameId: string) {
  return supabase.from('trivia_game_state').select('*').eq('id', gameId).single();
}
