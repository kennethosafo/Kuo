import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { PostCard } from '@/components/post-card';
import { SkeletonCard } from '@/components/skeleton-card';
import { ThemedText } from '@/components/themed-text';
import { getCommunityCategoryMeta } from '@/constants/community-categories';
import { Radius, Spacing } from '@/constants/theme';
import { useFeed } from '@/hooks/use-feed';
import { useMutedPhrases } from '@/hooks/use-muted-phrases';
import { useTheme } from '@/hooks/use-theme';
import { joinCommunityRequest, leaveCommunityRequest } from '@/lib/communities';
import { safeBack } from '@/lib/navigation';
import { useAuth } from '@/contexts/auth-context';
import { filterMutedPosts } from '@/lib/muted-phrases';
import { showPostMenu } from '@/lib/post-menu';
import { supabase } from '@/lib/supabase';
import type { CommunityWithMembership, FeedPost } from '@/types/database';

const CAN_MANAGE_ROLES = new Set(['owner', 'admin']);

export default function CommunityDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [community, setCommunity] = useState<CommunityWithMembership | null>(null);
  const [isLoadingCommunity, setIsLoadingCommunity] = useState(true);

  const { posts, isLoading, error, toggleLike, deletePost, toggleBookmark, toggleMute, submitPollVote, recordShare } =
    useFeed(undefined, undefined, id);
  const { phrases: mutedPhrases } = useMutedPhrases();
  const visiblePosts = useMemo(
    () => filterMutedPosts(posts, mutedPhrases.map((p) => p.phrase)),
    [posts, mutedPhrases]
  );

  useFocusEffect(
    useCallback(() => {
      supabase
        .from('communities_with_membership')
        .select('*')
        .eq('id', id)
        .single()
        .then(({ data }) => {
          setCommunity(data);
          setIsLoadingCommunity(false);
        });
    }, [id])
  );

  async function handleToggleJoin() {
    if (!session || !community) return;
    const wasJoined = community.joined_by_me;

    setCommunity({
      ...community,
      joined_by_me: !wasJoined,
      member_count: community.member_count + (wasJoined ? -1 : 1),
    });

    const { error: mutationError } = wasJoined
      ? await leaveCommunityRequest(community.id, session.user.id)
      : await joinCommunityRequest(community.id, session.user.id);

    if (mutationError) {
      setCommunity((current) =>
        current
          ? { ...current, joined_by_me: wasJoined, member_count: current.member_count + (wasJoined ? 1 : -1) }
          : current
      );
    }
  }

  function handleMenuPress(post: FeedPost) {
    showPostMenu(post, {
      onDelete: () => deletePost(post.id),
      onToggleMute: () => toggleMute(post.id),
      onEdit: () => router.push({ pathname: '/compose', params: { postId: post.id } }),
    });
  }

  async function handleInvite() {
    if (!community?.invite_code) return;
    await Share.share({
      message: `Join "${community.name}" on Kuo\nkuo://join-kuo/${community.invite_code}`,
    });
  }

  const initial = community?.name.charAt(0).toUpperCase() ?? 'K';
  const categoryMeta = getCommunityCategoryMeta(community?.category ?? null);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/communities')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={styles.topBarTitleRow}>
          {community?.visibility === 'private' ? (
            <Ionicons name="lock-closed" size={14} color={theme.textSecondary} />
          ) : null}
          <ThemedText type="heading" numberOfLines={1} style={styles.topBarTitle}>
            {community?.name ?? 'Kuo'}
          </ThemedText>
        </View>
        <View style={styles.topBarIcons}>
          <Pressable onPress={() => router.push(`/kuo-chat/${id}`)} hitSlop={8}>
            <Ionicons name="chatbubbles-outline" size={22} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/compose', params: { communityId: id, communityName: community?.name ?? '' } })
            }
            hitSlop={8}>
            <Ionicons name="create-outline" size={22} color={theme.text} />
          </Pressable>
          {community?.joined_by_me ? (
            <Pressable onPress={handleInvite} hitSlop={8}>
              <Ionicons name="person-add-outline" size={22} color={theme.text} />
            </Pressable>
          ) : null}
          {community?.my_role && CAN_MANAGE_ROLES.has(community.my_role) ? (
            <Pressable onPress={() => router.push(`/edit-community?id=${id}`)} hitSlop={8}>
              <Ionicons name="settings-outline" size={22} color={theme.text} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {isLoadingCommunity ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : !community ? (
        <View style={styles.emptyState}>
          <Ionicons name="lock-closed-outline" size={28} color={theme.textSecondary} />
          <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            This Kuo is private, or doesn&apos;t exist. You&apos;ll need an invite link to join it.
          </ThemedText>
        </View>
      ) : (
        <FlatList
          style={styles.flatList}
          data={visiblePosts}
          keyExtractor={(post) => post.id}
          ListHeaderComponent={
            <View>
              {community.banner_url ? (
                <Image source={{ uri: community.banner_url }} style={styles.bannerImage} contentFit="cover" />
              ) : null}
              <View style={styles.header}>
                <View style={styles.avatarWrap}>
                  <Avatar url={community.avatar_url} label={initial} size={64} />
                </View>
                <ThemedText type="subtitle">{community.name}</ThemedText>
                {community.description ? (
                  <ThemedText type="default" themeColor="textSecondary" style={styles.description}>
                    {community.description}
                  </ThemedText>
                ) : null}
                <View style={styles.metaRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {community.member_count} {community.member_count === 1 ? 'member' : 'members'}
                  </ThemedText>
                  {categoryMeta ? (
                    <View style={[styles.categoryChip, { backgroundColor: theme.surfaceSelected }]}>
                      <Ionicons name={categoryMeta.icon} size={11} color={theme.textSecondary} />
                      <ThemedText type="small" themeColor="textSecondary">
                        {categoryMeta.label}
                      </ThemedText>
                    </View>
                  ) : null}
                </View>

                <Pressable
                  onPress={handleToggleJoin}
                  style={[
                    styles.joinButton,
                    {
                      backgroundColor: community.joined_by_me ? theme.surfaceSelected : theme.accent,
                      borderColor: community.joined_by_me ? theme.border : theme.accent,
                    },
                  ]}>
                  <ThemedText
                    type="smallBold"
                    style={{ color: community.joined_by_me ? theme.text : theme.accentText }}>
                    {community.joined_by_me ? 'Joined' : 'Join Kuo'}
                  </ThemedText>
                </Pressable>
              </View>
            </View>
          }
          ListEmptyComponent={
            isLoading ? (
              <View style={styles.listContent}>
                <SkeletonCard />
              </View>
            ) : (
              <View style={styles.emptyState}>
                <ThemedText type="default" themeColor="textSecondary">
                  {error ? error : 'No Kasa here yet.'}
                </ThemedText>
              </View>
            )
          }
          contentContainerStyle={styles.listContent}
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
    paddingVertical: Spacing.two,
    gap: Spacing.three,
  },
  topBarTitle: {
    flexShrink: 1,
    textAlign: 'center',
  },
  topBarTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  topBarIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  loading: {
    marginTop: Spacing.six,
  },
  flatList: {
    flex: 1,
  },
  bannerImage: {
    width: '100%',
    height: 140,
  },
  header: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
  },
  avatarWrap: {
    marginBottom: Spacing.two,
  },
  description: {
    textAlign: 'center',
    paddingTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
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
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.two,
    marginTop: Spacing.three,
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
});
