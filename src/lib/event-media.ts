import * as VideoThumbnails from 'expo-video-thumbnails';

import { IMAGE_PRESETS, optimizeImage, type OptimizedImage } from '@/lib/image-optimizer';
import { supabase } from '@/lib/supabase';
import { uploadPath } from '@/lib/storage-path';
import type { Event } from '@/types/database';

export type EventMediaType = 'image' | 'video';

// Shared by every card that shows an event's primary media (poster
// card, highlight card, the compact Discover-teaser card) — always
// just the first item, never a mini-carousel, per the redesign's own
// "cards stay clean" rule. A video's thumbnail stands in for it;
// video files are never handed to <Image>. Returns null (falling
// through to each card's existing placeholder treatment) for an event
// with no media at all, or a video whose thumbnail failed to generate.
export function primaryCardImageUrl(
  event: Pick<Event, 'primary_media_url' | 'primary_media_type' | 'primary_media_thumbnail_url'>
): string | null {
  if (event.primary_media_type === 'video') return event.primary_media_thumbnail_url;
  return event.primary_media_url;
}

export interface UploadedEventMedia {
  mediaUrl: string;
  mediaType: EventMediaType;
  thumbnailUrl: string | null;
}

// Same upload_token-keyed, randomized-path, no-upsert pattern this
// project uses for every other one-shot media upload (posts, avatars,
// stories), generalized here for N items and video — reuses the same
// event-images bucket for video too, since
// its storage policies key on bucket_id + upload_token folder only,
// never on content type (mirrors how Stories reused story-images for
// video rather than standing up a separate bucket).
async function uploadToEventImages(
  uploadToken: string,
  fileUri: string,
  fallbackContentType: string,
  extension: string
): Promise<string> {
  const response = await fetch(fileUri);
  const blob = await response.blob();
  const path = uploadPath(uploadToken, extension);

  const { error } = await supabase.storage
    .from('event-images')
    .upload(path, blob, { contentType: blob.type || fallbackContentType });

  if (error) throw error;

  const { data } = supabase.storage.from('event-images').getPublicUrl(path);
  return data.publicUrl;
}

// Videos get a real extracted poster frame (expo-video-thumbnails) —
// Kuo chat/DM video messages use a generic "Video · tap to view" icon
// placeholder instead of an actual thumbnail, which works fine
// behind an explicit tap-to-reveal gate, but would look broken/empty
// on a photo-dominant poster card. This is genuinely new capability
// in this codebase, not a reused pattern (there wasn't one to reuse).
// A failed thumbnail extraction isn't fatal — the card/carousel just
// falls back to the generic placeholder for that one item, same as
// any event with no photo already does.
export async function uploadEventMediaItem(
  uploadToken: string,
  fileUri: string,
  mediaType: EventMediaType
): Promise<UploadedEventMedia> {
  // Compress images before upload. Videos are untouched — their poster
  // thumbnails below come out of expo-video-thumbnails already small, so
  // those are uploaded as-is too. No-op passthrough until the next
  // native rebuild adds expo-image-manipulator — see image-optimizer.ts.
  const optimized: OptimizedImage =
    mediaType === 'image' ? await optimizeImage(fileUri, IMAGE_PRESETS.FEED_IMAGE) : { uri: fileUri, contentType: null };
  const extension = optimized.uri.split('.').pop() ?? (mediaType === 'video' ? 'mp4' : 'jpg');
  const mediaUrl = await uploadToEventImages(
    uploadToken,
    optimized.uri,
    optimized.contentType ?? (mediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
    extension
  );

  if (mediaType !== 'video') {
    return { mediaUrl, mediaType, thumbnailUrl: null };
  }

  try {
    const { uri: localThumbUri } = await VideoThumbnails.getThumbnailAsync(fileUri, { time: 0 });
    const thumbnailUrl = await uploadToEventImages(uploadToken, localThumbUri, 'image/jpeg', 'jpg');
    return { mediaUrl, mediaType, thumbnailUrl };
  } catch {
    return { mediaUrl, mediaType, thumbnailUrl: null };
  }
}

// Local-only preview thumbnail (never uploaded) — lets the creation
// screen show a real extracted frame for each selected video before
// posting, not just a generic icon. uploadEventMediaItem regenerates
// its own thumbnail independently at actual upload time rather than
// reusing this one; the extra few hundred ms of duplicate work is a
// reasonable trade for not threading extra local-file state through
// the whole selection → reorder → upload flow.
export async function generateLocalVideoThumbnail(fileUri: string): Promise<string | null> {
  try {
    const { uri } = await VideoThumbnails.getThumbnailAsync(fileUri, { time: 0 });
    return uri;
  } catch {
    return null;
  }
}

// display_order is just the array index — items are always uploaded/
// inserted in the order the creator arranged them in, one insert
// covering the whole set so a partial per-item failure can't leave
// the event with a broken, half-saved gallery.
export function insertEventMediaRequest(eventId: string, items: UploadedEventMedia[]) {
  return supabase.from('event_media').insert(
    items.map((item, index) => ({
      event_id: eventId,
      media_url: item.mediaUrl,
      media_type: item.mediaType,
      thumbnail_url: item.thumbnailUrl,
      display_order: index,
    }))
  );
}
