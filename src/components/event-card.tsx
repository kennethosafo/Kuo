import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { primaryCardImageUrl } from '@/lib/event-media';
import { formatEventDateTime } from '@/lib/format-time';
import type { Event } from '@/types/database';

// Shared by the full Events list and the Discovery tab's "Upcoming
// Events" preview. Content order is deliberately Title → School →
// Date/Time — no location here (that's detail-screen-only, per the
// card layout spec), plus an inline Interested pill matching the
// reference design.
export function EventCard({
  event,
  onPress,
  onToggleInterest,
}: {
  event: Event;
  onPress: () => void;
  onToggleInterest: () => void;
}) {
  const theme = useTheme();
  const imageUrl = primaryCardImageUrl(event);

  return (
    <Pressable onPress={onPress} style={[styles.card, { backgroundColor: theme.surface }]}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={styles.cardPhoto} contentFit="cover" />
      ) : (
        <View style={[styles.cardPhoto, styles.cardPhotoPlaceholder, { backgroundColor: theme.surfaceSelected }]}>
          <Ionicons name="ticket-outline" size={22} color={theme.textSecondary} />
        </View>
      )}

      <View style={styles.cardBody}>
        <ThemedText type="smallBold" numberOfLines={2}>
          {event.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {event.school}
        </ThemedText>
        <ThemedText type="small" themeColor="accentStrong">
          {formatEventDateTime(event.start_time)}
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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.large,
    padding: Spacing.three,
  },
  cardPhoto: {
    width: 64,
    height: 64,
    borderRadius: Radius.medium,
  },
  cardPhotoPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 2,
  },
  interestPill: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
