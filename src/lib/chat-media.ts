import { supabase } from '@/lib/supabase';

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
  const response = await fetch(fileUri);
  const blob = await response.blob();
  const extension = fileUri.split('.').pop() ?? (mediaType === 'video' ? 'mp4' : 'jpg');
  const randomId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const path = `${folderId}/${randomId}.${extension}`;

  const { error } = await supabase.storage
    .from('chat-media')
    .upload(path, blob, { contentType: blob.type || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg') });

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
