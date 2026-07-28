import { useCallback, useEffect, useState } from 'react';

import { createKuoChannelRequest, deleteKuoChannelRequest, renameKuoChannelRequest, type KuoChannelType } from '@/lib/kuo-channels';
import { supabase } from '@/lib/supabase';
import type { KuoChannel } from '@/types/database';

export function useKuoChannels(communityId: string) {
  const [channels, setChannels] = useState<KuoChannel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from('kuo_channels_with_unread')
      .select('*')
      .eq('community_id', communityId);
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setChannels(data ?? []);
    }
    setIsLoading(false);
  }, [communityId]);

  useEffect(() => {
    load();
  }, [load]);

  async function createChannel(
    name: string,
    description: string | null,
    userId: string,
    type: KuoChannelType
  ): Promise<boolean> {
    const { error } = await createKuoChannelRequest(communityId, name, description, userId, type);
    if (!error) await load();
    return !error;
  }

  async function renameChannel(channelId: string, name: string, description: string | null): Promise<boolean> {
    const { error } = await renameKuoChannelRequest(channelId, name, description);
    if (!error) await load();
    return !error;
  }

  async function deleteChannel(channelId: string): Promise<boolean> {
    const { error } = await deleteKuoChannelRequest(channelId);
    if (!error) await load();
    return !error;
  }

  return { channels, isLoading, error, createChannel, renameChannel, deleteChannel, refresh: load };
}
