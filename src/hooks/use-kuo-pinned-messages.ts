import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';
import type { KuoPinnedMessage } from '@/types/database';

export function useKuoPinnedMessages(channelId: string) {
  const [pinned, setPinned] = useState<KuoPinnedMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from('kuo_pinned_messages')
      .select('*')
      .eq('channel_id', channelId);
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setPinned(data ?? []);
    }
    setIsLoading(false);
  }, [channelId]);

  useEffect(() => {
    load();
  }, [load]);

  return { pinned, isLoading, error, refresh: load };
}
