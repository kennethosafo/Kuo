import { useEffect, useState } from 'react';

import { searchProfiles } from '@/lib/profile-search';
import type { ProfileSearchResult } from '@/types/database';

export function useProfileSearch(query: string) {
  const [results, setResults] = useState<ProfileSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    // Debouncing the timer isn't enough on its own — it stops new
    // timers from piling up, but a request already in flight when a
    // newer keystroke fires isn't cancelled, and a slower earlier
    // response can still land after a faster later one and overwrite
    // it with stale results. `ignore` (React's standard fix for this
    // exact race, see react.dev/learn/synchronizing-with-effects)
    // flips true in this effect's own cleanup — which runs before the
    // next keystroke's effect — so a late response is always dropped.
    let ignore = false;
    const timeout = setTimeout(async () => {
      const { data, error: fetchError } = await searchProfiles(trimmed);
      if (ignore) return;
      if (fetchError) {
        setError(fetchError.message);
      } else {
        setError(null);
        setResults(data ?? []);
      }
      setIsLoading(false);
    }, 300);

    return () => {
      ignore = true;
      clearTimeout(timeout);
    };
  }, [query]);

  return { results, isLoading, error };
}
