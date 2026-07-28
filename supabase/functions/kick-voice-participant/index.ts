// Best-effort immediate revocation for a member removed from a Kuo.
//
// mint-livekit-token's short TTL only limits how long a removed
// member could rejoin a voice room — it does nothing for someone
// already connected, since LiveKit doesn't re-validate a token against
// an in-progress WebRTC session, and a session that's already
// connected is never asked to re-present its token. This function
// closes that gap by explicitly kicking the removed user's identity
// out of every voice room belonging to the Kuo they were just removed
// from, via LiveKit's server-side RoomServiceClient.removeParticipant.
//
// Called from removeMemberRequest (src/lib/communities.ts) right after
// the community_members row is deleted (via the kick_community_member
// RPC — see 0072_fix_member_kick_and_role_update.sql). It's a separate
// call, not folded into that RPC, because the RPC's delete is the
// authoritative membership change — this is a secondary cleanup step.
//
// KNOWN GAP, not yet closed: this call is fire-and-forget from the
// caller (edit-community.tsx) — if it fails (LiveKit unreachable, a
// transient error, etc.), there is currently no retry or periodic
// reconciliation. The member is still removed from the Kuo, but stays
// connected to any voice room they were already in until they
// disconnect on their own. A short mint-livekit-token TTL does NOT
// help here — it only blocks a future rejoin attempt, not an existing
// connection. Closing this fully would need a retry queue or a
// periodic sweep that cross-checks connected LiveKit participants
// against current community_members rows.
//
// Authorization is re-checked here independently of the caller
// already having passed community_members_delete_admin_kick — this is
// a fresh network call with its own secret, not something to trust a
// client invoked "after" a legitimate delete.
//
// Critically, "caller is owner/admin" is NOT sufficient authorization
// on its own — community_members_delete_admin_kick only ever lets an
// owner/admin delete a target whose role = 'member' (0033), never
// another admin or the owner. This function must mirror that same
// restriction, otherwise it becomes a side channel: an admin could
// call it directly with another admin's or the owner's user id and
// repeatedly evict them from active voice rooms, something the
// membership-removal RLS explicitly forbids. So beyond the caller
// check, this also requires the target to have NO community_members
// row left for this Kuo — i.e. this only ever acts on someone who was
// actually, already removed (necessarily as a plain member, since
// that RLS policy is the only way a row disappears via a kick). The
// target's row isn't visible to the caller-scoped client
// (community_members_select_own is own-row-only), so this one check
// uses the service-role client — the only server-side use of it in
// this function.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { RoomServiceClient } from 'npm:livekit-server-sdk@2';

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

    const { communityId, userId } = await req.json();
    if (!communityId || typeof communityId !== 'string' || !userId || typeof userId !== 'string') {
      return new Response(JSON.stringify({ error: 'communityId and userId are required' }), {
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

    // RLS-scoped select of the CALLER's own membership row only
    // (community_members_select_own) — enough to confirm they're an
    // owner/admin of this Kuo, same authorization this whole action
    // already requires server-side via community_members_delete_admin_kick.
    const { data: callerMembership } = await supabase
      .from('community_members')
      .select('role')
      .eq('community_id', communityId)
      .eq('user_id', user.id)
      .single();

    if (!callerMembership || !['owner', 'admin'].includes(callerMembership.role)) {
      return new Response(JSON.stringify({ error: 'Only the owner or an admin can do this' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const serviceClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: targetMembership, error: targetError } = await serviceClient
      .from('community_members')
      .select('user_id')
      .eq('community_id', communityId)
      .eq('user_id', userId)
      .maybeSingle();

    // Fail closed: a query error here must not be treated the same
    // as "no row found" — that would silently let a DB/network hiccup
    // authorize evicting someone who's actually still a member.
    if (targetError) {
      console.error(targetError);
      return new Response(JSON.stringify({ error: 'Internal error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (targetMembership) {
      return new Response(
        JSON.stringify({ error: 'That person is still a member of this Kuo — remove them first' }),
        {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const { data: voiceChannels } = await supabase
      .from('kuo_channels')
      .select('id')
      .eq('community_id', communityId)
      .eq('type', 'voice');

    const livekitUrl = Deno.env.get('LIVEKIT_URL')!;
    const apiKey = Deno.env.get('LIVEKIT_API_KEY')!;
    const apiSecret = Deno.env.get('LIVEKIT_API_SECRET')!;
    const roomService = new RoomServiceClient(livekitUrl, apiKey, apiSecret);

    // Each removal is independent — a 404 just means that user wasn't
    // actually connected to that particular room, which is the normal
    // case, not an error worth surfacing.
    await Promise.allSettled((voiceChannels ?? []).map((c) => roomService.removeParticipant(c.id, userId)));

    return new Response(JSON.stringify({ ok: true }), {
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
