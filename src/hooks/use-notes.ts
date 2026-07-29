import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { fetchNotesRequest } from '@/lib/notes';
import type { Note } from '@/types/database';

// No realtime channel on notes (0100) — the rail simply refetches
// every time the inbox regains focus, same pattern as the
// conversations list (use-conversations.ts).
export function useNotes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await fetchNotesRequest();
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setNotes(data ?? []);
    }
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return { notes, isLoading, error, refresh: load };
}
