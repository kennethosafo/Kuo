import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { toggleEventInterestRequest } from '@/lib/events';
import { supabase } from '@/lib/supabase';
import type { Event } from '@/types/database';

export type EventScope = 'discovery' | 'for-you';

// events_feed has no school restriction of its own (see
// 0032_events_discovery.sql) — Discovery is every school's upcoming
// events, For You is the same feed filtered to the caller's own
// school client-side, mirroring how useFeed's schoolFilter works.
export function useEvents(scope: EventScope) {
  const { session, profile } = useAuth();
  const [events, setEvents] = useState<Event[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const nowIso = new Date().toISOString();
    // "Upcoming" means the event hasn't finished yet — its end_time
    // (or start_time, for events with no end_time set) hasn't passed.
    // Checking only start_time would make an event still in progress
    // vanish from both feeds mid-event, which reads as a bug, not a
    // feature.
    const baseQuery = supabase
      .from('events_feed')
      .select('*')
      .or(`end_time.gte.${nowIso},and(end_time.is.null,start_time.gte.${nowIso})`);

    const { data, error: fetchError } =
      scope === 'for-you' && profile?.school ? await baseQuery.eq('school', profile.school) : await baseQuery;

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setEvents(data ?? []);
    }
    setIsLoading(false);
  }, [scope, profile?.school]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function toggleInterest(eventId: string) {
    if (!session) return;
    const target = events.find((event) => event.id === eventId);
    if (!target) return;

    const wasInterested = target.interested_by_me;
    setEvents((current) =>
      current.map((event) =>
        event.id === eventId
          ? {
              ...event,
              interested_by_me: !wasInterested,
              interested_count: event.interested_count + (wasInterested ? -1 : 1),
            }
          : event
      )
    );

    const { error } = await toggleEventInterestRequest(eventId, session.user.id, wasInterested);
    if (error) {
      setEvents((current) =>
        current.map((event) =>
          event.id === eventId
            ? {
                ...event,
                interested_by_me: wasInterested,
                interested_count: event.interested_count + (wasInterested ? 1 : -1),
              }
            : event
        )
      );
    }
  }

  return { events, isLoading, error, refresh: load, toggleInterest };
}
