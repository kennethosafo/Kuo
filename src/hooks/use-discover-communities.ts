import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import { joinCommunityRequest, leaveCommunityRequest } from '@/lib/communities';
import { supabase } from '@/lib/supabase';
import type { CommunityWithMembership } from '@/types/database';

export type DiscoverCommunityLens = 'trending' | 'new' | 'suggested';

// Deliberately not paginated (unlike discover_feed) — Kuo count is
// small enough that a single page covers it, matching how the
// existing Discover tab in Communities already works (no pagination
// there either).
export function useDiscoverCommunities(lens: DiscoverCommunityLens) {
  const { session } = useAuth();
  const [communities, setCommunities] = useState<CommunityWithMembership[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    const { data, error: fetchError } = await supabase.rpc('discover_communities', {
      lens,
      p_limit: 30,
      p_offset: 0,
    });
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setCommunities(data ?? []);
    }
    setIsLoading(false);
  }, [lens]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleJoin(communityId: string) {
    if (!session) return;
    const target = communities.find((community) => community.id === communityId);
    if (!target) return;

    const wasJoined = target.joined_by_me;
    setCommunities((current) =>
      current.map((community) =>
        community.id === communityId
          ? { ...community, joined_by_me: !wasJoined, member_count: community.member_count + (wasJoined ? -1 : 1) }
          : community
      )
    );

    const { error } = wasJoined
      ? await leaveCommunityRequest(communityId, session.user.id)
      : await joinCommunityRequest(communityId, session.user.id);

    if (error) {
      setCommunities((current) =>
        current.map((community) =>
          community.id === communityId
            ? { ...community, joined_by_me: wasJoined, member_count: community.member_count + (wasJoined ? 1 : -1) }
            : community
        )
      );
    }
  }

  return { communities, isLoading, error, refresh: load, toggleJoin };
}
