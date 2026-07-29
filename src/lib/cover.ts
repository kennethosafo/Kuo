import { IMAGE_PRESETS, optimizeImage } from '@/lib/image-optimizer';
import { supabase } from '@/lib/supabase';

// Same shape as lib/avatar.ts: stable path per profile so re-uploading
// replaces the old cover in place via upsert, keyed on upload_token
// for the storage RLS policies (0021_cover_photo.sql).
export async function uploadCover(uploadToken: string, imageUri: string): Promise<string> {
  // Compress before upload — covers render banner-width, so the feed
  // preset's 1600px ceiling fits. No-op passthrough until the next
  // native rebuild adds expo-image-manipulator — see image-optimizer.ts.
  const optimized = await optimizeImage(imageUri, IMAGE_PRESETS.FEED_IMAGE);
  const response = await fetch(optimized.uri);
  const blob = await response.blob();
  const extension = optimized.uri.split('.').pop() ?? 'jpg';
  const path = `${uploadToken}/cover.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from('covers')
    .upload(path, blob, { contentType: blob.type || optimized.contentType || 'image/jpeg', upsert: true });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('covers').getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}
