import { supabase } from '@/lib/supabase';

export function fetchNotesRequest() {
  return supabase.from('notes_feed').select('*');
}

// One active note per user: upsert on the unique user_id replaces the
// old note (0100_notes.sql). created_at is sent explicitly because
// PostgREST's merge-duplicates upsert only updates the columns in the
// payload — relying on the column default would keep the original
// timestamp, and the replacement would expire on the old note's clock.
export function setNoteRequest(userId: string, content: string) {
  return supabase
    .from('notes')
    .upsert({ user_id: userId, content, created_at: new Date().toISOString() }, { onConflict: 'user_id' });
}

export function deleteNoteRequest(userId: string) {
  return supabase.from('notes').delete().eq('user_id', userId);
}
