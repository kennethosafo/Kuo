import { useCallback, useEffect, useState } from 'react';

import { fetchInbox } from '@/lib/qa';
import type { InboxQuestion } from '@/types/database';

export function useQaInbox() {
  const [questions, setQuestions] = useState<InboxQuestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await fetchInbox();
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setQuestions(data ?? []);
    }
    setIsLoading(false);
  }, []);

  // Initial fetch uses the inline .then form (same pattern as
  // user/[id].tsx) — calling the state-setting load() directly inside
  // the effect trips react-hooks/set-state-in-effect.
  useEffect(() => {
    fetchInbox().then(({ data, error: fetchError }) => {
      if (fetchError) {
        setError(fetchError.message);
      } else {
        setError(null);
        setQuestions(data ?? []);
      }
      setIsLoading(false);
    });
  }, []);

  // Optimistic removal shared by answering and deleting — both make a
  // question leave the inbox list (answered questions are done;
  // deleted ones are gone). The caller rolls back via load() on error.
  function removeFromList(questionId: string) {
    setQuestions((current) => current.filter((q) => q.id !== questionId));
  }

  return { questions, isLoading, error, refresh: load, removeFromList };
}
