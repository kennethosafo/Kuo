import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { primaryCardImageUrl } from '@/lib/event-media';
import { formatEventTimeRange } from '@/lib/format-time';
import type { Event } from '@/types/database';

const CARD_WIDTH = 200;

// The "Happening Now" strip at the top of Events — deliberately a
// different treatment (text-over-gradient, horizontal scroll) from
// the day-grouped list's poster cards below it, so the two sections
// read as distinct at a glance rather than just "the same card,
// smaller." This is the one place in the app that overlays text
// directly on a photo, which is why it leans on a gradient scrim for
// legibility against whatever the photo actually contains.
export function EventHighlightCard({ event, onPress }: { event: Event; onPress: () => void }) {
  const theme = useTheme();
  const imageUrl = primaryCardImageUrl(event);

  return (
    <Pressable onPress={onPress} style={[styles.card, CardShadow]}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.accent }]} />
      )}

      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.8)']}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.liveBadge}>
        <View style={styles.liveDot} />
        <ThemedText type="small" style={styles.liveText}>
          {event.interested_count > 0 ? `${event.interested_count} interested` : 'Happening today'}
        </ThemedText>
      </View>

      <View style={styles.textBlock}>
        <ThemedText type="smallBold" numberOfLines={2} style={styles.title}>
          {event.title}
        </ThemedText>
        <View style={styles.metaRow}>
          <Ionicons name="time-outline" size={12} color="#ffffff" />
          <ThemedText type="small" style={styles.metaText}>
            {formatEventTimeRange(event.start_time, event.end_time)}
          </ThemedText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    height: 260,
    borderRadius: Radius.large,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  liveBadge: {
    position: 'absolute',
    top: Spacing.two,
    left: Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#7FAE8C',
  },
  liveText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 11,
  },
  textBlock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: Spacing.three,
    gap: 4,
  },
  title: {
    color: '#ffffff',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '600',
  },
});
