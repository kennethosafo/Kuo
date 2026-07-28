import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { Radius, Spacing } from '@/constants/theme';
import { useBlockedUsers } from '@/hooks/use-blocked-users';
import { useTheme } from '@/hooks/use-theme';
import { safeBack } from '@/lib/navigation';
import type { BlockedUser } from '@/types/database';

export default function BlockedAccountsScreen() {
  const theme = useTheme();
  const { blockedUsers, isLoading, error, unblock, refresh } = useBlockedUsers();

  function handleUnblock(user: BlockedUser) {
    showActionSheet({
      title: `Unblock ${user.blocked_full_name}?`,
      message: 'They’ll be able to see your Kasa, message you, and find you in search again.',
      options: [{ label: 'Unblock', onPress: () => unblock(user.blocked_id) }],
    });
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/safety')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Blocked accounts</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={blockedUsers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons
                name={error ? 'alert-circle-outline' : 'person-remove-outline'}
                size={28}
                color={theme.textSecondary}
              />
              <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                {error ? 'Couldn’t load blocked accounts.' : 'You haven’t blocked anyone.'}
              </ThemedText>
              {error ? (
                <Pressable onPress={() => refresh()} hitSlop={8}>
                  <ThemedText type="smallBold" themeColor="accentStrong">
                    Retry
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.row, { backgroundColor: theme.surface }]}>
              <Avatar url={item.blocked_avatar_url} label={item.blocked_full_name.charAt(0).toUpperCase()} size={44} />
              <View style={styles.rowBody}>
                <ThemedText type="smallBold" numberOfLines={1}>
                  {item.blocked_full_name}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {item.blocked_year_level ? `${item.blocked_year_level} · ${item.blocked_school}` : item.blocked_school}
                </ThemedText>
              </View>
              <Pressable
                onPress={() => handleUnblock(item)}
                style={[styles.pillButton, { backgroundColor: theme.surfaceSelected }]}>
                <ThemedText type="small" style={{ fontWeight: '700' }}>
                  Unblock
                </ThemedText>
              </Pressable>
            </View>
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
  loading: {
    marginTop: Spacing.six,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.six,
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
  pillButton: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  emptyState: {
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.six,
    alignItems: 'center',
    gap: Spacing.two,
  },
});
