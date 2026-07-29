import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useProfileSearch } from '@/hooks/use-profile-search';
import { useTheme } from '@/hooks/use-theme';
import { createGroupRequest, getOrCreateDm } from '@/lib/messages';
import { safeBack } from '@/lib/navigation';
import type { ProfileSearchResult } from '@/types/database';

// 20 total participants minus the creator — mirrors the cap in
// create_group_conversation (0102) so the client never offers a
// selection the RPC would reject.
const MAX_GROUP_SELECTION = 19;

// Mirrors the view's group_title fallback (0102): first names of up to
// 3 members, then "+N more". Only used to seed the thread header until
// the inbox refetch supplies the server-computed title.
function fallbackGroupTitle(members: ProfileSearchResult[]): string {
  const names = members.map((member) => member.full_name.split(' ')[0]).sort();
  const shown = names.slice(0, 3).join(', ');
  return names.length > 3 ? `${shown} +${names.length - 3} more` : shown;
}

export default function NewMessageScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const { results, isLoading, error } = useProfileSearch(query);
  const [selected, setSelected] = useState<ProfileSearchResult[]>([]);
  const [groupName, setGroupName] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const selectedIds = new Set(selected.map((person) => person.id));
  const isGroupMode = selected.length >= 2;

  function handleToggle(person: ProfileSearchResult) {
    setActionError(null);
    setSelected((current) => {
      if (current.some((member) => member.id === person.id)) {
        return current.filter((member) => member.id !== person.id);
      }
      if (current.length >= MAX_GROUP_SELECTION) return current;
      return [...current, person];
    });
  }

  // The exact pre-group flow: one tap on one person opens (or finds)
  // the 1:1 conversation and routes straight into it.
  async function handleOpenDm(person: ProfileSearchResult) {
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

  async function handleCreateGroup() {
    if (isCreatingGroup) return;
    setIsCreatingGroup(true);
    setActionError(null);

    const trimmedName = groupName.trim();
    const { data: conversationId, error } = await createGroupRequest(
      trimmedName,
      selected.map((person) => person.id)
    );

    setIsCreatingGroup(false);
    if (error || !conversationId) {
      setActionError(error?.message ?? 'Couldn’t create the group — try again.');
      return;
    }

    router.push({
      pathname: '/message/[conversationId]',
      params: {
        conversationId,
        isGroup: '1',
        groupTitle: trimmedName || fallbackGroupTitle(selected),
        memberCount: String(selected.length + 1),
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

      {selected.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsRow}
          contentContainerStyle={styles.chipsContent}
          keyboardShouldPersistTaps="handled">
          {selected.map((person) => (
            <Pressable
              key={person.id}
              onPress={() => handleToggle(person)}
              style={[styles.chip, { backgroundColor: theme.surfaceSelected }]}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${person.full_name}`}>
              <ThemedText type="small" numberOfLines={1}>
                {person.full_name.split(' ')[0]}
              </ThemedText>
              <Ionicons name="close" size={14} color={theme.textSecondary} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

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
          renderItem={({ item }) => {
            const isSelected = selectedIds.has(item.id);
            return (
              <Pressable onPress={() => handleToggle(item)} disabled={!!openingId} style={styles.row}>
                <Avatar url={item.avatar_url} label={item.full_name.charAt(0).toUpperCase()} size={44} />
                <View style={styles.rowText}>
                  <ThemedText type="smallBold">{item.full_name}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {item.year_level} · {item.school}
                  </ThemedText>
                </View>
                {openingId === item.id ? (
                  <ActivityIndicator color={theme.accent} size="small" />
                ) : isSelected ? (
                  <Ionicons name="checkmark-circle" size={22} color={theme.accent} />
                ) : (
                  <Ionicons name="ellipse-outline" size={22} color={theme.textSecondary} />
                )}
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.three }} />}
        />
      )}

      {selected.length > 0 ? (
        <View style={[styles.actionBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {isGroupMode ? (
            <View style={[styles.groupNameInput, { backgroundColor: theme.background }]}>
              <TextInput
                placeholder="Group name (optional)"
                placeholderTextColor={theme.textSecondary}
                style={[styles.searchInput, { color: theme.text }]}
                value={groupName}
                onChangeText={setGroupName}
                maxLength={60}
                returnKeyType="done"
              />
            </View>
          ) : null}
          {actionError ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {actionError}
            </ThemedText>
          ) : null}
          <Pressable
            onPress={() => (isGroupMode ? handleCreateGroup() : handleOpenDm(selected[0]))}
            disabled={isCreatingGroup || !!openingId}
            style={[styles.actionButton, { backgroundColor: theme.accent, opacity: isCreatingGroup || openingId ? 0.6 : 1 }]}
            accessibilityRole="button">
            {isCreatingGroup ? (
              <ActivityIndicator color={theme.accentText} size="small" />
            ) : (
              <ThemedText type="smallBold" style={{ color: theme.accentText }}>
                {isGroupMode ? `Create group (${selected.length + 1})` : `Message ${selected[0].full_name.split(' ')[0]}`}
              </ThemedText>
            )}
          </Pressable>
        </View>
      ) : null}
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
  chipsRow: {
    flexGrow: 0,
    marginBottom: Spacing.two,
  },
  chipsContent: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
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
  actionBar: {
    margin: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  groupNameInput: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  actionButton: {
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
  },
});
