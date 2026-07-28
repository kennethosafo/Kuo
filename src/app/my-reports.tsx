import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useMyReports } from '@/hooks/use-my-reports';
import { useTheme } from '@/hooks/use-theme';
import { formatRelativeTime } from '@/lib/format-time';
import { safeBack } from '@/lib/navigation';
import type { MyReport } from '@/types/database';

const STATUS_LABEL: Record<MyReport['status'], string> = {
  pending: 'Pending review',
  reviewed: 'Reviewed',
  dismissed: 'Dismissed',
};

const STATUS_COLOR: Record<MyReport['status'], ThemeColor> = {
  pending: 'warning',
  reviewed: 'success',
  dismissed: 'textSecondary',
};

const TARGET_LABEL: Record<MyReport['target_type'], string> = {
  post: 'Kasa',
  community: 'Kuo',
  kuo_message: 'Kuo message',
  event: 'Event',
  user: 'Person',
};

export default function MyReportsScreen() {
  const theme = useTheme();
  const { reports, isLoading, error, refresh } = useMyReports();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/safety')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">My reports</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name={error ? 'alert-circle-outline' : 'flag-outline'} size={28} color={theme.textSecondary} />
              <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                {error ? 'Couldn’t load your reports.' : 'Anything you report will show up here.'}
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
              <View style={styles.rowTop}>
                <ThemedText type="small" themeColor="textSecondary">
                  {TARGET_LABEL[item.target_type]} · {formatRelativeTime(item.created_at)} ago
                </ThemedText>
                <ThemedText type="small" themeColor={STATUS_COLOR[item.status]} style={{ fontWeight: '700' }}>
                  {STATUS_LABEL[item.status]}
                </ThemedText>
              </View>
              {item.target_summary ? (
                <ThemedText type="default" numberOfLines={2}>
                  {item.target_summary}
                </ThemedText>
              ) : null}
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                Reason: {item.reason}
              </ThemedText>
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
    borderRadius: Radius.large,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  emptyState: {
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.six,
    alignItems: 'center',
    gap: Spacing.two,
  },
});
