import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useConversations } from '@/hooks/use-conversations';
import { useTheme } from '@/hooks/use-theme';
import { sendSharedPostRequest } from '@/lib/messages';
import { safeBack } from '@/lib/navigation';
import { recordShareRequest } from '@/lib/shares';
import { supabase } from '@/lib/supabase';
import type { ConversationPreview, FeedPost } from '@/types/database';

export default function ShareToDmScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { postId } = useLocalSearchParams<{ postId: string }>();
  const { conversations, isLoading } = useConversations();

  const [post, setPost] = useState<FeedPost | null>(null);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    supabase
      .from('feed_posts')
      .select('*')
      .eq('id', postId)
      .single()
      .then(({ data }) => {
        if (isMounted) setPost(data);
      });
    return () => {
      isMounted = false;
    };
  }, [postId]);

  async function handleSend(conversation: ConversationPreview) {
    if (!post || sendingTo) return;
    setSendingTo(conversation.conversation_id);

    const { error } = await sendSharedPostRequest(conversation.conversation_id, post.id);

    setSendingTo(null);
    if (!error) {
      setSentTo(conversation.conversation_id);
      if (session) recordShareRequest(post.id, session.user.id);
      setTimeout(() => safeBack('/(tabs)/messages'), 500);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/messages')} hitSlop={8}>
          <Ionicons name="close" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Share to</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading || !post ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.conversation_id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary" style={styles.emptyText}>
                You don&apos;t have any conversations yet. Start one from a Kasa&apos;s likes or a story reply first.
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => {
            const isBusy = sendingTo === item.conversation_id;
            const isSent = sentTo === item.conversation_id;
            return (
              <Pressable onPress={() => handleSend(item)} disabled={isBusy || isSent} style={styles.row}>
                <Avatar url={item.other_user_avatar_url} label={item.other_user_name.charAt(0).toUpperCase()} size={44} />
                <ThemedText type="smallBold" style={styles.rowName}>
                  {item.other_user_name}
                </ThemedText>
                {isBusy ? (
                  <ActivityIndicator color={theme.accent} size="small" />
                ) : isSent ? (
                  <Ionicons name="checkmark-circle" size={22} color={theme.accent} />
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
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.six,
  },
  emptyText: {
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  rowName: {
    flex: 1,
  },
});
