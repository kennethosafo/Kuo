import { useCallback, useEffect, useState } from 'react';

import { blockUser, getBlockedUsers, unblockUser } from '@/lib/blocks';
import type { BlockedUser } from '@/types/database';

export function useBlockedUsers() {
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await getBlockedUsers();
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setBlockedUsers(data ?? []);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function block(targetUserId: string) {
    const { error: blockError } = await blockUser(targetUserId);
    if (!blockError) await load();
    return { error: blockError };
  }

  async function unblock(targetUserId: string) {
    const previous = blockedUsers;
    setBlockedUsers((current) => current.filter((b) => b.blocked_id !== targetUserId));
    const { error: unblockError } = await unblockUser(targetUserId);
    if (unblockError) setBlockedUsers(previous);
    return { error: unblockError };
  }

  return { blockedUsers, isLoading, error, block, unblock, refresh: load };
}
