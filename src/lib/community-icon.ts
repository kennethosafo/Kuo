import { IMAGE_PRESETS, optimizeImage } from '@/lib/image-optimizer';
import { supabase } from '@/lib/supabase';

// Keyed on the community's own id, not a user's upload_token — the
// storage RLS check here (community_icons_*_member,
// 0027_kuo_photo_and_member_edit.sql) is a membership check, not a
// personal-ownership check, and a community id isn't identity-
// sensitive the way a user's real id is.
export async function uploadCommunityIcon(communityId: string, imageUri: string): Promise<string> {
  // Compress before upload (icons render avatar-sized). No-op
  // passthrough until the next native rebuild adds expo-image-manipulator
  // — see image-optimizer.ts.
  const optimized = await optimizeImage(imageUri, IMAGE_PRESETS.AVATAR);
  const response = await fetch(optimized.uri);
  const blob = await response.blob();
  const extension = optimized.uri.split('.').pop() ?? 'jpg';
  const path = `${communityId}/icon.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from('community-icons')
    .upload(path, blob, { contentType: blob.type || optimized.contentType || 'image/jpeg', upsert: true });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('community-icons').getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}

// Same bucket, same membership-gated policies (0027) — they key on
// the folder prefix (communityId), not the filename, so a second
// filename in that folder needs no new bucket or policy.
export async function uploadCommunityBanner(communityId: string, imageUri: string): Promise<string> {
  // Compress before upload (banner-width, so the feed preset fits).
  // No-op passthrough until the next native rebuild — see
  // image-optimizer.ts.
  const optimized = await optimizeImage(imageUri, IMAGE_PRESETS.FEED_IMAGE);
  const response = await fetch(optimized.uri);
  const blob = await response.blob();
  const extension = optimized.uri.split('.').pop() ?? 'jpg';
  const path = `${communityId}/banner.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from('community-icons')
    .upload(path, blob, { contentType: blob.type || optimized.contentType || 'image/jpeg', upsert: true });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('community-icons').getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}
