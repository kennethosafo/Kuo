// Upload-time image compression. Every media upload in the app used to
// ship the raw camera file (multi-MB) to storage and then render that
// full-res file into small feed boxes. This helper re-encodes to a
// bounded-width JPEG (or PNG, see below) BEFORE the storage upload —
// plan-agnostic, no Supabase Pro image transforms needed. Stored URL
// formats, DB columns, and download paths are untouched; only the bytes
// that get uploaded change.
//
// Deferred require, same pattern as lib/haptics.ts: expo-image-manipulator
// is a native module, and the dev build currently installed on the
// simulator predates it being added to the app. A static `import ... from
// 'expo-image-manipulator'` would throw "Cannot find native module
// 'ExpoImageManipulator'" at bundle load and take the whole app down on
// fast refresh; this contains the failure to "no compression until the
// next native rebuild", after which it just starts working. optimizeImage
// returns the original URI untouched in that case, so uploads keep
// working exactly as they did before.
type ImageManipulatorModule = typeof import('expo-image-manipulator');

let manipulator: ImageManipulatorModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  manipulator = require('expo-image-manipulator');
} catch {
  manipulator = null;
}

export interface ImagePreset {
  maxWidth: number;
  quality: number;
}

// maxWidth is a ceiling, never an upscale — smaller images pass through
// untouched. quality applies to JPEG only (PNG re-save is lossless and
// ignores it).
export const IMAGE_PRESETS = {
  FEED_IMAGE: { maxWidth: 1600, quality: 0.7 },
  AVATAR: { maxWidth: 512, quality: 0.7 },
  STORY: { maxWidth: 1920, quality: 0.7 },
} as const satisfies Record<string, ImagePreset>;

export interface OptimizedImage {
  // The local file URI to upload — the re-encoded copy, or the original
  // when optimization was skipped.
  uri: string;
  // Non-null only when the file was actually re-encoded here — lets
  // callers pass an accurate contentType to the storage upload. Null on
  // passthrough (native module missing, image already small enough, or
  // manipulation failed), where the caller's pre-existing
  // blob.type/fallback logic still applies unchanged.
  contentType: 'image/jpeg' | 'image/png' | null;
}

export async function optimizeImage(uri: string, preset: ImagePreset): Promise<OptimizedImage> {
  if (!manipulator) return { uri, contentType: null };

  try {
    // Alpha edge: JPEG flattens transparency onto a background, so PNG
    // sources stay PNG (avatars/covers are the plausible alpha sources).
    // Extension-sniffing is crude, but it's what every upload caller in
    // this codebase already does to name the stored file, and picker/
    // camera URIs always carry an extension — consistent and simple.
    const isPng = uri.split('?')[0].toLowerCase().endsWith('.png');
    const format = isPng ? manipulator.SaveFormat.PNG : manipulator.SaveFormat.JPEG;
    const contentType = isPng ? ('image/png' as const) : ('image/jpeg' as const);

    // New contextual API (SDK 52+): manipulate → chain actions →
    // renderAsync → saveAsync. The first render with NO actions is just
    // a size probe — the context's own dims tell us whether resizing is
    // needed at all.
    const context = manipulator.ImageManipulator.manipulate(uri);
    try {
      const probe = await context.renderAsync();
      const needsResize = probe.width > preset.maxWidth;
      probe.release();

      if (!needsResize) {
        // Already within bounds — re-encoding would only cost time and
        // (for JPEG) generation loss, so upload the original untouched.
        return { uri, contentType: null };
      }

      const resized = await context.reset().resize({ width: preset.maxWidth }).renderAsync();
      const saved = await resized.saveAsync({ format, compress: preset.quality });
      resized.release();
      return { uri: saved.uri, contentType };
    } finally {
      context.release();
    }
  } catch {
    // A manipulation failure (corrupt file, unsupported codec) must
    // never block an upload — the original file always still works.
    return { uri, contentType: null };
  }
}
