import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { getOrCreateDm } from '@/lib/messages';
import { safeBack } from '@/lib/navigation';
import { fetchPostLikers } from '@/lib/post-likers';
import type { Database } from '@/types/database';

type Liker = Database['public']['Functions']['get_post_likers']['Returns'][number];

export default function PostLikersScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useAuth();
  const { postId } = useLocalSearchParams<{ postId: string }>();

  const [likers, setLikers] = useState<Liker[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    fetchPostLikers(postId).then(({ data }) => {
      if (isMounted) {
        setLikers(data ?? []);
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [postId]);

  async function handleMessage(liker: Liker) {
    const { data: conversationId, error } = await getOrCreateDm(liker.user_id);
    if (error || !conversationId) return;

    router.push({
      pathname: '/message/[conversationId]',
      params: {
        conversationId,
        otherUserId: liker.user_id,
        otherUserName: liker.full_name,
        otherUserAvatarUrl: liker.avatar_url ?? '',
      },
    });
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Liked by</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={likers}
          keyExtractor={(liker) => liker.user_id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <ThemedText type="default" themeColor="textSecondary" style={styles.emptyState}>
              No likes yet.
            </ThemedText>
          }
          renderItem={({ item }) => {
            const isMe = item.user_id === session?.user.id;
            return (
              <Pressable
                onPress={isMe ? undefined : () => handleMessage(item)}
                style={styles.row}>
                <Avatar url={item.avatar_url} label={item.full_name.charAt(0).toUpperCase()} size={36} />
                <View style={styles.rowText}>
                  <ThemedText type="smallBold">{item.full_name}</ThemedText>
                  {item.year_level ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {item.year_level}
                    </ThemedText>
                  ) : null}
                </View>
                {!isMe ? (
                  <Ionicons name="chatbubble-outline" size={18} color={theme.textSecondary} />
                ) : null}
              </Pressable>
            );
          }}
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
    paddingTop: Spacing.two,
    paddingBottom: Spacing.six,
  },
  emptyState: {
    paddingHorizontal: Spacing.one,
    paddingTop: Spacing.six,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
});
