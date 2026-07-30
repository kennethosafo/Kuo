import { supabase } from '@/lib/supabase';

// Document messages (0107): PDFs, DOCX, slides — persistent (not
// view-once), stored in the PRIVATE chat-documents bucket and served
// via signed URLs, so access is enforced per-request by the
// chat_document_can_view storage gate. Folder conventions mirror
// chat-media: conversation_id for DMs, community_id for Kuos.
//
// expo-document-picker is a native module — imported lazily so dev
// builds that predate it (pre-rebuild) don't crash the composer;
// the option simply toasts instead until the next native build.
// Same pattern as src/lib/haptics.ts.
let documentPickerModule: typeof import('expo-document-picker') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  documentPickerModule = require('expo-document-picker');
} catch {
  documentPickerModule = null;
}

export type PickedDocument = {
  uri: string;
  name: string;
  size: number;
  mimeType: string | null;
};

// Kept well under Storage's 50MiB bucket limit, same reasoning as the
// gallery-video cap in story-camera.tsx.
export const MAX_DOCUMENT_BYTES = 25 * 1000 * 1000;

export async function pickDocument(): Promise<PickedDocument | null> {
  if (!documentPickerModule) {
    throw new Error('Documents need the latest app build — please update');
  }
  const result = await documentPickerModule.getDocumentAsync({
    type: '*/*',
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    name: asset.name ?? 'document',
    size: asset.size ?? 0,
    mimeType: asset.mimeType ?? null,
  };
}

export async function uploadDocument(folderId: string, doc: PickedDocument): Promise<string> {
  const response = await fetch(doc.uri);
  const blob = await response.blob();
  const randomId = Math.random().toString(36).slice(2, 12);
  const path = `${folderId}/${randomId}-${doc.name}`;

  const { error: uploadError } = await supabase.storage
    .from('chat-documents')
    .upload(path, blob, { contentType: doc.mimeType || blob.type || 'application/octet-stream' });

  if (uploadError) throw uploadError;
  return path;
}

// Private bucket — always go through a signed URL (short-lived, and
// the SELECT policy re-checks membership on every mint).
export function getDocumentSignedUrl(path: string) {
  return supabase.storage.from('chat-documents').createSignedUrl(path, 3600);
}

export function formatFileSize(bytes: number): string {
  if (bytes <= 0) return '';
  if (bytes < 1000 * 1000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return `${(bytes / (1000 * 1000)).toFixed(1)} MB`;
}
