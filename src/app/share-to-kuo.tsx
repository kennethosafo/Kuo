import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { QaShareCard } from '@/components/qa-share-card';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useCommunities } from '@/hooks/use-communities';
import { useTheme } from '@/hooks/use-theme';
import { sendKuoSharedQaRequest } from '@/lib/kuo-chat';
import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import type { CommunityWithMembership } from '@/types/database';

// Share-to-Kuo picker (0103) — the first share-to-channel flow in the
// app. Currently only Q&A cards use it (qaUserId), but the screen is
// the pattern for sharing posts/events into channels later: resolve
// the Kuo's default text channel and send.
export default function ShareToKuoScreen() {
  const theme = useTheme();
  const { qaUserId } = useLocalSearchParams<{ qaUserId: string }>();
  const { communities, isLoading } = useCommunities();

  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const myKuos = communities.filter((community) => community.joined_by_me);

  async function handleSend(community: CommunityWithMembership) {
    if (sendingTo || !qaUserId) return;
    setSendingTo(community.id);

    // The default channel (0079 auto-creates "general" on Kuo
    // creation); fall back to the first text channel if it was renamed.
    const { data: channels } = await supabase
      .from('kuo_channels_with_unread')
      .select('id, name, type')
      .eq('community_id', community.id);
    const channel =
      channels?.find((c) => c.type === 'text' && c.name === 'general') ?? channels?.find((c) => c.type === 'text');

    if (!channel) {
      setSendingTo(null);
      return;
    }

    const { error } = await sendKuoSharedQaRequest(community.id, channel.id, qaUserId);
    setSendingTo(null);
    if (!error) {
      setSentTo(community.id);
      setTimeout(() => safeBack('/(tabs)/messages'), 500);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/messages')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Share to a Kuo</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {qaUserId ? (
        <View style={styles.preview}>
          <QaShareCard profileId={qaUserId} />
        </View>
      ) : null}

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={myKuos}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary" style={styles.emptyText}>
                You haven&apos;t joined any Kuos yet. Join one first, then share here.
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => {
            const isBusy = sendingTo === item.id;
            const isSent = sentTo === item.id;
            return (
              <Pressable
                onPress={() => handleSend(item)}
                disabled={isBusy || isSent}
                accessibilityRole="button"
                accessibilityLabel={`Share to ${item.name}`}
                style={[styles.row, { backgroundColor: theme.surface }]}>
                <Avatar url={item.avatar_url} label={item.name.charAt(0).toUpperCase()} size={44} />
                <View style={styles.rowBody}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {item.name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {item.member_count} {item.member_count === 1 ? 'member' : 'members'}
                  </ThemedText>
                </View>
                {isBusy ? (
                  <ActivityIndicator color={theme.accent} size="small" />
                ) : isSent ? (
                  <Ionicons name="checkmark-circle" size={22} color={theme.accent} />
                ) : null}
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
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
  preview: {
    alignItems: 'center',
    paddingVertical: Spacing.three,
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
    borderRadius: Radius.large,
    padding: Spacing.three,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
});
