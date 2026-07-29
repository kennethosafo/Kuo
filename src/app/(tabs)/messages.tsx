import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { NotesRail } from '@/components/notes-rail';
import { ListRowSkeleton } from '@/components/skeletons';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import { isRecentlyActive } from '@/hooks/use-conversation-partner-status';
import { useConversations } from '@/hooks/use-conversations';
import { useTheme } from '@/hooks/use-theme';
import { formatRelativeTime } from '@/lib/format-time';
import type { ConversationPreview } from '@/types/database';

export default function MessagesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { conversations, isLoading, isLoadingMore, error, loadMore, refresh } = useConversations();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <ThemedText type="heading">Messages</ThemedText>
        <View style={styles.topBarIcons}>
          <Pressable
            onPress={() => router.push('/search-messages')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Search messages">
            <Ionicons name="search-outline" size={22} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/new-message')}
            style={[styles.composeButton, { backgroundColor: theme.accent }]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="New message">
            <Ionicons name="create-outline" size={18} color={theme.accentText} />
          </Pressable>
        </View>
      </View>

      <NotesRail />

      {isLoading ? (
        <View style={styles.listContent}>
          <ListRowSkeleton />
          <ListRowSkeleton />
          <ListRowSkeleton />
          <ListRowSkeleton />
          <ListRowSkeleton />
          <ListRowSkeleton />
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.conversation_id}
          contentContainerStyle={styles.listContent}
          onEndReached={() => loadMore()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            isLoadingMore ? (
              <ActivityIndicator color={theme.accent} style={styles.footerSpinner} />
            ) : null
          }
          ListEmptyComponent={
            error ? (
              <View style={styles.emptyState}>
                <ThemedText type="default" themeColor="textSecondary">
                  Couldn’t load your messages.
                </ThemedText>
                <Pressable onPress={() => refresh()} hitSlop={8}>
                  <ThemedText type="smallBold" themeColor="accentStrong">
                    Retry
                  </ThemedText>
                </Pressable>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <ThemedText type="subtitle" style={styles.emptyTitle}>
                  No conversations yet
                </ThemedText>
                <ThemedText type="default" themeColor="textSecondary" style={styles.emptyBody}>
                  Say hi to someone from your Kuo — it starts here.
                </ThemedText>
                <Button label="Start a conversation" onPress={() => router.push('/new-message')} />
              </View>
            )
          }
          renderItem={({ item }) => (
            <ConversationRow
              conversation={item}
              onPress={() =>
                router.push({
                  pathname: '/message/[conversationId]',
                  params: {
                    conversationId: item.conversation_id,
                    otherUserId: item.other_user_id,
                    otherUserName: item.other_user_name,
                    otherUserAvatarUrl: item.other_user_avatar_url ?? '',
                    isGroup: item.is_group ? '1' : '',
                    groupTitle: item.is_group ? (item.group_title ?? 'Group') : '',
                    memberCount: item.is_group ? String(item.member_count) : '',
                  },
                })
              }
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
        />
      )}
    </SafeAreaView>
  );
}

function ConversationRow({ conversation, onPress }: { conversation: ConversationPreview; onPress: () => void }) {
  const theme = useTheme();
  const isGroup = conversation.is_group;
  const title = isGroup ? (conversation.group_title ?? 'Group') : conversation.other_user_name;
  const initial = title.charAt(0).toUpperCase();
  const hasUnread = conversation.unread_count > 0;
  const isOnline = !isGroup && isRecentlyActive(conversation.other_user_last_active_at);

  return (
    <Pressable onPress={onPress} style={styles.row}>
      <View>
        <Avatar url={isGroup ? null : conversation.other_user_avatar_url} label={initial} size={48} />
        {isOnline ? (
          <View style={[styles.onlineDot, { backgroundColor: theme.success, borderColor: theme.background }]} />
        ) : null}
      </View>

      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <View style={styles.nameRow}>
            {isGroup ? <Ionicons name="people-outline" size={14} color={theme.textSecondary} /> : null}
            <ThemedText type={hasUnread ? 'smallBold' : 'small'} numberOfLines={1} style={styles.name}>
              {title}
            </ThemedText>
          </View>
          {conversation.last_message_at ? (
            <ThemedText type="small" themeColor="textSecondary">
              {formatRelativeTime(conversation.last_message_at)}
            </ThemedText>
          ) : null}
        </View>
        <ThemedText
          type={hasUnread ? 'smallBold' : 'small'}
          themeColor={hasUnread ? 'text' : 'textSecondary'}
          numberOfLines={1}>
          {conversation.last_message ?? (isGroup ? `${conversation.member_count} members` : 'Say hi')}
        </ThemedText>
      </View>

      {hasUnread ? (
        <View style={[styles.unreadDot, { backgroundColor: theme.accent }]}>
          <ThemedText type="small" style={{ color: theme.accentText, fontSize: 11, fontWeight: '700' }}>
            {conversation.unread_count}
          </ThemedText>
        </View>
      ) : null}
    </Pressable>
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
  topBarIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  composeButton: {
    width: 32,
    height: 32,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerSpinner: {
    paddingVertical: Spacing.three,
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
    flexGrow: 1,
  },
  emptyState: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.six,
    alignItems: 'center',
    gap: Spacing.two,
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptyBody: {
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.two,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  name: {
    flex: 1,
  },
  nameRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  unreadDot: {
    minWidth: 20,
    height: 20,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 14,
    height: 14,
    borderRadius: Radius.pill,
    borderWidth: 2,
  },
});
