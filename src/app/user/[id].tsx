import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ConnectButton } from '@/components/connect-button';
import { OfficialBadge } from '@/components/official-badge';
import { PostGridTile, postGridStyles } from '@/components/post-grid-tile';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { showPrompt } from '@/components/ui/prompt';
import { showToast } from '@/components/ui/toast';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useConnectionStatus } from '@/hooks/use-connection-status';
import { useTheme } from '@/hooks/use-theme';
import { useMutedPhrases } from '@/hooks/use-muted-phrases';
import { useUserPosts } from '@/hooks/use-user-posts';
import { blockUser } from '@/lib/blocks';
import { getOrCreateDm } from '@/lib/messages';
import { filterMutedPosts } from '@/lib/muted-phrases';
import { safeBack } from '@/lib/navigation';
import { reportUser } from '@/lib/reports';
import { supabase } from '@/lib/supabase';
import type { ProfileView } from '@/types/database';

const REPORT_REASONS = ['Spam', 'Harassment', 'Impersonation', 'Other'];

function joinedLabel(createdAt?: string) {
  if (!createdAt) return '';
  const date = new Date(createdAt);
  return `Joined ${date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
}

export default function UserProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isSelf = id === session?.user.id;

  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMessaging, setIsMessaging] = useState(false);

  const { status, isMutating, connect, accept, decline, cancelOrRemove } = useConnectionStatus(id);
  const { posts, isLoading: isLoadingPosts, error: postsError } = useUserPosts(id);
  const { phrases: mutedPhrases } = useMutedPhrases();
  // Filtered for display only — the Kasa/Likes stats above still
  // reflect this person's real totals, same as blocking/hidden-
  // categories only ever affect what's shown, never a count.
  const visiblePosts = useMemo(
    () => filterMutedPosts(posts, mutedPhrases.map((p) => p.phrase)),
    [posts, mutedPhrases]
  );

  useFocusEffect(
    useCallback(() => {
      supabase
        .from('profile_view')
        .select('*')
        .eq('id', id)
        .maybeSingle()
        .then(({ data }) => {
          setProfile(data);
          setIsLoading(false);
        });
    }, [id])
  );

  async function handleBlock() {
    if (!profile) return;
    const { error } = await blockUser(profile.id);
    showToast(
      error
        ? { message: 'Could not block this account, please try again.', tone: 'danger' }
        : { message: `Blocked ${profile.full_name}.` }
    );
    if (!error) safeBack('/(tabs)/search');
  }

  function handleReport(reason: string) {
    if (!profile) return;
    reportUser(profile.id, reason).then(({ error }) => {
      showToast(
        error
          ? { message: 'Could not submit your report, please try again.', tone: 'danger' }
          : { message: "Reported — we'll take a look." }
      );
    });
  }

  function handleMenuPress() {
    if (!profile) return;
    showActionSheet({
      title: `${profile.full_name}`,
      options: [
        {
          label: 'Report',
          onPress: () =>
            showActionSheet({
              title: 'Report account',
              message: 'Why are you reporting this account?',
              options: REPORT_REASONS.map((reason) => ({
                label: reason,
                onPress: () =>
                  reason === 'Other'
                    ? showPrompt({
                        title: 'Tell us more',
                        placeholder: "What's the issue?",
                        submitLabel: 'Report',
                        onSubmit: handleReport,
                      })
                    : handleReport(reason),
              })),
            }),
        },
        {
          label: 'Block this person',
          destructive: true,
          onPress: () =>
            showActionSheet({
              title: `Block ${profile.full_name}?`,
              message: 'They won’t be able to see your Kasa, message you, or find you in search.',
              options: [{ label: 'Block', destructive: true, onPress: handleBlock }],
            }),
        },
      ],
    });
  }

  async function handleMessage() {
    if (isMessaging || !profile) return;
    setIsMessaging(true);
    const { data: conversationId, error } = await getOrCreateDm(profile.id);
    setIsMessaging(false);
    if (error || !conversationId) return;

    router.push({
      pathname: '/message/[conversationId]',
      params: {
        conversationId,
        otherUserId: profile.id,
        otherUserName: profile.full_name,
        otherUserAvatarUrl: profile.avatar_url ?? '',
      },
    });
  }

  const initial = profile?.full_name.charAt(0).toUpperCase() ?? '?';
  const likesReceived = posts.reduce((sum, post) => sum + post.like_count, 0);

  const header = profile ? (
    <>
      <View style={[styles.cover, { backgroundColor: theme.surfaceSelected }]}>
        {profile.cover_url ? (
          <Image source={{ uri: profile.cover_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : null}
        <Pressable
          onPress={() => safeBack('/(tabs)/search')}
          hitSlop={8}
          style={[styles.backButton, { top: insets.top + Spacing.two }]}>
          <Ionicons name="chevron-back" size={22} color="#ffffff" />
        </Pressable>
        {!isSelf ? (
          <Pressable
            onPress={handleMenuPress}
            hitSlop={8}
            style={[styles.menuButton, { top: insets.top + Spacing.two }]}>
            <Ionicons name="ellipsis-horizontal" size={20} color="#ffffff" />
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <View style={styles.content}>
          <View style={[styles.avatarBorder, { borderColor: theme.background, backgroundColor: theme.background }]}>
            <Avatar url={profile.avatar_url} label={initial} size={84} />
          </View>

          <View style={styles.nameRow}>
            <ThemedText type="subtitle">{profile.full_name}</ThemedText>
            {profile.is_official ? <OfficialBadge size={18} /> : null}
          </View>

          <ThemedText type="smallBold" themeColor="accentStrong">
            {[profile.year_level, profile.school].filter(Boolean).join(' · ')}
          </ThemedText>

          {profile.bio ? <ThemedText type="defaultBold">{profile.bio}</ThemedText> : null}

          <View style={styles.joinedRow}>
            <Ionicons name="calendar-outline" size={14} color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary">
              {joinedLabel(profile.created_at)}
            </ThemedText>
          </View>

          <View style={styles.statsRow}>
            <ThemedText type="default">
              <ThemedText type="smallBold">{posts.length}</ThemedText>{' '}
              <ThemedText type="small" themeColor="textSecondary">
                Kasa
              </ThemedText>
            </ThemedText>
            <ThemedText type="default">
              <ThemedText type="smallBold">{likesReceived}</ThemedText>{' '}
              <ThemedText type="small" themeColor="textSecondary">
                Likes
              </ThemedText>
            </ThemedText>
          </View>

          {!isSelf ? (
            <View style={styles.actions}>
              <ConnectButton
                status={status}
                isMutating={isMutating}
                onConnect={connect}
                onAccept={accept}
                onDecline={decline}
                onCancelOrRemove={cancelOrRemove}
              />
              <Pressable
                onPress={handleMessage}
                disabled={isMessaging}
                style={[styles.messageButton, { borderColor: theme.border }]}>
                {isMessaging ? (
                  <ActivityIndicator size="small" color={theme.text} />
                ) : (
                  <>
                    <Ionicons name="chatbubble-outline" size={16} color={theme.text} />
                    <ThemedText type="smallBold">Message</ThemedText>
                  </>
                )}
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={[styles.tabRow, { borderBottomColor: theme.border }]}>
          <View style={[styles.tabButton, { borderBottomColor: theme.accent }]}>
            <ThemedText type="smallBold">Kasa</ThemedText>
          </View>
        </View>
      </View>
    </>
  ) : null;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={[]}>
      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={[styles.loading, { marginTop: insets.top + Spacing.six }]} />
      ) : !profile ? (
        <View style={styles.emptyState}>
          <Pressable
            onPress={() => safeBack('/(tabs)/search')}
            hitSlop={8}
            style={[styles.emptyBack, { top: insets.top + Spacing.two }]}>
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Ionicons name="person-circle-outline" size={28} color={theme.textSecondary} />
          <ThemedText type="default" themeColor="textSecondary">
            This person could not be found.
          </ThemedText>
        </View>
      ) : (
        <FlatList
          data={visiblePosts}
          keyExtractor={(post) => post.id}
          numColumns={3}
          columnWrapperStyle={postGridStyles.row}
          contentContainerStyle={styles.gridContent}
          ListHeaderComponent={header}
          ListEmptyComponent={
            isLoadingPosts ? null : (
              <View style={styles.emptyGrid}>
                <ThemedText type="default" themeColor="textSecondary">
                  {postsError ? 'Couldn’t load Kasa.' : 'No Kasa yet'}
                </ThemedText>
              </View>
            )
          }
          renderItem={({ item }) => <PostGridTile post={item} onPress={() => router.push(`/post/${item.id}`)} />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  loading: {
    marginTop: Spacing.six,
  },
  cover: {
    height: 180,
    // gridContent's paddingHorizontal applies to the whole FlatList
    // content, including this header — cancel it out here so the
    // cover spans true full width instead of being squeezed in by it
    // (same fix as the owner's own Profile tab).
    marginHorizontal: -Spacing.four,
    overflow: 'hidden',
    position: 'relative',
  },
  backButton: {
    position: 'absolute',
    top: Spacing.three,
    left: Spacing.three,
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButton: {
    position: 'absolute',
    top: Spacing.three,
    right: Spacing.three,
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -28,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    gap: Spacing.two,
  },
  avatarBorder: {
    width: 90,
    height: 90,
    borderRadius: Radius.pill,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -Spacing.six,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  joinedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.four,
    marginTop: Spacing.one,
  },
  actions: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  messageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingVertical: Spacing.three,
  },
  tabRow: {
    flexDirection: 'row',
    marginTop: Spacing.four,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.three,
    borderBottomWidth: 2,
  },
  gridContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.six,
  },
  emptyGrid: {
    paddingTop: Spacing.four,
    alignItems: 'center',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
    gap: Spacing.two,
  },
  emptyBack: {
    position: 'absolute',
    top: Spacing.three,
    left: Spacing.three,
  },
});
