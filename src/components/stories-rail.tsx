import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import type { StoryGroup } from '@/hooks/use-stories';
import { useStories } from '@/hooks/use-stories';
import { useTheme } from '@/hooks/use-theme';

const RING_SIZE = 60;

export function StoriesRail() {
  const theme = useTheme();
  const router = useRouter();
  const { profile } = useAuth();
  const { groups, isLoading } = useStories();

  const myGroup = groups.find((group) => group.isMine);
  const otherGroups = groups.filter((group) => !group.isMine);

  function handleCapture() {
    router.push('/story-camera');
  }

  if (isLoading) return null;

  const myInitial = (profile?.full_name ?? 'S').charAt(0).toUpperCase();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}>
      <View style={styles.item}>
        <Pressable
          onPress={() => (myGroup ? router.push(`/story/${myGroup.authorId}`) : handleCapture())}
          style={[
            styles.ring,
            {
              borderColor: myGroup ? theme.accent : theme.border,
              borderStyle: myGroup ? 'solid' : 'dashed',
            },
          ]}>
          <Avatar url={profile?.avatar_url} label={myInitial} size={RING_SIZE - 8} />
          <Pressable
            onPress={handleCapture}
            hitSlop={6}
            style={[styles.addBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
            <Ionicons name="add" size={12} color={theme.accentText} />
          </Pressable>
        </Pressable>
        <ThemedText type="small" numberOfLines={1} style={styles.label}>
          Your story
        </ThemedText>
      </View>

      {otherGroups.map((group) => (
        <StoryRingItem key={group.authorId} group={group} onPress={() => router.push(`/story/${group.authorId}`)} />
      ))}
    </ScrollView>
  );
}

function StoryRingItem({ group, onPress }: { group: StoryGroup; onPress: () => void }) {
  const theme = useTheme();
  const initial = group.authorDisplayName.charAt(0).toUpperCase();
  const firstName = group.authorDisplayName.split(' ')[0];

  return (
    <View style={styles.item}>
      <Pressable
        onPress={onPress}
        style={[styles.ring, { borderColor: group.hasUnviewed ? theme.accent : theme.border }]}>
        <Avatar url={group.authorAvatarUrl} label={initial} size={RING_SIZE - 8} />
      </Pressable>
      <ThemedText type="small" numberOfLines={1} style={styles.label}>
        {firstName}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  item: {
    alignItems: 'center',
    gap: 4,
    width: RING_SIZE + 8,
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    textAlign: 'center',
  },
});
