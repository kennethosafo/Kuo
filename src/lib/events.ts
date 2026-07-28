import { supabase } from '@/lib/supabase';

// No photoUrl param — events.photo_url stays untouched for old rows
// (see 0050_event_media.sql), but new events only ever write media
// through event_media (insertEventMediaRequest in event-media.ts),
// inserted separately once this row's id exists.
export function createEventRequest(input: {
  title: string;
  description: string | null;
  location: string;
  startTime: string;
  endTime: string | null;
  school: string;
  registrationUrl: string | null;
}) {
  return supabase
    .from('events')
    .insert({
      title: input.title,
      description: input.description,
      location: input.location,
      start_time: input.startTime,
      end_time: input.endTime,
      school: input.school,
      registration_url: input.registrationUrl,
    })
    .select('id')
    .single();
}

export function toggleEventInterestRequest(eventId: string, userId: string, wasInterested: boolean) {
  return wasInterested
    ? supabase.from('event_interest').delete().eq('event_id', eventId).eq('user_id', userId)
    : supabase.from('event_interest').insert({ event_id: eventId, user_id: userId });
}

// events has no SELECT policy on the raw table (reads go through
// events_feed), so a raw .delete() silently affects 0 rows — same
// SELECT-visibility gap as posts/stories. delete_event (0089) does
// the ownership check itself via SECURITY DEFINER.
export function deleteEventRequest(eventId: string) {
  return supabase.rpc('delete_event', { target_event_id: eventId });
}
