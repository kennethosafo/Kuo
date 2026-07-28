import { supabase } from '@/lib/supabase';
import type { CommunityCategory } from '@/types/database';

export function createCommunityRequest(
  name: string,
  description: string | null,
  visibility: 'public' | 'private',
  category: CommunityCategory | null
) {
  return supabase.from('communities').insert({ name, description, visibility, category }).select('id').single();
}

// Any member can call this, not just the creator — communities_update_member
// (0027_kuo_photo_and_member_edit.sql) authorizes any current member,
// created_by stays protected server-side regardless of what's sent here.
export function updateCommunityRequest(
  communityId: string,
  updates: {
    name?: string;
    description?: string | null;
    avatar_url?: string | null;
    banner_url?: string | null;
    category?: CommunityCategory | null;
    visibility?: 'public' | 'private';
  }
) {
  return supabase.from('communities').update(updates).eq('id', communityId);
}

export function joinCommunityRequest(communityId: string, userId: string) {
  return supabase.from('community_members').insert({ community_id: communityId, user_id: userId });
}

export function leaveCommunityRequest(communityId: string, userId: string) {
  return supabase
    .from('community_members')
    .delete()
    .eq('community_id', communityId)
    .eq('user_id', userId);
}

// The only way into a private Kuo — join_kuo_by_invite_code (0033)
// works for public Kuos too, so this is the single "redeem an invite"
// path regardless of visibility.
export function joinKuoByInviteCode(code: string) {
  return supabase.rpc('join_kuo_by_invite_code', { target_code: code });
}

// Bypasses visibility on purpose — previewing a private Kuo before
// joining is the whole point of an invite link.
export function getKuoInvitePreview(code: string) {
  return supabase.rpc('get_kuo_invite_preview', { target_code: code }).single();
}

// Owner/admin-only, enforced inside the function itself (not plain
// RLS) since it both authorizes and mutates in one atomic step.
export function regenerateInviteCodeRequest(communityId: string) {
  return supabase.rpc('regenerate_kuo_invite_code', { target_community_id: communityId });
}

// A raw table delete cannot express this: Postgres requires an
// UPDATE/DELETE target to also be visible under the table's SELECT
// policies, and community_members_select_own is deliberately own-row-
// only (keeps the roster non-scrapeable) — that silently defeated the
// old community_members_delete_admin_kick RLS policy for every row
// but the caller's own, no matter what it said. See
// 0072_fix_member_kick_and_role_update.sql. This RPC does the same
// authorization check explicitly in its own body instead.
export function removeMemberRequest(communityId: string, userId: string) {
  return supabase.rpc('kick_community_member', { target_community_id: communityId, target_user_id: userId });
}

// Best-effort follow-up to removeMemberRequest: kicks the removed
// user's identity out of any voice room they're currently connected
// to for this Kuo. Deliberately not awaited by callers as a blocking
// step — see kick-voice-participant's own header comment for why a
// failure here shouldn't affect the membership removal itself.
export function kickVoiceParticipantRequest(communityId: string, userId: string) {
  return supabase.functions.invoke('kick-voice-participant', { body: { communityId, userId } });
}

// Same RLS limitation as removeMemberRequest above, same fix — see
// 0072_fix_member_kick_and_role_update.sql.
export function updateMemberRoleRequest(communityId: string, userId: string, role: 'admin' | 'member') {
  return supabase.rpc('set_community_member_role', {
    target_community_id: communityId,
    target_user_id: userId,
    new_role: role,
  });
}
