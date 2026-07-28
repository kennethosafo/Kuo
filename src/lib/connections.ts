import { supabase } from '@/lib/supabase';

// "Connect" — sends a request, or auto-accepts if the other person
// already sent one (see send_connection_request in 0054_connections.sql).
export function sendConnectionRequest(targetUserId: string) {
  return supabase.rpc('send_connection_request', { target_user_id: targetUserId });
}

export function respondConnectionRequest(requestId: string, accept: boolean) {
  return supabase.rpc('respond_connection_request', { request_id: requestId, accept });
}

// One function for two actions: cancels a request you sent, or
// unfriends an existing connection — both are just "delete the row
// between us" server-side.
export function removeConnection(otherUserId: string) {
  return supabase.rpc('remove_connection', { other_user_id: otherUserId });
}
