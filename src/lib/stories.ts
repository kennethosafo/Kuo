import { IMAGE_PRESETS, optimizeImage, type OptimizedImage } from '@/lib/image-optimizer';
import { uploadPath } from '@/lib/storage-path';
import { supabase } from '@/lib/supabase';

export type StoryMediaType = 'image' | 'video';

// story-images is the same public, upload_token-keyed bucket used
// since 0010_stories.sql — reused as-is for video (Task 1) rather than
// adding a new bucket, since Stories are never view-once and the
// existing bucket already has the right public/persistent shape.
export async function uploadStoryMedia(
  uploadToken: string,
  fileUri: string,
  mediaType: StoryMediaType
): Promise<string> {
  // Compress images before upload (Stories render fullscreen, hence the
  // 1920px story preset). Videos are untouched. No-op passthrough until
  // the next native rebuild adds expo-image-manipulator — see
  // image-optimizer.ts.
  const optimized: OptimizedImage =
    mediaType === 'image' ? await optimizeImage(fileUri, IMAGE_PRESETS.STORY) : { uri: fileUri, contentType: null };
  const response = await fetch(optimized.uri);
  const blob = await response.blob();
  const extension = optimized.uri.split('.').pop() ?? (mediaType === 'video' ? 'mp4' : 'jpg');
  const path = uploadPath(uploadToken, extension);

  const { error } = await supabase.storage
    .from('story-images')
    .upload(path, blob, {
      contentType: blob.type || optimized.contentType || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
    });

  if (error) throw error;

  const { data } = supabase.storage.from('story-images').getPublicUrl(path);
  return data.publicUrl;
}

export function createStoryRequest(
  mediaType: StoryMediaType,
  mediaUrl: string,
  caption?: string,
  isFrontCamera?: boolean
) {
  return supabase.from('stories').insert({
    media_type: mediaType,
    image_url: mediaType === 'image' ? mediaUrl : null,
    video_url: mediaType === 'video' ? mediaUrl : null,
    caption: caption?.trim() || null,
    is_front_camera: isFrontCamera ?? false,
  });
}

// Fire-and-forget: a duplicate view (rewatching a story) hits the
// unique(story_id, viewer_id) constraint and errors, which is fine to
// swallow — the story was already marked viewed, there's nothing to
// roll back on the client.
export async function markStoryViewedRequest(storyId: string, viewerId: string) {
  await supabase.from('story_views').insert({ story_id: storyId, viewer_id: viewerId });
}

// stories has no SELECT policy on the raw table (reads only ever go
// through stories_feed), so a plain .delete() call satisfies
// stories_delete_own's USING clause but still silently affects 0
// rows — the DELETE/UPDATE-needs-SELECT-visibility gap already hit
// for community_members and posts. delete_story (0084) does the
// ownership check itself via SECURITY DEFINER instead.
export function deleteStoryRequest(storyId: string) {
  return supabase.rpc('delete_story', { target_story_id: storyId });
}
