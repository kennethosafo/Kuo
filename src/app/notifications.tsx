import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ListRowSkeleton } from '@/components/skeletons';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useNotifications } from '@/hooks/use-notifications';
import { useTheme } from '@/hooks/use-theme';
import { formatRelativeTime } from '@/lib/format-time';
import { safeBack } from '@/lib/navigation';
import type { Notification } from '@/types/database';

const TYPE_ICON: Record<Notification['type'], keyof typeof Ionicons.glyphMap> = {
  like: 'heart',
  comment: 'chatbubble',
  reply: 'chatbubble-ellipses',
  mention: 'at',
  kuo_message: 'chatbubbles',
  connection_request: 'person-add',
  connection_accepted: 'checkmark-circle',
  // Only a fallback — the badge below renders the actual emoji
  // (item.emoji) for this type instead of an icon, whenever it's set.
  story_reaction: 'happy-outline',
};

// One line per type — deliberately never mentions the POST's own
// author (only the actor who liked/commented/mentioned, which is
// never anonymous). See notify_post/notify_comment in
// 0039_notifications.sql for why: this is the one place a redaction
// leak could otherwise happen.
function describe(n: Notification): string {
  const actor = n.actor_display_name ?? 'Someone';
  switch (n.type) {
    case 'like':
      return `${actor} liked your Kasa`;
    case 'comment':
      return `${actor} commented on your Kasa`;
    case 'reply':
      return `${actor} replied to your comment`;
    case 'mention':
      return n.community_id ? `${actor} mentioned you in ${n.community_name ?? 'a Kuo'}` : `${actor} mentioned you`;
    case 'kuo_message':
      return `${actor} sent a message in ${n.community_name ?? 'a Kuo'}`;
    case 'connection_request':
      return `${actor} wants to connect`;
    case 'connection_accepted':
      return `${actor} accepted your connection request`;
    case 'story_reaction':
      return n.emoji ? `${actor} reacted ${n.emoji} to your story` : `${actor} reacted to your story`;
  }
}

function preview(n: Notification): string | null {
  return n.comment_preview ?? n.kuo_message_preview ?? n.post_preview ?? null;
}

export default function NotificationsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { notifications, isLoading, isLoadingMore, error, loadMore, markAllRead, refresh } = useNotifications();

  // Opening this screen is what "seeing" a notification means — same
  // as every mainstream app (Instagram, Twitter, Facebook all clear
  // the badge the moment you open the list, not via a separate
  // button). The manual "Mark all read" text button stayed as the
  // only way to clear anything, which meant the badge stuck at 1
  // forever for anyone who read/acted on a notification without
  // separately tapping that small top-right button. Reported live
  // 2026-07-22 — confirmed not account-specific, this was the actual
  // remaining gap after the Realtime publication fix.
  useFocusEffect(
    useCallback(() => {
      if (!isLoading && notifications.some((n) => !n.read_at)) {
        markAllRead();
      }
    }, [isLoading, notifications, markAllRead])
  );

  function handlePress(n: Notification) {
    if (n.type === 'connection_request') {
      router.push('/connections');
    } else if (n.type === 'connection_accepted' && n.actor_id) {
      router.push(`/user/${n.actor_id}`);
    } else if (n.post_id) {
      router.push(`/post/${n.post_id}`);
    } else if (n.community_id) {
      router.push(`/kuo-chat/${n.community_id}`);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Notifications</ThemedText>
        {notifications.some((n) => !n.read_at) ? (
          <Pressable onPress={markAllRead} hitSlop={8}>
            <ThemedText type="small" themeColor="accentStrong">
              Mark all read
            </ThemedText>
          </Pressable>
        ) : (
          <View style={{ width: 26 }} />
        )}
      </View>

      {isLoading ? (
        <View style={styles.listContent}>
          <ListRowSkeleton avatarSize={40} />
          <ListRowSkeleton avatarSize={40} />
          <ListRowSkeleton avatarSize={40} />
          <ListRowSkeleton avatarSize={40} />
          <ListRowSkeleton avatarSize={40} />
          <ListRowSkeleton avatarSize={40} />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(n) => n.id}
          contentContainerStyle={styles.listContent}
          onEndReached={() => loadMore()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            isLoadingMore ? (
              <ActivityIndicator color={theme.accent} style={styles.footerSpinner} />
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={[styles.iconCircle, { backgroundColor: theme.surface }]}>
                <Ionicons
                  name={error ? 'alert-circle-outline' : 'notifications-outline'}
                  size={28}
                  color={theme.textSecondary}
                />
              </View>
              <ThemedText type="subtitle" style={styles.emptyTitle}>
                {error ? 'Couldn’t load notifications' : 'You’re all caught up'}
              </ThemedText>
              <ThemedText type="default" themeColor="textSecondary" style={styles.emptyBody}>
                {error ? 'Check your connection and try again.' : 'Likes, comments, and mentions will show up here.'}
              </ThemedText>
              {error ? (
                <Pressable onPress={() => refresh()} hitSlop={8} style={{ marginTop: Spacing.two }}>
                  <ThemedText type="smallBold" themeColor="accentStrong">
                    Retry
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          }
          renderItem={({ item }) => {
            const isUnread = !item.read_at;
            const previewText = preview(item);
            return (
              <Pressable
                onPress={() => handlePress(item)}
                style={[styles.row, isUnread && { backgroundColor: theme.surfaceSelected }]}>
                <View style={styles.avatarWrap}>
                  <Avatar
                    url={item.actor_avatar_url}
                    label={(item.actor_display_name ?? 'S').charAt(0).toUpperCase()}
                    size={40}
                  />
                  <View style={[styles.typeBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
                    {item.type === 'story_reaction' && item.emoji ? (
                      <ThemedText style={styles.typeBadgeEmoji}>{item.emoji}</ThemedText>
                    ) : (
                      <Ionicons name={TYPE_ICON[item.type]} size={10} color={theme.accentText} />
                    )}
                  </View>
                </View>
                <View style={styles.rowBody}>
                  <ThemedText type={isUnread ? 'smallBold' : 'default'}>{describe(item)}</ThemedText>
                  {previewText ? (
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                      {previewText}
                    </ThemedText>
                  ) : null}
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatRelativeTime(item.created_at)}
                  </ThemedText>
                </View>
                {isUnread ? <View style={[styles.unreadDot, { backgroundColor: theme.accent }]} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  footerSpinner: {
    paddingVertical: Spacing.three,
  },
  listContent: {
    paddingBottom: Spacing.six,
    flexGrow: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  avatarWrap: {
    position: 'relative',
  },
  typeBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBadgeEmoji: {
    fontSize: 10,
    lineHeight: 12,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: Radius.pill,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
    gap: Spacing.two,
    marginTop: Spacing.six,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptyBody: {
    textAlign: 'center',
  },
});
