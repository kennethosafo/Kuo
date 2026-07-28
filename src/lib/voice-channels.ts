import { supabase } from '@/lib/supabase';

// join_voice_channel/leave_voice_channel (0045_voice_channels.sql) are
// SECURITY DEFINER RPCs, not raw table writes — they re-validate
// membership + channel type server-side and (on join) close any other
// active session for this user, since a person only has one
// microphone. voice_channel_sessions itself has no insert/update
// policy, so these RPCs are the only way rows get written.
export function joinVoiceChannelRequest(channelId: string) {
  return supabase.rpc('join_voice_channel', { target_channel_id: channelId });
}

export function leaveVoiceChannelRequest(channelId: string) {
  return supabase.rpc('leave_voice_channel', { target_channel_id: channelId });
}

// Mints a short-lived LiveKit access token for this channel's room —
// server-side only (the LiveKit API secret never reaches the client).
// Membership + channel-type are re-checked inside the function itself,
// same as join_voice_channel above.
export async function requestLiveKitToken(channelId: string): Promise<{ token: string; url: string }> {
  const { data, error } = await supabase.functions.invoke('mint-livekit-token', {
    body: { channelId },
  });
  if (error) throw error;
  return data as { token: string; url: string };
}
