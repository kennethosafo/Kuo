import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { Radius, Spacing } from '@/constants/theme';
import { useConnections } from '@/hooks/use-connections';
import { useTheme } from '@/hooks/use-theme';
import { safeBack } from '@/lib/navigation';
import type { Connection } from '@/types/database';

function ConnectionRow({
  connection,
  onPress,
  right,
}: {
  connection: Connection;
  onPress: () => void;
  right: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.row, { backgroundColor: theme.surface }]}>
      <Avatar url={connection.other_avatar_url} label={connection.other_full_name.charAt(0).toUpperCase()} size={44} />
      <View style={styles.rowBody}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {connection.other_full_name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {connection.other_year_level ? `${connection.other_year_level} · ${connection.other_school}` : connection.other_school}
        </ThemedText>
      </View>
      {right}
    </Pressable>
  );
}

export default function ConnectionsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { incomingRequests, outgoingRequests, accepted, isLoading, error, accept, decline, cancel, remove, refresh } =
    useConnections();

  function handleRemove(connection: Connection) {
    showActionSheet({
      title: `Remove ${connection.other_full_name}?`,
      options: [{ label: 'Remove connection', destructive: true, onPress: () => remove(connection) }],
    });
  }

  function handleCancel(connection: Connection) {
    showActionSheet({
      title: `Cancel request to ${connection.other_full_name}?`,
      options: [{ label: 'Cancel request', destructive: true, onPress: () => cancel(connection) }],
    });
  }

  const isEmpty = incomingRequests.length === 0 && outgoingRequests.length === 0 && accepted.length === 0;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/profile')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Connections</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : error ? (
        <View style={styles.emptyState}>
          <Ionicons name="alert-circle-outline" size={28} color={theme.textSecondary} />
          <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            Couldn’t load your connections.
          </ThemedText>
          <Pressable onPress={() => refresh()} hitSlop={8}>
            <ThemedText type="smallBold" themeColor="accentStrong">
              Retry
            </ThemedText>
          </Pressable>
        </View>
      ) : isEmpty ? (
        <View style={styles.emptyState}>
          <Ionicons name="people-outline" size={28} color={theme.textSecondary} />
          <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            No connections yet. Find someone in Discover and tap Connect.
          </ThemedText>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {incomingRequests.length > 0 ? (
            <View style={styles.section}>
              <ThemedText type="smallBold">Requests ({incomingRequests.length})</ThemedText>
              {incomingRequests.map((connection) => (
                <ConnectionRow
                  key={connection.id}
                  connection={connection}
                  onPress={() => router.push(`/user/${connection.other_user_id}`)}
                  right={
                    <View style={styles.requestActions}>
                      <Pressable
                        onPress={() => accept(connection)}
                        style={[styles.pillButton, { backgroundColor: theme.accent }]}>
                        <ThemedText type="small" style={{ color: theme.accentText, fontWeight: '700' }}>
                          Accept
                        </ThemedText>
                      </Pressable>
                      <Pressable onPress={() => decline(connection)} hitSlop={8}>
                        <Ionicons name="close" size={20} color={theme.textSecondary} />
                      </Pressable>
                    </View>
                  }
                />
              ))}
            </View>
          ) : null}

          {outgoingRequests.length > 0 ? (
            <View style={styles.section}>
              <ThemedText type="smallBold">Sent ({outgoingRequests.length})</ThemedText>
              {outgoingRequests.map((connection) => (
                <ConnectionRow
                  key={connection.id}
                  connection={connection}
                  onPress={() => router.push(`/user/${connection.other_user_id}`)}
                  right={
                    <Pressable
                      onPress={() => handleCancel(connection)}
                      style={[styles.pillButton, { backgroundColor: theme.surfaceSelected }]}>
                      <ThemedText type="small" style={{ fontWeight: '700' }}>
                        Requested
                      </ThemedText>
                    </Pressable>
                  }
                />
              ))}
            </View>
          ) : null}

          <View style={styles.section}>
            <ThemedText type="smallBold">Connections ({accepted.length})</ThemedText>
            {accepted.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                No connections yet.
              </ThemedText>
            ) : (
              accepted.map((connection) => (
                <ConnectionRow
                  key={connection.id}
                  connection={connection}
                  onPress={() => router.push(`/user/${connection.other_user_id}`)}
                  right={
                    <Pressable onPress={() => handleRemove(connection)} hitSlop={8}>
                      <Ionicons name="ellipsis-horizontal" size={18} color={theme.textSecondary} />
                    </Pressable>
                  }
                />
              ))
            )}
          </View>
        </ScrollView>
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
    paddingBottom: Spacing.six,
    gap: Spacing.four,
  },
  section: {
    gap: Spacing.two,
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
  requestActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  pillButton: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
    gap: Spacing.two,
  },
});
