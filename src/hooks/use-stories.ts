import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import {
  createStoryRequest,
  deleteStoryRequest,
  markStoryViewedRequest,
  uploadStoryMedia,
  type StoryMediaType,
} from '@/lib/stories';
import { supabase } from '@/lib/supabase';
import type { Story } from '@/types/database';

export interface StoryGroup {
  authorId: string;
  authorDisplayName: string;
  authorYearLevel: string | null;
  authorAvatarUrl: string | null;
  isMine: boolean;
  hasUnviewed: boolean;
  stories: Story[];
}

// Stories arrive flat (one row each) from stories_feed; the rail and
// viewer both want them grouped per author, Instagram-style — one
// ring per person, not one per story. "Your story" always leads the
// rail if you have one; everyone else is unviewed-first, then most
// recently posted, matching what Instagram does.
function groupStories(stories: Story[]): StoryGroup[] {
  const byAuthor = new Map<string, StoryGroup>();

  for (const story of stories) {
    let group = byAuthor.get(story.author_id);
    if (!group) {
      group = {
        authorId: story.author_id,
        authorDisplayName: story.author_display_name ?? 'Someone',
        authorYearLevel: story.author_year_level,
        authorAvatarUrl: story.author_avatar_url,
        isMine: story.is_mine,
        hasUnviewed: false,
        stories: [],
      };
      byAuthor.set(story.author_id, group);
    }
    group.stories.push(story);
    if (!story.viewed_by_me) group.hasUnviewed = true;
  }

  const groups = Array.from(byAuthor.values());
  groups.sort((a, b) => {
    if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    const aLatest = a.stories[a.stories.length - 1].created_at;
    const bLatest = b.stories[b.stories.length - 1].created_at;
    return aLatest < bLatest ? 1 : -1;
  });

  return groups;
}

export function useStories() {
  const { session, profile } = useAuth();
  const [stories, setStories] = useState<Story[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: fetchError } = await supabase.from('stories_feed').select('*');
    if (fetchError) {
      setError(fetchError.message);
    } else {
      setError(null);
      setStories(data ?? []);
    }
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  function markViewed(storyId: string) {
    if (!session) return;
    const target = stories.find((story) => story.id === storyId);
    if (!target || target.viewed_by_me) return;

    setStories((current) => current.map((story) => (story.id === storyId ? { ...story, viewed_by_me: true } : story)));
    markStoryViewedRequest(storyId, session.user.id);
  }

  async function addStory(
    mediaUri: string,
    mediaType: StoryMediaType,
    caption?: string,
    isFrontCamera?: boolean
  ): Promise<boolean> {
    if (!session || !profile) return false;

    const mediaUrl = await uploadStoryMedia(profile.upload_token, mediaUri, mediaType);
    const { error } = await createStoryRequest(mediaType, mediaUrl, caption, isFrontCamera);
    if (error) return false;

    await load();
    return true;
  }

  async function deleteStory(storyId: string): Promise<boolean> {
    const { error } = await deleteStoryRequest(storyId);
    if (error) return false;

    setStories((current) => current.filter((story) => story.id !== storyId));
    return true;
  }

  return { groups: groupStories(stories), isLoading, error, refresh: load, markViewed, addStory, deleteStory };
}
