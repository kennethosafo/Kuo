import { supabase } from '@/lib/supabase';

// Permanently deletes the caller's own account: auth.users row,
// profile, every cascaded user-data table, and their storage uploads.
// The target is derived server-side from auth.uid() — the RPC takes no
// user-id parameter, so there is nothing a client can tamper with.
// See migration 0093_delete_account.sql.
export function deleteAccountRequest() {
  return supabase.rpc('delete_account');
}
