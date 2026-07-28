import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EventHighlightCard } from '@/components/event-highlight-card';
import { EventPosterCard } from '@/components/event-poster-card';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useEvents, type EventScope } from '@/hooks/use-events';
import { useTheme } from '@/hooks/use-theme';
import { groupEventsByDay, isHappeningNowOrToday } from '@/lib/event-groups';
import { safeBack } from '@/lib/navigation';

export default function EventsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [scope, setScope] = useState<EventScope>('discovery');
  const { events, isLoading, error, refresh, toggleInterest } = useEvents(scope);

  const dayGroups = groupEventsByDay(events);
  const sections = dayGroups.map((group) => ({ title: group.label, isToday: group.isToday, data: group.events }));
  // Not exclusive with the day-grouped sections below — an event
  // happening today still shows up in both places: here for urgency,
  // and in its normal chronological spot below for anyone scanning
  // the full week.
  const highlighted = events.filter((event) => isHappeningNowOrToday(event));

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Events</ThemedText>
        <Pressable
          onPress={() => router.push('/create-event')}
          style={[styles.composeButton, { backgroundColor: theme.accent }]}
          hitSlop={8}>
          <Ionicons name="add" size={20} color={theme.accentText} />
        </Pressable>
      </View>

      <View style={styles.tabRow}>
        {(['discovery', 'for-you'] as const).map((value) => {
          const selected = scope === value;
          return (
            <Pressable
              key={value}
              onPress={() => setScope(value)}
              style={[
                styles.tabChip,
                {
                  backgroundColor: selected ? theme.accent : theme.surface,
                  borderColor: selected ? theme.accent : theme.border,
                },
              ]}>
              <ThemedText type="small" style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                {value === 'discovery' ? 'Discovery' : 'For You'}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(event) => event.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            highlighted.length > 0 ? (
              <View style={styles.highlightSection}>
                <ThemedText type="smallBold" style={styles.highlightTitle}>
                  Happening Now
                </ThemedText>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.highlightRow}>
                  {highlighted.map((event) => (
                    <EventHighlightCard
                      key={event.id}
                      event={event}
                      onPress={() => router.push(`/events/${event.id}`)}
                    />
                  ))}
                </ScrollView>
              </View>
            ) : null
          }
          renderSectionHeader={({ section }) => (
            <View style={[styles.dayHeader, { backgroundColor: theme.background }]}>
              <ThemedText type="smallBold" themeColor={section.isToday ? 'accent' : 'text'}>
                {section.title}
              </ThemedText>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={[styles.emptyIcon, { backgroundColor: theme.surfaceSelected }]}>
                <Ionicons name={error ? 'alert-circle-outline' : 'ticket-outline'} size={26} color={theme.accent} />
              </View>
              <ThemedText type="default" themeColor="textSecondary" style={styles.emptyText}>
                {error
                  ? 'Couldn’t load events.'
                  : scope === 'discovery'
                    ? 'No upcoming events yet. Be the first to create one.'
                    : "No upcoming events at your school yet. Check Discovery to see what's happening elsewhere."}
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
          renderItem={({ item, section }) => (
            <EventPosterCard
              event={item}
              isToday={section.isToday}
              onPress={() => router.push(`/events/${item.id}`)}
              onToggleInterest={() => toggleInterest(item.id)}
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.three }} />}
          SectionSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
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
    paddingVertical: Spacing.three,
  },
  composeButton: {
    width: 32,
    height: 32,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
  },
  tabChip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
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
  highlightSection: {
    paddingBottom: Spacing.four,
    gap: Spacing.two,
  },
  highlightTitle: {
    paddingHorizontal: Spacing.one,
  },
  highlightRow: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.one,
  },
  dayHeader: {
    paddingHorizontal: Spacing.one,
    paddingBottom: Spacing.two,
  },
  emptyState: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.six,
    alignItems: 'center',
    gap: Spacing.three,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    textAlign: 'center',
  },
});
