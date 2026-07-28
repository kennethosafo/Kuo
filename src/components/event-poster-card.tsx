import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { primaryCardImageUrl } from '@/lib/event-media';
import { formatEventTimeRange } from '@/lib/format-time';
import type { Event } from '@/types/database';

// The main Events screen's card — poster-style: a large, dominant
// photo (not the compact thumbnail-row EventCard used for the
// Discover teaser) with a clean text block underneath, matching how
// every other card in this app presents content (PostCard,
// CommunityCard) rather than the text-over-gradient treatment most
// events apps default to. The photo still carries two small floating
// badges (today + interested count) since those need to read at a
// glance regardless of what's underneath them in the photo.
export function EventPosterCard({
  event,
  isToday,
  onPress,
  onToggleInterest,
}: {
  event: Event;
  isToday: boolean;
  onPress: () => void;
  onToggleInterest: () => void;
}) {
  const theme = useTheme();
  const imageUrl = primaryCardImageUrl(event);

  return (
    <Pressable onPress={onPress} style={[styles.card, CardShadow, { backgroundColor: theme.surface }]}>
      <View style={styles.photoWrap}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.photo} contentFit="cover" />
        ) : (
          <View style={[styles.photo, styles.photoPlaceholder, { backgroundColor: theme.surfaceSelected }]}>
            <Ionicons name="ticket-outline" size={36} color={theme.textSecondary} />
          </View>
        )}

        {isToday ? (
          <View style={[styles.badge, styles.todayBadge, { backgroundColor: theme.accent }]}>
            <ThemedText type="small" style={{ color: theme.accentText, fontWeight: '700' }}>
              TODAY
            </ThemedText>
          </View>
        ) : null}

        {event.interested_count > 0 ? (
          <View style={[styles.badge, styles.interestedBadge]}>
            <Ionicons name="people" size={12} color="#ffffff" />
            <ThemedText type="small" style={styles.interestedBadgeText}>
              {event.interested_count}
            </ThemedText>
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <ThemedText type="defaultBold" numberOfLines={2}>
          {event.title}
        </ThemedText>

        <View style={styles.metaRow}>
          <Ionicons name="time-outline" size={14} color={theme.accent} />
          <ThemedText type="small" themeColor="accentStrong" style={{ fontWeight: '600' }}>
            {formatEventTimeRange(event.start_time, event.end_time)}
          </ThemedText>
        </View>

        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={14} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.location}>
            {event.location}
          </ThemedText>
        </View>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onToggleInterest();
          }}
          style={[
            styles.interestPill,
            {
              backgroundColor: event.interested_by_me ? theme.surfaceSelected : theme.accent,
              borderColor: event.interested_by_me ? theme.border : theme.accent,
            },
          ]}>
          <ThemedText
            type="small"
            style={{ color: event.interested_by_me ? theme.text : theme.accentText, fontWeight: '700' }}>
            {event.interested_by_me ? 'Interested' : "I'm interested"}
          </ThemedText>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.large,
    overflow: 'hidden',
  },
  photoWrap: {
    width: '100%',
    aspectRatio: 16 / 10,
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  photoPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
  },
  todayBadge: {
    top: Spacing.two,
    left: Spacing.two,
  },
  interestedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    bottom: Spacing.two,
    right: Spacing.two,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  interestedBadgeText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  body: {
    padding: Spacing.three,
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  location: {
    flex: 1,
  },
  interestPill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    marginTop: Spacing.one,
  },
});
