import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PostCard } from '@/components/post-card';
import { SkeletonCard } from '@/components/skeleton-card';
import { StoriesRail } from '@/components/stories-rail';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Wordmark } from '@/components/wordmark';
import { Radius, Spacing } from '@/constants/theme';
import { POST_CATEGORIES } from '@/constants/post-categories';
import { useFeed } from '@/hooks/use-feed';
import { useMutedPhrases } from '@/hooks/use-muted-phrases';
import { useTheme } from '@/hooks/use-theme';
import { useUnreadNotificationCount } from '@/hooks/use-unread-notification-count';
import { selectionHaptic } from '@/lib/haptics';
import { filterMutedPosts } from '@/lib/muted-phrases';
import { showPostMenu } from '@/lib/post-menu';
import type { FeedPost, PostCategory } from '@/types/database';

// "For you" (undefined) is the default, showing every category mixed
// together. The rest are the non-general categories from the shared
// category system — general has no dedicated tab since "For you"
// already includes it.
const FEED_TABS: { label: string; value: PostCategory | undefined }[] = [
  { label: 'For you', value: undefined },
  ...POST_CATEGORIES.filter((c) => c.value !== 'general').map((c) => ({ label: c.label, value: c.value })),
];

// createAnimatedComponent erases FlatList's generics — cast restores
// data/keyExtractor/renderItem typing against FeedPost specifically.
const AnimatedFlatList = Animated.createAnimatedComponent(FlatList) as unknown as typeof FlatList<FeedPost>;

// Fixed rather than measured via onLayout — StoriesRail renders `null`
// while its own data is still loading, then resizes once stories
// arrive, and a live onLayout measurement raced that resize (locked
// in a too-small height at first, then briefly mis-measured a wrong
// one once removed) — real bugs, both reported live 2026-07-22. A
// height derived from the same tokens these two components already
// render with is deterministic and can't race anything. Matches
// StoriesRail's own ring(60) + item gap(4) + "small" text line-height
// (20) + row's paddingBottom (Spacing.three), plus the tab row's own
// vertical padding + chip padding + line-height below it.
const STORIES_RAIL_HEIGHT = 60 + 4 + 20 + Spacing.three;
const TAB_ROW_HEIGHT = Spacing.three * 2 + Spacing.two * 2 + 20;
const COLLAPSIBLE_HEADER_HEIGHT = STORIES_RAIL_HEIGHT + TAB_ROW_HEIGHT;

// Stories + category tabs collapse away as you scroll into the feed
// and reappear as you scroll back toward the top — same pattern as
// Twitter/X's timeline. Driven by accumulated scroll delta (not raw
// scrollY) so it tracks the finger 1:1 from any scroll position, the
// same way the reference apps do it, rather than only reacting at the
// very top of the list.
function useCollapsibleHeader() {
  const hiddenAmount = useSharedValue(0);
  const lastScrollY = useSharedValue(0);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      const delta = y - lastScrollY.value;
      if (y <= 0) {
        hiddenAmount.value = 0;
      } else {
        hiddenAmount.value = Math.min(Math.max(hiddenAmount.value + delta, 0), COLLAPSIBLE_HEADER_HEIGHT);
      }
      lastScrollY.value = y;
    },
  });

  const collapsibleStyle = useAnimatedStyle(() => ({
    height: COLLAPSIBLE_HEADER_HEIGHT - hiddenAmount.value,
    opacity: interpolate(hiddenAmount.value, [0, COLLAPSIBLE_HEADER_HEIGHT], [1, 0], Extrapolation.CLAMP),
  }));

  return { scrollHandler, collapsibleStyle };
}

export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<PostCategory | undefined>(undefined);
  const { scrollHandler, collapsibleStyle } = useCollapsibleHeader();
  const {
    posts,
    isLoading,
    isRefreshing,
    isLoadingMore,
    error,
    refresh,
    loadMore,
    toggleLike,
    deletePost,
    toggleBookmark,
    toggleMute,
    submitPollVote,
    recordShare,
  } = useFeed(undefined, activeTab);
  const { count: unreadNotificationCount } = useUnreadNotificationCount();
  const { phrases: mutedPhrases } = useMutedPhrases();
  const visiblePosts = useMemo(
    () => filterMutedPosts(posts, mutedPhrases.map((p) => p.phrase)),
    [posts, mutedPhrases]
  );

  function handleMenuPress(post: FeedPost) {
    showPostMenu(post, {
      onDelete: () => deletePost(post.id),
      onToggleMute: () => toggleMute(post.id),
      onEdit: () => router.push({ pathname: '/compose', params: { postId: post.id } }),
    });
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.topBar, { borderBottomColor: theme.border }]}>
        <Wordmark size={22} />

        <View style={styles.headerIcons}>
          <Pressable
            onPress={() => router.push('/events')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Events">
            <Ionicons name="ticket-outline" size={22} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/notifications')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              unreadNotificationCount > 0
                ? `Notifications, ${unreadNotificationCount} unread`
                : 'Notifications'
            }
            style={styles.bellWrap}>
            <Ionicons name="notifications-outline" size={22} color={theme.text} />
            {unreadNotificationCount > 0 ? (
              <View style={[styles.bellBadge, { backgroundColor: theme.danger, borderColor: theme.background }]}>
                <ThemedText type="small" style={styles.bellBadgeText}>
                  {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                </ThemedText>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => router.push('/compose')}
            style={[styles.composeButton, { backgroundColor: theme.accent }]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Create a Kasa">
            <Ionicons name="create-outline" size={18} color={theme.accentText} />
          </Pressable>
        </View>
      </View>

      <View style={styles.feedArea}>
        {/*
          This is deliberately an overlay, rather than a layout sibling
          above the list. When it used layout height, iOS's bottom bounce
          made the header re-expand and changed the FlatList viewport in
          the middle of a gesture, producing the jump at the last Kasa.
          The list's fixed top inset below keeps its first card aligned
          with the header while it collapses, without changing its
          viewport at either end of the feed.
        */}
        <Animated.View style={[styles.collapsible, styles.collapsibleOverlay, { backgroundColor: theme.background }, collapsibleStyle]}>
          <StoriesRail />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabScroll}
            contentContainerStyle={styles.tabRow}>
            {FEED_TABS.map((tab) => {
              const selected = tab.value === activeTab;
              return (
                <Pressable
                  key={tab.label}
                  onPress={() => setActiveTab(tab.value)}
                  style={[
                    styles.tabChip,
                    {
                      backgroundColor: selected ? theme.accent : theme.surface,
                      borderColor: selected ? theme.accent : theme.border,
                    },
                  ]}>
                  <ThemedText
                    type="small"
                    style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                    {tab.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </ScrollView>
        </Animated.View>

        {isLoading && posts.length === 0 ? (
          <View style={[styles.listContent, styles.listContentWithHeader]}>
            <SkeletonCard />
            <View style={{ height: Spacing.three }} />
            <SkeletonCard />
            <View style={{ height: Spacing.three }} />
            <SkeletonCard />
          </View>
        ) : (
          <AnimatedFlatList
            style={styles.flatList}
            data={visiblePosts}
            keyExtractor={(post) => post.id}
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            ListEmptyComponent={
              error ? (
                <View style={styles.emptyState}>
                  <View style={[styles.emptyIconCircle, { backgroundColor: theme.surface }]}>
                    <Ionicons name="alert-circle-outline" size={28} color={theme.textSecondary} />
                  </View>
                  <ThemedText type="subtitle" style={styles.emptyTitle}>
                    Something went wrong
                  </ThemedText>
                  <ThemedText type="default" themeColor="textSecondary" style={styles.emptyBody}>
                    {error}
                  </ThemedText>
                  <Pressable onPress={() => refresh()} hitSlop={8} style={styles.retryButton}>
                    <ThemedText type="smallBold" themeColor="accentStrong">
                      Retry
                    </ThemedText>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.emptyState}>
                  <ThemedText type="subtitle" style={styles.emptyTitle}>
                    It’s quiet in here
                  </ThemedText>
                  <ThemedText type="default" themeColor="textSecondary" style={styles.emptyBody}>
                    Join a Kuo to see what people on campus are talking about — or be the first to share something.
                  </ThemedText>
                  <Button label="Find a Kuo to join" onPress={() => router.push('/(tabs)/communities')} />
                </View>
              )
            }
            onRefresh={() => {
              selectionHaptic();
              refresh();
            }}
            refreshing={isRefreshing}
            onEndReached={() => loadMore()}
            onEndReachedThreshold={0.5}
            ListFooterComponent={
              isLoadingMore ? (
                <ActivityIndicator color={theme.accent} style={styles.footerSpinner} />
              ) : null
            }
            contentContainerStyle={[styles.listContent, styles.listContentWithHeader]}
            renderItem={({ item }) => (
              <PostCard
                post={item}
                onLikePress={() => toggleLike(item.id)}
                onCommentPress={() => router.push(`/post/${item.id}`)}
                onSharePress={() => recordShare(item.id)}
                onBookmarkPress={() => toggleBookmark(item.id)}
                onMenuPress={() => handleMenuPress(item)}
                onVotePress={(optionIndex) => submitPollVote(item.id, optionIndex)}
              />
            )}
            ItemSeparatorComponent={() => <View style={{ height: Spacing.three }} />}
          />
        )}
      </View>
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
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerIcons: {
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
  bellWrap: {
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  bellBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
  },
  collapsible: {
    overflow: 'hidden',
  },
  collapsibleOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1,
  },
  feedArea: {
    flex: 1,
    position: 'relative',
  },
  tabScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  tabChip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  flatList: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.one,
    paddingBottom: Spacing.six,
    flexGrow: 1,
  },
  listContentWithHeader: {
    paddingTop: COLLAPSIBLE_HEADER_HEIGHT + Spacing.one,
  },
  emptyState: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.six,
    alignItems: 'center',
    gap: Spacing.two,
  },
  emptyIconCircle: {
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
  retryButton: {
    marginTop: Spacing.two,
  },
  footerSpinner: {
    paddingVertical: Spacing.three,
  },
});
