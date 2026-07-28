import { supabase } from '@/lib/supabase';

// Same shape as lib/avatar.ts: stable path per profile so re-uploading
// replaces the old cover in place via upsert, keyed on upload_token
// for the storage RLS policies (0021_cover_photo.sql).
export async function uploadCover(uploadToken: string, imageUri: string): Promise<string> {
  const response = await fetch(imageUri);
  const blob = await response.blob();
  const extension = imageUri.split('.').pop() ?? 'jpg';
  const path = `${uploadToken}/cover.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from('covers')
    .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('covers').getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}
