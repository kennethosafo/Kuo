import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PostCard } from '@/components/post-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useSavedPosts } from '@/hooks/use-saved-posts';
import { useTheme } from '@/hooks/use-theme';
import { safeBack } from '@/lib/navigation';
import { showPostMenu } from '@/lib/post-menu';
import type { FeedPost } from '@/types/database';

export default function SavedScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { posts, isLoading, toggleLike, toggleBookmark, toggleMute, deletePost, submitPollVote, recordShare } =
    useSavedPosts();

  function handleMenuPress(post: FeedPost) {
    showPostMenu(post, {
      onDelete: () => deletePost(post.id),
      onToggleMute: () => toggleMute(post.id),
      onEdit: () => router.push({ pathname: '/compose', params: { postId: post.id } }),
    });
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/profile')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Saved</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(post) => post.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary">
                Kasa you save will show up here.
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
  },
});
