import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useDmMessageSearch, useKuoMessageSearch } from '@/hooks/use-message-search';
import { useTheme } from '@/hooks/use-theme';
import { formatRelativeTime } from '@/lib/format-time';
import { safeBack } from '@/lib/navigation';

type Scope = 'kuo' | 'dms';

// One shared search screen for both "message search" scopes (Kuo chat
// / DMs) — same underlying full-text-search mechanism as the Kasa
// search in Discovery (see 0040_search.sql), just a different table.
// Global Kasa search already has its own established home in
// Discovery, so this one covers the two scopes that are naturally
// entered from WITHIN a specific context (a Kuo you're already in, or
// your own DM inbox) rather than duplicating Discovery's UI here too.
export default function SearchMessagesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { communityId, communityName } = useLocalSearchParams<{ communityId?: string; communityName?: string }>();
  const [scope, setScope] = useState<Scope>(communityId ? 'kuo' : 'dms');
  const [query, setQuery] = useState('');

  const kuoSearch = useKuoMessageSearch(communityId ?? '', scope === 'kuo' ? query : '');
  const dmSearch = useDmMessageSearch(scope === 'dms' ? query : '');

  const isLoading = scope === 'kuo' ? kuoSearch.isLoading : dmSearch.isLoading;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Search messages</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      <View style={styles.searchBarWrap}>
        <View style={[styles.searchBar, { backgroundColor: theme.surface }]}>
          <Ionicons name="search" size={18} color={theme.textSecondary} />
          <TextInput
            placeholder={scope === 'kuo' ? `Search ${communityName || 'this Kuo'}` : 'Search your DMs'}
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.text }]}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoFocus
            returnKeyType="search"
          />
        </View>
      </View>

      {communityId ? (
        <View style={[styles.tabRow, { borderBottomColor: theme.border }]}>
          {(['kuo', 'dms'] as const).map((value) => {
            const selected = scope === value;
            return (
              <Pressable
                key={value}
                onPress={() => setScope(value)}
                style={[styles.tabButton, selected && { borderBottomColor: theme.accent }]}>
                <ThemedText type="smallBold" themeColor={selected ? 'text' : 'textSecondary'}>
                  {value === 'kuo' ? 'This Kuo' : 'My DMs'}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : scope === 'kuo' ? (
        <FlatList
          data={kuoSearch.results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary">
                {kuoSearch.error
                  ? 'Search failed — check your connection and try again.'
                  : query.trim()
                    ? 'No messages found'
                    : 'Search this Kuo’s messages'}
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/kuo-chat/${communityId}`)}
              style={styles.row}>
              <Avatar
                url={item.sender_avatar_url}
                label={(item.sender_display_name ?? 'S').charAt(0).toUpperCase()}
                size={40}
              />
              <View style={styles.rowText}>
                <View style={styles.rowTop}>
                  <ThemedText type="smallBold">{item.sender_display_name ?? 'Someone'}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatRelativeTime(item.created_at)}
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                  {item.content ?? 'Voice note'}
                </ThemedText>
              </View>
            </Pressable>
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
        />
      ) : (
        <FlatList
          data={dmSearch.results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary">
                {dmSearch.error
                  ? 'Search failed — check your connection and try again.'
                  : query.trim()
                    ? 'No messages found'
                    : 'Search your direct messages'}
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/message/[conversationId]',
                  params: {
                    conversationId: item.conversation_id,
                    otherUserId: item.otherUserId ?? '',
                    otherUserName: item.otherUserName,
                  },
                })
              }
              style={styles.row}>
              <Avatar url={item.otherUserAvatarUrl} label={item.otherUserName.charAt(0).toUpperCase()} size={40} />
              <View style={styles.rowText}>
                <View style={styles.rowTop}>
                  <ThemedText type="smallBold">{item.otherUserName}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatRelativeTime(item.created_at)}
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                  {item.content ?? 'Voice note'}
                </ThemedText>
              </View>
            </Pressable>
          )}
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
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.three,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  loading: {
    marginTop: Spacing.six,
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.six,
    flexGrow: 1,
  },
  emptyState: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.six,
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
