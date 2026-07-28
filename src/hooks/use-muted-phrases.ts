import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { addMutedPhrase, getMutedPhrases, removeMutedPhrase } from '@/lib/muted-phrases';
import type { MutedPhrase } from '@/types/database';

export function useMutedPhrases() {
  const { session } = useAuth();
  const [phrases, setPhrases] = useState<MutedPhrase[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await getMutedPhrases();
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setPhrases(data ?? []);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function add(phrase: string) {
    if (!session || !phrase.trim()) return { error: null };
    const { error: insertError } = await addMutedPhrase(session.user.id, phrase);
    if (!insertError) await load();
    return { error: insertError };
  }

  async function remove(phraseId: string) {
    const previous = phrases;
    setPhrases((current) => current.filter((p) => p.id !== phraseId));
    const { error: deleteError } = await removeMutedPhrase(phraseId);
    if (deleteError) setPhrases(previous);
  }

  return { phrases, isLoading, error, add, remove };
}
