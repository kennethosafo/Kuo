import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useProfileSearch } from '@/hooks/use-profile-search';
import { useTheme } from '@/hooks/use-theme';
import { getOrCreateDm } from '@/lib/messages';
import { safeBack } from '@/lib/navigation';
import type { ProfileSearchResult } from '@/types/database';

export default function NewMessageScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const { results, isLoading, error } = useProfileSearch(query);
  const [openingId, setOpeningId] = useState<string | null>(null);

  async function handleSelect(person: ProfileSearchResult) {
    if (openingId) return;
    setOpeningId(person.id);

    const { data: conversationId, error } = await getOrCreateDm(person.id);

    setOpeningId(null);
    if (error || !conversationId) return;

    router.push({
      pathname: '/message/[conversationId]',
      params: {
        conversationId,
        otherUserId: person.id,
        otherUserName: person.full_name,
        otherUserAvatarUrl: person.avatar_url ?? '',
      },
    });
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/messages')} hitSlop={8}>
          <Ionicons name="close" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">New message</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      <View style={styles.searchBarWrap}>
        <View style={[styles.searchBar, { backgroundColor: theme.surface }]}>
          <Ionicons name="search" size={18} color={theme.textSecondary} />
          <TextInput
            placeholder="Search by name"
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

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(person) => person.id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary">
                {error
                  ? 'Search failed — check your connection and try again.'
                  : query.trim()
                    ? 'No one found'
                    : 'Search for someone by name to start a conversation'}
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => handleSelect(item)} disabled={!!openingId} style={styles.row}>
              <Avatar url={item.avatar_url} label={item.full_name.charAt(0).toUpperCase()} size={44} />
              <View style={styles.rowText}>
                <ThemedText type="smallBold">{item.full_name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {item.year_level} · {item.school}
                </ThemedText>
              </View>
              {openingId === item.id ? <ActivityIndicator color={theme.accent} size="small" /> : null}
            </Pressable>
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
    paddingTop: Spacing.two,
    paddingBottom: Spacing.six,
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
    gap: 1,
  },
});
