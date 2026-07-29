import { supabase } from '@/lib/supabase';

// Tic-tac-toe (0106): all rules live server-side in the RPCs (turn
// order, legal cell, win/draw) — the client just renders state.
export function startTicTacToeRequest(conversationId: string) {
  return supabase.rpc('start_tic_tac_toe', { target_conversation_id: conversationId });
}

export function makeTicTacToeMoveRequest(gameId: string, cellPosition: number) {
  return supabase.rpc('make_tic_tac_toe_move', { target_game_id: gameId, cell_position: cellPosition });
}

// The state blob's shape, mirrored from 0106's jsonb_build_object.
export type TicTacToeState = {
  board: ('X' | 'O' | null)[];
  x_player: string;
  o_player: string;
  turn: 'X' | 'O';
  status: 'active' | 'won' | 'draw';
  winner: 'X' | 'O' | null;
};
