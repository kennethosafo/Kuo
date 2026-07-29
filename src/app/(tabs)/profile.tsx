import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { FlatList, Pressable, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { OfficialBadge } from '@/components/official-badge';
import { PostGridTile, postGridStyles } from '@/components/post-grid-tile';
import { GridRowSkeleton, ListRowSkeleton, ProfileHeaderSkeleton } from '@/components/skeletons';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { showActionSheet } from '@/components/ui/action-sheet';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useThemeMode } from '@/contexts/theme-context';
import { useCommunities } from '@/hooks/use-communities';
import { useConnections } from '@/hooks/use-connections';
import { useMyPosts } from '@/hooks/use-my-posts';
import { useProfileStats } from '@/hooks/use-profile-stats';
import { useSavedPosts } from '@/hooks/use-saved-posts';
import { useTheme } from '@/hooks/use-theme';
import { formatQaLinkShareText } from '@/lib/share-text';
import type { CommunityWithMembership } from '@/types/database';

type ProfileTab = 'posts' | 'communities' | 'saved';

function joinedLabel(createdAt?: string) {
  if (!createdAt) return '';
  const date = new Date(createdAt);
  return `Joined ${date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
}

// Kuo rows are wide (name + member count), unlike the post grid's
// square photo/text tiles — rendered by a separate single-column
// FlatList rather than forced into the 3-column grid.
function CommunityRow({ community, onPress }: { community: CommunityWithMembership; onPress: () => void }) {
  const theme = useTheme();
  const initial = community.name.charAt(0).toUpperCase();

  return (
    <Pressable onPress={onPress} style={[styles.communityRow, { backgroundColor: theme.surface }]}>
      <Avatar url={community.avatar_url} label={initial} size={44} />
      <View style={styles.communityRowBody}>
        <View style={styles.communityRowNameRow}>
          {community.visibility === 'private' ? (
            <Ionicons name="lock-closed" size={12} color={theme.textSecondary} />
          ) : null}
          <ThemedText type="smallBold" numberOfLines={1}>
            {community.name}
          </ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {community.member_count} {community.member_count === 1 ? 'member' : 'members'}
        </ThemedText>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
    </Pressable>
  );
}

// Utility entries (Q&A inbox, GPA, timetable) as Instagram-highlights-
// style icon bubbles: compact, scannable, and future tools slot in
// without ever re-creating the wall-of-buttons problem (reported live
// 2026-07-29 — five stacked full-width buttons read as a settings
// page, not a profile).
function QuickAction({
  icon,
  label,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} style={styles.quickAction} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[styles.quickActionBubble, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Ionicons name={icon} size={22} color={theme.accent} />
      </View>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export default function ProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, signOut } = useAuth();
  const { preference, setPreference } = useThemeMode();
  const { postCount, likesReceived, isLoading: statsLoading, error: statsError } = useProfileStats();
  const { posts: myPosts, isLoading: myPostsLoading, error: myPostsError } = useMyPosts();
  const { posts: savedPosts, isLoading: savedPostsLoading, error: savedPostsError } = useSavedPosts();
  const { communities, isLoading: communitiesLoading, error: communitiesError } = useCommunities();
  const { accepted: connections, incomingRequests, error: connectionsError } = useConnections();
  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');

  const initial = (profile?.full_name ?? 'S').charAt(0).toUpperCase();
  const myCommunities = communities.filter((community) => community.joined_by_me);

  function openMenu() {
    showActionSheet({
      title: 'Settings',
      options: [
        {
          label: preference === 'light' ? '✓ Light mode' : 'Light mode',
          onPress: () => setPreference('light'),
        },
        {
          label: preference === 'dark' ? '✓ Dark mode' : 'Dark mode',
          onPress: () => setPreference('dark'),
        },
        {
          label: preference === 'system' ? '✓ System (follow device)' : 'System (follow device)',
          onPress: () => setPreference('system'),
        },
        { label: 'Safety', onPress: () => router.push('/safety') },
        { label: 'Log out', destructive: true, onPress: signOut },
      ],
    });
  }

  const tileData = activeTab === 'saved' ? savedPosts : myPosts;
  const tileError = activeTab === 'saved' ? savedPostsError : myPostsError;
  const tileLoading = activeTab === 'saved' ? savedPostsLoading : myPostsLoading;

  // Shared by both FlatLists below (post grid and Kuo list) — only one
  // ever mounts at a time, so reusing the same element across the two
  // branches is safe, no reconciliation conflict.
  const header = (
    <>
      <View style={[styles.cover, { backgroundColor: theme.surfaceSelected }]}>
        {profile?.cover_url ? (
          <Image source={{ uri: profile.cover_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : null}
        <Pressable
          onPress={openMenu}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Profile options"
          style={[styles.menuButton, { top: insets.top + Spacing.two }]}>
          <Ionicons name="ellipsis-horizontal" size={20} color="#ffffff" />
        </Pressable>
      </View>

      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <View style={styles.content}>
          <View style={[styles.avatarBorder, { borderColor: theme.background, backgroundColor: theme.background }]}>
            <Avatar url={profile?.avatar_url} label={initial} size={84} />
          </View>

          <View style={styles.nameRow}>
            <ThemedText type="subtitle">{profile?.full_name}</ThemedText>
            {profile?.is_official ? <OfficialBadge size={18} /> : null}
          </View>

          <ThemedText type="smallBold" themeColor="accentStrong">
            {[(profile?.show_year_level ?? true) ? profile?.year_level : null, profile?.school]
              .filter(Boolean)
              .join(' · ')}
          </ThemedText>

          {profile?.bio ? <ThemedText type="defaultBold">{profile.bio}</ThemedText> : null}

          <View style={styles.joinedRow}>
            <Ionicons name="calendar-outline" size={14} color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary">
              {joinedLabel(profile?.created_at)}
            </ThemedText>
          </View>

          <View style={styles.statsRow}>
            <ThemedText type="default">
              <ThemedText type="smallBold">{statsError ? '—' : postCount}</ThemedText>{' '}
              <ThemedText type="small" themeColor="textSecondary">
                Kasa
              </ThemedText>
            </ThemedText>
            <ThemedText type="default">
              <ThemedText type="smallBold">{statsError ? '—' : likesReceived}</ThemedText>{' '}
              <ThemedText type="small" themeColor="textSecondary">
                Likes
              </ThemedText>
            </ThemedText>
            <Pressable onPress={() => router.push('/connections')} style={styles.connectionsStat}>
              <ThemedText type="default">
                <ThemedText type="smallBold">{connectionsError ? '—' : connections.length}</ThemedText>{' '}
                <ThemedText type="small" themeColor="textSecondary">
                  Connections
                </ThemedText>
              </ThemedText>
              {incomingRequests.length > 0 ? (
                <View style={[styles.connectionsBadge, { backgroundColor: theme.accent }]}>
                  <ThemedText type="small" style={{ color: theme.accentText, fontSize: 10, fontWeight: '700' }}>
                    {incomingRequests.length}
                  </ThemedText>
                </View>
              ) : null}
            </Pressable>
          </View>

          <View style={styles.actionRow}>
            <View style={styles.actionRowItem}>
              <Button label="Edit profile" variant="secondary" compact onPress={() => router.push('/edit-profile')} />
            </View>
            <View style={styles.actionRowItem}>
              <Button
                label="Share Q&A link"
                compact
                onPress={() => {
                  if (!profile) return;
                  showActionSheet({
                    title: 'Share your Q&A link',
                    options: [
                      {
                        label: 'Send to a Kuo DM',
                        onPress: () => router.push({ pathname: '/share-to-dm', params: { qaUserId: profile.id } }),
                      },
                      {
                        label: 'Send to a Kuo',
                        onPress: () => router.push({ pathname: '/share-to-kuo', params: { qaUserId: profile.id } }),
                      },
                      {
                        label: 'Share via…',
                        onPress: () => Share.share({ message: formatQaLinkShareText(profile.id, profile.full_name) }),
                      },
                    ],
                  });
                }}
              />
            </View>
          </View>

          <View style={styles.quickActionsRow}>
            <QuickAction icon="chatbubble-ellipses-outline" label="Q&A inbox" onPress={() => router.push('/qa-inbox')} />
            <QuickAction icon="calculator-outline" label="GPA" onPress={() => router.push('/gpa')} />
            <QuickAction icon="calendar-outline" label="Timetable" onPress={() => router.push('/timetable')} />
          </View>
        </View>

        <View style={[styles.tabRow, { borderBottomColor: theme.border }]}>
          {(
            [
              { key: 'posts', label: 'Kasa' },
              { key: 'communities', label: 'Kuo' },
              { key: 'saved', label: 'Saved' },
            ] as { key: ProfileTab; label: string }[]
          ).map((tab) => {
            const selected = tab.key === activeTab;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setActiveTab(tab.key)}
                style={[styles.tabButton, selected && { borderBottomColor: theme.accent }]}>
                <ThemedText type="smallBold" themeColor={selected ? 'text' : 'textSecondary'}>
                  {tab.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>
    </>
  );

  // The header depends on the auth profile plus the stats fetch —
  // until both are in, a skeleton header reads better than a
  // half-populated one.
  const headerContent = !profile || statsLoading ? <ProfileHeaderSkeleton /> : header;

  if (activeTab === 'communities') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={[]}>
        <FlatList
          key="list"
          data={myCommunities}
          keyExtractor={(community) => community.id}
          contentContainerStyle={styles.gridContent}
          ListHeaderComponent={headerContent}
          ListEmptyComponent={
            communitiesLoading ? (
              <View style={styles.listSkeleton}>
                <ListRowSkeleton avatarSize={44} />
                <ListRowSkeleton avatarSize={44} />
                <ListRowSkeleton avatarSize={44} />
              </View>
            ) : (
              <View style={styles.emptyGrid}>
                <ThemedText type="default" themeColor="textSecondary">
                  {communitiesError ? 'Couldn’t load your Kuo.' : 'Kuo you join will show up here'}
                </ThemedText>
              </View>
            )
          }
          renderItem={({ item }) => (
            <CommunityRow community={item} onPress={() => router.push(`/community/${item.id}`)} />
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={[]}>
      <FlatList
        key="grid"
        data={tileData}
        keyExtractor={(post) => post.id}
        numColumns={3}
        columnWrapperStyle={postGridStyles.row}
        contentContainerStyle={styles.gridContent}
        ListHeaderComponent={headerContent}
        ListEmptyComponent={
          tileLoading ? (
            <View style={styles.gridSkeleton}>
              <GridRowSkeleton />
              <GridRowSkeleton />
              <GridRowSkeleton />
            </View>
          ) : (
            <View style={styles.emptyGrid}>
              <ThemedText type="default" themeColor="textSecondary">
                {tileError
                  ? 'Couldn’t load your Kasa.'
                  : activeTab === 'saved'
                    ? 'No saved Kasa yet'
                    : 'No Kasa yet'}
              </ThemedText>
            </View>
          )
        }
        renderItem={({ item }) => <PostGridTile post={item} onPress={() => router.push(`/post/${item.id}`)} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  cover: {
    height: 220,
    // gridContent's paddingHorizontal applies to the whole FlatList
    // content, including this header — cancel it out here specifically
    // so the cover is the one piece that spans true full width, without
    // touching the padding the rest of the header/grid still needs.
    marginHorizontal: -Spacing.four,
    overflow: 'hidden',
    position: 'relative',
  },
  menuButton: {
    position: 'absolute',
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
  connectionsStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  connectionsBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabRow: {
    flexDirection: 'row',
    marginTop: Spacing.four,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  actionRowItem: {
    flex: 1,
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: Spacing.four,
    marginTop: Spacing.three,
    paddingHorizontal: Spacing.one,
  },
  quickAction: {
    alignItems: 'center',
    gap: 4,
    width: 64,
  },
  quickActionBubble: {
    width: 56,
    height: 56,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.three,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  gridContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.six,
  },
  emptyGrid: {
    paddingTop: Spacing.four,
    alignItems: 'center',
  },
  gridSkeleton: {
    gap: 2,
  },
  listSkeleton: {
    paddingTop: Spacing.two,
  },
  communityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.large,
    padding: Spacing.three,
  },
  communityRowBody: {
    flex: 1,
    gap: 2,
  },
  communityRowNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
