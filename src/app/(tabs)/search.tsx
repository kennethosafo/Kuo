import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { CommunityCard } from '@/components/community-card';
import { EventCard } from '@/components/event-card';
import { PostCard } from '@/components/post-card';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useDiscoverCommunities, type DiscoverCommunityLens } from '@/hooks/use-discover-communities';
import { useDiscoverFeed } from '@/hooks/use-discover-feed';
import { useEvents } from '@/hooks/use-events';
import { useMutedPhrases } from '@/hooks/use-muted-phrases';
import { usePostSearch } from '@/hooks/use-post-search';
import { useProfileSearch } from '@/hooks/use-profile-search';
import { useTheme } from '@/hooks/use-theme';
import { filterMutedPosts } from '@/lib/muted-phrases';
import { showPostMenu } from '@/lib/post-menu';
import type { FeedPost, ProfileSearchResult } from '@/types/database';

const PREVIEW_COUNT = 3;
type ResultTab = 'kasa' | 'people';
type DiscoverSection = 'forYou' | 'kuo';

const KUO_LENSES: { key: DiscoverCommunityLens; label: string }[] = [
  { key: 'trending', label: 'Trending' },
  { key: 'new', label: 'New' },
  { key: 'suggested', label: 'Suggested' },
];

// "Discovery" (renamed from Search) — the search bar and every
// existing search capability are untouched. The idle (no query typed)
// state is where content discovery (a new, separate, engagement-
// ranked feed — see discover_feed in 0047_discover.sql) and Kuo
// discovery (Trending/New/Suggested lenses, see discover_communities)
// both live, behind a "For You"/"Kuo" toggle so both are reachable
// from this one screen without burying either. Typing a query still
// replaces all of this with post/people search results exactly as
// before — completely untouched.
export default function SearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [resultTab, setResultTab] = useState<ResultTab>('kasa');
  const [section, setSection] = useState<DiscoverSection>('forYou');
  const [kuoLens, setKuoLens] = useState<DiscoverCommunityLens>('trending');

  const {
    results,
    isLoading,
    error: searchError,
    toggleLike,
    deletePost,
    toggleBookmark,
    toggleMute,
    submitPollVote,
    recordShare,
  } = usePostSearch(query);
  const { results: peopleResults, isLoading: isLoadingPeople, error: peopleSearchError } = useProfileSearch(query);
  const {
    events: upcomingEvents,
    isLoading: isLoadingEvents,
    error: eventsError,
    toggleInterest,
  } = useEvents('discovery');

  const {
    posts: discoverPosts,
    isLoading: isLoadingDiscover,
    isLoadingMore: isLoadingMoreDiscover,
    error: discoverError,
    refresh: refreshDiscover,
    loadMore: loadMoreDiscover,
    toggleLike: toggleDiscoverLike,
    deletePost: deleteDiscoverPost,
    toggleBookmark: toggleDiscoverBookmark,
    toggleMute: toggleDiscoverMute,
    submitPollVote: submitDiscoverVote,
    recordShare: recordDiscoverShare,
  } = useDiscoverFeed();
  const { communities: discoverCommunities, isLoading: isLoadingCommunities, toggleJoin } =
    useDiscoverCommunities(kuoLens);

  const { phrases: mutedPhrases } = useMutedPhrases();
  const mutedPhraseList = useMemo(() => mutedPhrases.map((p) => p.phrase), [mutedPhrases]);
  const visibleResults = useMemo(() => filterMutedPosts(results, mutedPhraseList), [results, mutedPhraseList]);
  const visibleDiscoverPosts = useMemo(
    () => filterMutedPosts(discoverPosts, mutedPhraseList),
    [discoverPosts, mutedPhraseList]
  );

  const isBrowsing = !query.trim();

  function handleMenuPress(post: FeedPost) {
    showPostMenu(post, {
      onDelete: () => deletePost(post.id),
      onToggleMute: () => toggleMute(post.id),
      onEdit: () => router.push({ pathname: '/compose', params: { postId: post.id } }),
    });
  }

  function handleDiscoverMenuPress(post: FeedPost) {
    showPostMenu(post, {
      onDelete: () => deleteDiscoverPost(post.id),
      onToggleMute: () => toggleDiscoverMute(post.id),
      onEdit: () => router.push({ pathname: '/compose', params: { postId: post.id } }),
    });
  }

  // Tapping a search result opens their profile (Connect/Message live
  // there) rather than jumping straight into a DM — matches how every
  // other app with a people search handles it, and is the natural home
  // for the new Connect button now that a profile screen exists.
  function handleSelectPerson(person: ProfileSearchResult) {
    router.push(`/user/${person.id}`);
  }

  const sectionToggle = (
    <View style={styles.sectionTabRow}>
      {(['forYou', 'kuo'] as const).map((value) => {
        const selected = section === value;
        return (
          <Pressable
            key={value}
            onPress={() => setSection(value)}
            style={[
              styles.sectionTabChip,
              { backgroundColor: selected ? theme.accent : theme.surface, borderColor: selected ? theme.accent : theme.border },
            ]}>
            <ThemedText type="small" style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
              {value === 'forYou' ? 'For You' : 'Kuo'}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <ThemedText type="heading">Discovery</ThemedText>
      </View>

      <View style={styles.searchBarWrap}>
        <View style={[styles.searchBar, { backgroundColor: theme.surface }]}>
          <Ionicons name="search" size={18} color={theme.textSecondary} />
          <TextInput
            placeholder="Search Kasa"
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.text }]}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {query ? (
            <Ionicons
              name="close-circle"
              size={18}
              color={theme.textSecondary}
              onPress={() => setQuery('')}
            />
          ) : null}
        </View>
      </View>

      {isBrowsing ? (
        section === 'kuo' ? (
          isLoadingCommunities ? (
            <>
              {sectionToggle}
              <ActivityIndicator color={theme.accent} style={styles.loading} />
            </>
          ) : (
            <FlatList
              key="discover-communities"
              data={discoverCommunities}
              keyExtractor={(community) => community.id}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              ListHeaderComponent={
                <>
                  {sectionToggle}
                  <View style={styles.lensTabRow}>
                    {KUO_LENSES.map((lens) => {
                      const selected = kuoLens === lens.key;
                      return (
                        <Pressable
                          key={lens.key}
                          onPress={() => setKuoLens(lens.key)}
                          style={[
                            styles.lensChip,
                            { backgroundColor: selected ? theme.accent : theme.surfaceSelected },
                          ]}>
                          <ThemedText
                            type="small"
                            style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                            {lens.label}
                          </ThemedText>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              }
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <ThemedText type="default" themeColor="textSecondary">
                    {kuoLens === 'suggested' ? "You're already in every Kuo here." : 'No Kuo yet.'}
                  </ThemedText>
                </View>
              }
              renderItem={({ item }) => (
                <CommunityCard
                  community={item}
                  onPress={() => router.push(`/community/${item.id}`)}
                  onToggleJoin={() => toggleJoin(item.id)}
                />
              )}
              ItemSeparatorComponent={() => <View style={{ height: Spacing.three }} />}
            />
          )
        ) : (
          <FlatList
            key="discover-posts"
            data={visibleDiscoverPosts}
            keyExtractor={(post) => post.id}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onEndReachedThreshold={0.5}
            onEndReached={loadMoreDiscover}
            refreshing={isLoadingDiscover}
            onRefresh={refreshDiscover}
            ListHeaderComponent={
              <View style={styles.discoverHeader}>
                {sectionToggle}
                <View style={styles.eventsSection}>
                  <View style={styles.eventsSectionHeader}>
                    <ThemedText type="smallBold">Upcoming Events</ThemedText>
                    <Pressable onPress={() => router.push('/events')} hitSlop={8}>
                      <ThemedText type="small" themeColor="accentStrong">
                        See all
                      </ThemedText>
                    </Pressable>
                  </View>

                  {isLoadingEvents ? (
                    <ActivityIndicator color={theme.accent} style={styles.eventsLoading} />
                  ) : upcomingEvents.length === 0 ? (
                    <ThemedText type="default" themeColor="textSecondary">
                      {eventsError ? 'Couldn’t load events.' : 'No upcoming events yet.'}
                    </ThemedText>
                  ) : (
                    <View style={styles.eventsList}>
                      {upcomingEvents.slice(0, PREVIEW_COUNT).map((event) => (
                        <EventCard
                          key={event.id}
                          event={event}
                          onPress={() => router.push(`/events/${event.id}`)}
                          onToggleInterest={() => toggleInterest(event.id)}
                        />
                      ))}
                    </View>
                  )}
                </View>

                <ThemedText type="smallBold" style={styles.forYouLabel}>
                  For You
                </ThemedText>
              </View>
            }
            ListEmptyComponent={
              isLoadingDiscover ? (
                <ActivityIndicator color={theme.accent} style={styles.loading} />
              ) : (
                <View style={styles.emptyState}>
                  <ThemedText type="default" themeColor="textSecondary">
                    {discoverError ? 'Couldn’t load Discover.' : 'Nothing to discover yet — check back soon.'}
                  </ThemedText>
                  {discoverError ? (
                    <Pressable onPress={refreshDiscover} hitSlop={8}>
                      <ThemedText type="smallBold" themeColor="accentStrong">
                        Retry
                      </ThemedText>
                    </Pressable>
                  ) : null}
                </View>
              )
            }
            ListFooterComponent={
              isLoadingMoreDiscover ? <ActivityIndicator color={theme.accent} style={styles.eventsLoading} /> : null
            }
            renderItem={({ item }) => (
              <PostCard
                post={item}
                onLikePress={() => toggleDiscoverLike(item.id)}
                onCommentPress={() => router.push(`/post/${item.id}`)}
                onSharePress={() => recordDiscoverShare(item.id)}
                onBookmarkPress={() => toggleDiscoverBookmark(item.id)}
                onMenuPress={() => handleDiscoverMenuPress(item)}
                onVotePress={(optionIndex) => submitDiscoverVote(item.id, optionIndex)}
              />
            )}
            ItemSeparatorComponent={() => <View style={{ height: Spacing.three }} />}
          />
        )
      ) : (
        <>
          <View style={[styles.resultTabRow, { borderBottomColor: theme.border }]}>
            {(['kasa', 'people'] as const).map((value) => {
              const selected = resultTab === value;
              return (
                <Pressable
                  key={value}
                  onPress={() => setResultTab(value)}
                  style={[styles.resultTabButton, selected && { borderBottomColor: theme.accent }]}>
                  <ThemedText type="smallBold" themeColor={selected ? 'text' : 'textSecondary'}>
                    {value === 'kasa' ? 'Kasa' : 'People'}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          {resultTab === 'kasa' ? (
            isLoading ? (
              <ActivityIndicator color={theme.accent} style={styles.loading} />
            ) : (
              <FlatList
                key="kasa-results"
                data={visibleResults}
                keyExtractor={(post) => post.id}
                contentContainerStyle={styles.listContent}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                ListEmptyComponent={
                  <View style={styles.emptyState}>
                    <ThemedText type="default" themeColor="textSecondary">
                      {searchError ? 'Search failed — check your connection and try again.' : 'No Kasa found'}
                    </ThemedText>
                  </View>
                }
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
            )
          ) : isLoadingPeople ? (
            <ActivityIndicator color={theme.accent} style={styles.loading} />
          ) : (
            <FlatList
              key="people-results"
              data={peopleResults}
              keyExtractor={(person) => person.id}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <ThemedText type="default" themeColor="textSecondary">
                    {peopleSearchError ? 'Search failed — check your connection and try again.' : 'No one found'}
                  </ThemedText>
                </View>
              }
              renderItem={({ item }) => (
                <Pressable onPress={() => handleSelectPerson(item)} style={styles.personRow}>
                  <Avatar url={item.avatar_url} label={item.full_name.charAt(0).toUpperCase()} size={44} />
                  <View style={styles.personRowText}>
                    <ThemedText type="smallBold">{item.full_name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {item.year_level} · {item.school}
                    </ThemedText>
                  </View>
                </Pressable>
              )}
              ItemSeparatorComponent={() => <View style={{ height: Spacing.three }} />}
            />
          )}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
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
  loading: {
    marginTop: Spacing.six,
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
  sectionTabRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
    paddingBottom: Spacing.three,
  },
  sectionTabChip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  lensTabRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingBottom: Spacing.three,
  },
  lensChip: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  discoverHeader: {
    gap: Spacing.three,
  },
  forYouLabel: {
    paddingHorizontal: Spacing.one,
    paddingTop: Spacing.one,
  },
  eventsSection: {
    gap: Spacing.three,
  },
  eventsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.one,
  },
  eventsLoading: {
    marginTop: Spacing.three,
  },
  eventsList: {
    gap: Spacing.three,
  },
  resultTabRow: {
    flexDirection: 'row',
    marginHorizontal: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  resultTabButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.three,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  personRowText: {
    flex: 1,
    gap: 1,
  },
});
