// Keyed on the uploader's opaque upload_token (a random per-profile
// id, unrelated to their real user_id) rather than their identity —
// the storage RLS policies (0018_upload_token_storage_policies.sql)
// check this same folder-prefix convention for ownership, and since
// the token is never exposed to any other user, a public bucket path
// built from it carries no identity, even though it's still needed as
// a stable per-user folder for RLS to work against.
export function uploadPath(uploadToken: string, extension: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${uploadToken}/${Date.now().toString(36)}-${random}.${extension}`;
}

// For anonymous posts ONLY. The own-token path above is fine for
// attributed content, but your upload_token is learnable from your
// public avatar URL — so a token-prefixed photo on an "anonymous"
// post identifies its author to anyone who bothers to compare folder
// names (fixed in 0090_anonymous_media_deanonymization.sql). The
// 'anon' folder carries no per-user identifier at all; the matching
// post_images_insert_anon_folder storage policy is INSERT-only, since
// ownership there is intentionally unverifiable.
export function anonymousUploadPath(extension: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `anon/${Date.now().toString(36)}-${random}.${extension}`;
}
