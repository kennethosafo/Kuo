import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { getCommunityCategoryMeta } from '@/constants/community-categories';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { CommunityWithMembership } from '@/types/database';

// A Kuo counts as "active" for the badge once it's had a handful of
// messages in the last 7 days — enough to mean real, ongoing
// conversation rather than one stray test message.
const ACTIVE_THRESHOLD = 5;

// Shared everywhere a Kuo shows up as a list row: the Communities
// tab's own Discover/My Kuo lists, and Discover's Trending/New/
// Suggested lenses — same card, only the sorting/filtering feeding it
// differs between those. The banner+avatar thumbnail and
// category/activity signals are what turn this from a plain contact
// row into something that actually looks alive.
export function CommunityCard({
  community,
  onPress,
  onToggleJoin,
}: {
  community: CommunityWithMembership;
  onPress: () => void;
  onToggleJoin: () => void;
}) {
  const theme = useTheme();
  const initial = community.name.charAt(0).toUpperCase();
  const categoryMeta = getCommunityCategoryMeta(community.category);
  const isActive = community.messages_last_7d >= ACTIVE_THRESHOLD;

  return (
    <Pressable onPress={onPress} style={[styles.card, { backgroundColor: theme.surface }]}>
      <View style={styles.thumbnailWrap}>
        {community.banner_url ? (
          <Image source={{ uri: community.banner_url }} style={styles.thumbnail} contentFit="cover" />
        ) : (
          <View style={[styles.thumbnail, styles.thumbnailPlaceholder, { backgroundColor: theme.surfaceSelected }]}>
            <Ionicons name="people-outline" size={22} color={theme.textSecondary} />
          </View>
        )}
        <View style={[styles.avatarBadge, { borderColor: theme.surface }]}>
          <Avatar url={community.avatar_url} label={initial} size={24} />
        </View>
      </View>

      <View style={styles.cardBody}>
        <View style={styles.cardNameRow}>
          {community.visibility === 'private' ? (
            <Ionicons name="lock-closed" size={12} color={theme.textSecondary} />
          ) : null}
          <ThemedText type="smallBold" numberOfLines={1} style={styles.cardName}>
            {community.name}
          </ThemedText>
          {community.unread_message_count > 0 ? (
            <View style={[styles.unreadDot, { backgroundColor: theme.accent }]}>
              <ThemedText type="small" style={{ color: theme.accentText, fontSize: 11, fontWeight: '700' }}>
                {community.unread_message_count}
              </ThemedText>
            </View>
          ) : null}
        </View>

        {community.description ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {community.description}
          </ThemedText>
        ) : null}

        <View style={styles.metaRow}>
          <ThemedText type="small" themeColor="textSecondary">
            {community.member_count} {community.member_count === 1 ? 'member' : 'members'}
          </ThemedText>
          {isActive ? (
            <View style={styles.activeBadge}>
              <Ionicons name="flame" size={11} color={theme.success} />
              <ThemedText type="small" style={{ color: theme.success, fontWeight: '600' }}>
                Active
              </ThemedText>
            </View>
          ) : null}
          {categoryMeta ? (
            <View style={[styles.categoryChip, { backgroundColor: theme.surfaceSelected }]}>
              <Ionicons name={categoryMeta.icon} size={11} color={theme.textSecondary} />
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {categoryMeta.label}
              </ThemedText>
            </View>
          ) : null}
        </View>
      </View>

      <Pressable
        onPress={onToggleJoin}
        style={[
          styles.joinButton,
          {
            backgroundColor: community.joined_by_me ? theme.surfaceSelected : theme.accent,
            borderColor: community.joined_by_me ? theme.border : theme.accent,
          },
        ]}>
        <ThemedText
          type="small"
          style={{ color: community.joined_by_me ? theme.text : theme.accentText, fontWeight: '700' }}>
          {community.joined_by_me ? 'Joined' : 'Join'}
        </ThemedText>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.large,
    padding: Spacing.three,
  },
  thumbnailWrap: {
    width: 56,
    height: 56,
  },
  thumbnail: {
    width: 56,
    height: 56,
    borderRadius: Radius.medium,
  },
  thumbnailPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    borderRadius: Radius.pill,
    borderWidth: 2,
  },
  cardBody: {
    flex: 1,
    gap: 3,
  },
  cardNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  cardName: {
    flexShrink: 1,
  },
  unreadDot: {
    minWidth: 18,
    height: 18,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
  },
  joinButton: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
