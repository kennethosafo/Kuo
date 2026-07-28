import { supabase } from '@/lib/supabase';
import { uploadPath } from '@/lib/storage-path';

// voice-notes is now a PRIVATE bucket (0051_private_voice_notes.sql —
// it used to be public, which meant anyone with the URL could listen
// forever with no access control at all, a real gap for what's
// private DM/Kuo conversation content). Upload still writes into the
// uploader's own upload_token folder, but returns a bucket-relative
// path now instead of a public URL — callers store this path and
// resolve it to a signed URL at playback time via
// getVoiceNoteSignedUrl, same pattern chat-media has always used.
export async function uploadVoiceNote(uploadToken: string, fileUri: string): Promise<string> {
  const response = await fetch(fileUri);
  const blob = await response.blob();
  const extension = fileUri.split('.').pop() ?? 'm4a';
  const path = uploadPath(uploadToken, extension);

  const { error: uploadError } = await supabase.storage
    .from('voice-notes')
    .upload(path, blob, { contentType: blob.type || 'audio/m4a' });

  if (uploadError) throw uploadError;
  return path;
}

// Short-lived is unnecessary here the way it is for view-once
// chat-media (a voice note isn't consumed-once), but there's no
// reason to hand out a long-lived signed url either — an hour is
// plenty for a single playback session, and the bubble re-requests
// one each time it mounts anyway.
export async function getVoiceNoteSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('voice-notes').createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}
