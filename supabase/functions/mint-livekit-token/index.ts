// Mints a short-lived LiveKit access token for one voice channel's
// room. This is the ONLY place the LiveKit API secret ever touches —
// it lives in this function's environment (set via
// `supabase secrets set`), never in the client bundle.
//
// Membership is checked by reusing kuo_channels' own RLS
// (kuo_channels_select_member from 0042_kuo_channels.sql) rather than
// re-implementing the check here: the request is made with a Supabase
// client scoped to the caller's own JWT, so the select below only
// returns a row if the caller is actually a member of that channel's
// Kuo — same "let RLS do the enforcement" posture the rest of this
// project uses. No service-role client is used anywhere in this
// function.
//
// canPublishSources is set to ['microphone'] only — this is the
// server-enforced half of "no video in this pass" (the client simply
// never requesting video is the other half, but a token-level
// restriction means a modified/future client still can't publish
// camera video into a voice-channel room).
//
// ttl is intentionally short (15m) — a fresh token is minted on every
// join attempt (src/app/voice-channel/[channelId].tsx calls
// requestLiveKitToken each time a user joins, it's never cached), so
// this doesn't affect normal use. Be precise
// about what this does and doesn't buy: a JWT's exp only gates LiveKit
// accepting a NEW room-join/reconnect handshake. It does not tear down
// a WebRTC session that's already established — LiveKit does not
// continuously re-validate the grant against an in-progress
// connection, so a member removed from the Kuo mid-call stays
// connected to the room until they disconnect on their own, not until
// the token expires. A short TTL only shrinks the window in which a
// removed member could rejoin/reconnect after being kicked; it is not
// a mechanism for revoking an active session. Immediate revocation of
// an already-connected participant requires an explicit server-side
// room kick — see kick-voice-participant, called from
// removeMemberRequest (src/lib/communities.ts) whenever an admin
// removes a member.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { AccessToken, TrackSource } from 'npm:livekit-server-sdk@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { channelId } = await req.json();
    if (!channelId || typeof channelId !== 'string') {
      return new Response(JSON.stringify({ error: 'channelId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Not authenticated' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // RLS-scoped select: returns a row only if `user` is a member of
    // this channel's Kuo. Not found = not a member OR channel doesn't
    // exist — either way, deny.
    const { data: channel } = await supabase
      .from('kuo_channels')
      .select('id, type')
      .eq('id', channelId)
      .single();

    if (!channel) {
      return new Response(JSON.stringify({ error: 'Channel not found or not a member' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (channel.type !== 'voice') {
      return new Response(JSON.stringify({ error: 'Not a voice channel' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, banned_at')
      .eq('id', user.id)
      .single();

    // Ban enforcement for voice lives here, not in join_voice_channel:
    // that RPC only writes the presence log — this token is the real
    // gate to audio, and a banned user keeps their membership rows, so
    // the RLS membership check above alone lets them straight through.
    if (profile?.banned_at) {
      return new Response(JSON.stringify({ error: 'Banned accounts cannot join voice channels' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const apiKey = Deno.env.get('LIVEKIT_API_KEY')!;
    const apiSecret = Deno.env.get('LIVEKIT_API_SECRET')!;
    const livekitUrl = Deno.env.get('LIVEKIT_URL')!;

    const accessToken = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      name: profile?.full_name ?? 'Someone',
      ttl: '15m',
    });
    accessToken.addGrant({
      room: channelId,
      roomJoin: true,
      canPublish: true,
      // Must be the SDK's TrackSource enum, not the string
      // 'microphone' — toJwt() throws "Cannot convert TrackSource" on
      // raw strings (confirmed live 2026-07-19; it broke every join).
      canPublishSources: [TrackSource.MICROPHONE],
      canSubscribe: true,
    });

    const token = await accessToken.toJwt();

    return new Response(JSON.stringify({ token, url: livekitUrl }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
