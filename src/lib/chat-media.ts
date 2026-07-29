import { supabase } from '@/lib/supabase';
import { IMAGE_PRESETS, optimizeImage, type OptimizedImage } from '@/lib/image-optimizer';

export type ChatMediaType = 'image' | 'video';

// chat-media is a PRIVATE bucket (unlike every other media bucket in
// this app) — the returned value is a bucket-relative path, never a
// public url, so the caller must go through getChatMediaSignedUrl()
// to actually view it. upsert:false is deliberate: every view-once
// upload is a brand new uniquely-named file, never overwritten, so
// this doesn't need the SELECT+UPDATE-for-upsert policies the
// avatar/cover buckets needed.
export async function uploadChatMedia(
  folderId: string,
  fileUri: string,
  mediaType: ChatMediaType
): Promise<string> {
  // Compress images before upload (the feed preset's 1600px ceiling is
  // plenty for fullscreen chat viewing). Videos are untouched. No-op
  // passthrough until the next native rebuild adds expo-image-manipulator
  // — see image-optimizer.ts.
  const optimized: OptimizedImage =
    mediaType === 'image' ? await optimizeImage(fileUri, IMAGE_PRESETS.FEED_IMAGE) : { uri: fileUri, contentType: null };
  const response = await fetch(optimized.uri);
  const blob = await response.blob();
  const extension = optimized.uri.split('.').pop() ?? (mediaType === 'video' ? 'mp4' : 'jpg');
  const randomId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const path = `${folderId}/${randomId}.${extension}`;

  const { error } = await supabase.storage
    .from('chat-media')
    .upload(path, blob, {
      contentType: blob.type || optimized.contentType || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
    });

  if (error) throw error;
  return path;
}

// Short-lived on purpose — a view-once viewer only ever needs the url
// for as long as it takes to open and play/display once.
export async function getChatMediaSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('chat-media').createSignedUrl(path, 60);
  if (error) throw error;
  return data.signedUrl;
}
