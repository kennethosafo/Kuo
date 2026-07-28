import { useCallback, useEffect, useState } from 'react';

import { getMyReports } from '@/lib/reports';
import type { MyReport } from '@/types/database';

export function useMyReports() {
  const [reports, setReports] = useState<MyReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await getMyReports();
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setReports(data ?? []);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { reports, isLoading, error, refresh: load };
}
