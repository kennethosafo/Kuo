import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { addGpaCourse, getGpaCourses, removeGpaCourse, updateGpaCourse, type GpaCourseInput } from '@/lib/gpa';
import type { GpaCourse } from '@/types/database';

export function useGpaCourses() {
  const { session } = useAuth();
  const [courses, setCourses] = useState<GpaCourse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await getGpaCourses();
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setCourses(data ?? []);
    }
    setIsLoading(false);
  }, []);

  // Initial fetch uses the inline .then form (same pattern as
  // use-qa-inbox) — calling the state-setting load() directly inside
  // the effect trips react-hooks/set-state-in-effect.
  useEffect(() => {
    getGpaCourses().then(({ data, error: fetchError }) => {
      if (fetchError) {
        setError(fetchError.message);
      } else {
        setError(null);
        setCourses(data ?? []);
      }
      setIsLoading(false);
    });
  }, []);

  async function add(input: GpaCourseInput) {
    if (!session) return { error: null };
    const { error: insertError } = await addGpaCourse(session.user.id, input);
    if (!insertError) await load();
    return { error: insertError };
  }

  async function update(courseId: string, patch: Partial<GpaCourseInput>) {
    const { error: updateError } = await updateGpaCourse(courseId, patch);
    if (!updateError) await load();
    return { error: updateError };
  }

  async function remove(courseId: string) {
    const previous = courses;
    setCourses((current) => current.filter((c) => c.id !== courseId));
    const { error: deleteError } = await removeGpaCourse(courseId);
    if (deleteError) setCourses(previous);
  }

  return { courses, isLoading, error, add, update, remove, refresh: load };
}
