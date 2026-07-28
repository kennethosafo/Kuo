import { supabase } from '@/lib/supabase';

export type KuoChannelType = 'text' | 'voice';

// RLS (kuo_channels_insert_admin) is the real enforcement — only an
// owner/admin's insert actually satisfies it.
export function createKuoChannelRequest(
  communityId: string,
  name: string,
  description: string | null,
  userId: string,
  type: KuoChannelType
) {
  return supabase
    .from('kuo_channels')
    .insert({ community_id: communityId, name, description, created_by: userId, type });
}

// Guard trigger (0043) rejects touching anything but name/description
// through this — is_default/community_id can't be changed here even
// by an owner/admin.
export function renameKuoChannelRequest(channelId: string, name: string, description: string | null) {
  return supabase.from('kuo_channels').update({ name, description }).eq('id', channelId);
}

// RLS (kuo_channels_delete_admin_non_default) blocks this outright for
// the default channel — this is just the request shape.
export function deleteKuoChannelRequest(channelId: string) {
  return supabase.from('kuo_channels').delete().eq('id', channelId);
}

// Per-channel read tracking (replaces the old per-Kuo
// community_members.last_read_at) — upsert since a member's first
// visit to a channel has no existing row yet.
export function markKuoChannelReadRequest(channelId: string, userId: string) {
  return supabase
    .from('kuo_channel_reads')
    .upsert(
      { channel_id: channelId, user_id: userId, last_read_at: new Date().toISOString() },
      { onConflict: 'channel_id,user_id' }
    );
}
