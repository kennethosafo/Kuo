import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { rescheduleClassReminders } from '@/lib/class-reminders';
import {
  addTimetableEntry,
  getTimetableEntries,
  removeTimetableEntry,
  updateTimetableEntry,
  type TimetableEntryInput,
} from '@/lib/timetable';
import type { TimetableEntry } from '@/types/database';

export function useTimetable() {
  const { session } = useAuth();
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Returns the fresh list so callers can chain reminder rescheduling
  // off the settled state rather than a stale render closure.
  const load = useCallback(async () => {
    const { data, error: fetchError } = await getTimetableEntries();
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setEntries(data ?? []);
    }
    setIsLoading(false);
    return data ?? [];
  }, []);

  // Initial fetch uses the inline .then form (same pattern as
  // use-qa-inbox) — calling the state-setting load() directly inside
  // the effect trips react-hooks/set-state-in-effect.
  useEffect(() => {
    getTimetableEntries().then(({ data, error: fetchError }) => {
      if (fetchError) {
        setError(fetchError.message);
      } else {
        setError(null);
        setEntries(data ?? []);
      }
      setIsLoading(false);
    });
  }, []);

  // Every mutation rebooks the weekly class reminders from the
  // reloaded list. Fire-and-forget on purpose: reminders are
  // best-effort (src/lib/class-reminders.ts), a timetable edit must
  // never report failure just because scheduling hiccuped.
  async function add(input: TimetableEntryInput) {
    if (!session) return { error: null };
    const { error: insertError } = await addTimetableEntry(session.user.id, input);
    if (!insertError) {
      const fresh = await load();
      void rescheduleClassReminders(fresh);
    }
    return { error: insertError };
  }

  async function update(entryId: string, input: TimetableEntryInput) {
    const { error: updateError } = await updateTimetableEntry(entryId, input);
    if (!updateError) {
      const fresh = await load();
      void rescheduleClassReminders(fresh);
    }
    return { error: updateError };
  }

  async function remove(entryId: string) {
    const previous = entries;
    setEntries((current) => current.filter((e) => e.id !== entryId));
    const { error: deleteError } = await removeTimetableEntry(entryId);
    if (deleteError) {
      setEntries(previous);
    } else {
      void rescheduleClassReminders(entries.filter((e) => e.id !== entryId));
    }
  }

  return { entries, isLoading, error, add, update, remove, refresh: load };
}
