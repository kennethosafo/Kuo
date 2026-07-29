import { IMAGE_PRESETS, optimizeImage } from '@/lib/image-optimizer';
import { supabase } from '@/lib/supabase';

// Stable path per profile (not randomized, unlike post/story images)
// — re-uploading should replace the old avatar in place via upsert,
// not accumulate orphaned files. Keyed on upload_token rather than
// the real user_id purely for consistency with post/story images'
// storage RLS pattern (0018_upload_token_storage_policies.sql); there's
// no anonymity concern here specifically, an avatar is always shown
// attached to your real identity, never surfaced on an anonymous post.
export async function uploadAvatar(uploadToken: string, imageUri: string): Promise<string> {
  // Compress before upload (avatars render at most a few hundred px —
  // a raw camera file is pure waste). No-op passthrough until the next
  // native rebuild adds expo-image-manipulator — see image-optimizer.ts.
  const optimized = await optimizeImage(imageUri, IMAGE_PRESETS.AVATAR);
  const response = await fetch(optimized.uri);
  const blob = await response.blob();
  const extension = optimized.uri.split('.').pop() ?? 'jpg';
  const path = `${uploadToken}/avatar.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, blob, { contentType: blob.type || optimized.contentType || 'image/jpeg', upsert: true });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  // Cache-bust so the new photo shows immediately instead of a stale
  // cached response for the same (upserted, same-path) URL.
  return `${data.publicUrl}?t=${Date.now()}`;
}
