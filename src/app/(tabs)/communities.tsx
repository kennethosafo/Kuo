import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CommunityCard } from '@/components/community-card';
import { FeaturedCommunityCard } from '@/components/featured-community-card';
import { SkeletonCard } from '@/components/skeleton-card';
import { ThemedText } from '@/components/themed-text';
import { COMMUNITY_CATEGORIES } from '@/constants/community-categories';
import { Radius, Spacing } from '@/constants/theme';
import { useCommunities } from '@/hooks/use-communities';
import { useDiscoverCommunities } from '@/hooks/use-discover-communities';
import { useTheme } from '@/hooks/use-theme';
import type { CommunityCategory } from '@/types/database';

type Tab = 'mine' | 'discover';
type CategoryFilter = 'all' | CommunityCategory;

export default function CommunitiesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('discover');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const { communities, isLoading, error, toggleJoin, refresh } = useCommunities();
  const { communities: trending, isLoading: isLoadingTrending, toggleJoin: toggleTrendingJoin, refresh: refreshTrending } =
    useDiscoverCommunities('trending');

  // Flame color in the rail is relative to what's actually showing,
  // not a fixed threshold — so it stays meaningful whether the
  // busiest Kuo this week had 40 messages or just 3.
  const maxTrendingMessages = Math.max(1, ...trending.map((c) => c.messages_last_7d));

  // The trending rail and the main list are two independent hooks with
  // their own state — joining/leaving in one won't be reflected in the
  // other until it refetches. Refresh the other list right after a
  // toggle (not re-run the mutation itself) so a Kuo's Join/Joined
  // state can't visibly disagree between the rail and the list below
  // it in the same screen session.
  async function handleToggleJoin(communityId: string) {
    await toggleJoin(communityId);
    refreshTrending();
  }

  async function handleToggleTrendingJoin(communityId: string) {
    await toggleTrendingJoin(communityId);
    refresh();
  }

  // Discover only ever shows public Kuos — a private one you've
  // already joined belongs in My Kuos, not in the discoverable list
  // (it isn't discoverable, you got in via an invite link).
  const base = tab === 'mine' ? communities.filter((c) => c.joined_by_me) : communities.filter((c) => c.visibility === 'public');

  // Only offer category chips for categories that actually have a Kuo
  // in the current tab — an app this young shouldn't show a row of
  // filter chips that all lead to an empty state.
  const availableCategories = useMemo(() => {
    const present = new Set(base.map((c) => c.category).filter((c): c is CommunityCategory => !!c));
    return COMMUNITY_CATEGORIES.filter((c) => present.has(c.value));
  }, [base]);

  const trimmedQuery = query.trim().toLowerCase();
  const visible = base
    .filter((c) => categoryFilter === 'all' || c.category === categoryFilter)
    .filter(
      (c) =>
        !trimmedQuery ||
        c.name.toLowerCase().includes(trimmedQuery) ||
        (c.description ?? '').toLowerCase().includes(trimmedQuery)
    )
    // Livelier default ordering than the view's plain alphabetical —
    // most-active-this-week first makes Discover feel like something
    // is actually happening, not just a sorted directory.
    .slice()
    .sort((a, b) => (tab === 'discover' ? b.messages_last_7d - a.messages_last_7d : 0));

  const showTrendingRail = tab === 'discover' && !trimmedQuery && categoryFilter === 'all' && trending.length > 0;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <ThemedText type="heading">Kuo</ThemedText>
        <Pressable
          onPress={() => router.push('/create-community')}
          style={[styles.composeButton, { backgroundColor: theme.accent }]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Create a Kuo">
          <Ionicons name="add" size={20} color={theme.accentText} />
        </Pressable>
      </View>

      <View style={styles.searchBarWrap}>
        <View style={[styles.searchBar, { backgroundColor: theme.surface }]}>
          <Ionicons name="search" size={18} color={theme.textSecondary} />
          <TextInput
            placeholder="Find a Kuo"
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.text }]}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {query ? (
            <Ionicons name="close-circle" size={18} color={theme.textSecondary} onPress={() => setQuery('')} />
          ) : null}
        </View>
      </View>

      <View style={styles.tabRow}>
        {(['discover', 'mine'] as const).map((value) => {
          const selected = tab === value;
          return (
            <Pressable
              key={value}
              onPress={() => setTab(value)}
              style={[
                styles.tabChip,
                {
                  backgroundColor: selected ? theme.accent : theme.surface,
                  borderColor: selected ? theme.accent : theme.border,
                },
              ]}>
              <ThemedText type="small" style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                {value === 'discover' ? 'Discover' : 'My Kuo'}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {isLoading ? (
        <View style={styles.listContent}>
          <SkeletonCard />
          <View style={{ height: Spacing.three }} />
          <SkeletonCard />
          <View style={{ height: Spacing.three }} />
          <SkeletonCard />
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(community) => community.id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <>
              {showTrendingRail ? (
                <View style={styles.trendingSection}>
                  <ThemedText type="smallBold" style={styles.trendingLabel}>
                    Trending this week
                  </ThemedText>
                  {isLoadingTrending ? null : (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trendingListContent}>
                      {trending.map((item, index) => (
                        <View key={item.id} style={index > 0 ? styles.trendingCardSpacer : undefined}>
                          <FeaturedCommunityCard
                            community={item}
                            intensity={item.messages_last_7d / maxTrendingMessages}
                            onPress={() => router.push(`/community/${item.id}`)}
                            onToggleJoin={() => handleToggleTrendingJoin(item.id)}
                          />
                        </View>
                      ))}
                    </ScrollView>
                  )}
                </View>
              ) : null}

              {availableCategories.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryListContent}>
                  <Pressable
                    onPress={() => setCategoryFilter('all')}
                    style={[
                      styles.categoryChip,
                      {
                        backgroundColor: categoryFilter === 'all' ? theme.accent : theme.surface,
                        borderColor: categoryFilter === 'all' ? theme.accent : theme.border,
                      },
                    ]}>
                    <ThemedText
                      type="small"
                      style={{ color: categoryFilter === 'all' ? theme.accentText : theme.text, fontWeight: '600' }}>
                      All
                    </ThemedText>
                  </Pressable>
                  {availableCategories.map((item) => {
                    const selected = categoryFilter === item.value;
                    return (
                      <Pressable
                        key={item.value}
                        onPress={() => setCategoryFilter(selected ? 'all' : item.value)}
                        style={[
                          styles.categoryChip,
                          { backgroundColor: selected ? theme.accent : theme.surface, borderColor: selected ? theme.accent : theme.border },
                        ]}>
                        <Ionicons name={item.icon} size={13} color={selected ? theme.accentText : theme.text} />
                        <ThemedText
                          type="small"
                          style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                          {item.label}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </>
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary">
                {error
                  ? 'Couldn’t load Kuo.'
                  : trimmedQuery || categoryFilter !== 'all'
                    ? 'No Kuo matches that.'
                    : tab === 'mine'
                      ? "You haven't joined any Kuo yet."
                      : 'No Kuo yet.'}
              </ThemedText>
              {error ? (
                <Pressable onPress={() => refresh()} hitSlop={8}>
                  <ThemedText type="smallBold" themeColor="accentStrong">
                    Retry
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <CommunityCard
              community={item}
              onPress={() => router.push(`/community/${item.id}`)}
              onToggleJoin={() => handleToggleJoin(item.id)}
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.three }} />}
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
  composeButton: {
    width: 32,
    height: 32,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBarWrap: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: Spacing.one,
  },
  tabRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
  },
  tabChip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
    flexGrow: 1,
  },
  trendingSection: {
    gap: Spacing.two,
    paddingBottom: Spacing.four,
  },
  trendingLabel: {
    paddingHorizontal: Spacing.one,
  },
  trendingListContent: {
    paddingRight: Spacing.three,
  },
  trendingCardSpacer: {
    marginLeft: Spacing.three,
  },
  categoryListContent: {
    paddingBottom: Spacing.three,
    gap: Spacing.two,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  emptyState: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.six,
    alignItems: 'center',
    gap: Spacing.two,
  },
});
