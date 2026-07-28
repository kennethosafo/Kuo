import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { getCommunityCategoryMeta } from '@/constants/community-categories';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { CommunityWithMembership } from '@/types/database';

const CARD_WIDTH = 220;

// Flame color reads as the activity signal instead of a message
// count — no number to parse, just "how hot is this card relative to
// the others in the rail right now." `intensity` is 0-1, computed by
// the caller as this card's messages_last_7d against the max in the
// current rail (so the scale is always relative to what's actually
// showing, not an arbitrary fixed threshold). Deliberately its own
// small warm-to-cool scale rather than reusing the app's
// danger/warning/success tokens — those are reserved for real
// error/warning/success states elsewhere, this is decorative ranking.
function flameColor(intensity: number): string {
  if (intensity >= 0.8) return '#FF5A36';
  if (intensity >= 0.5) return '#FF9142';
  if (intensity >= 0.2) return '#FFC857';
  return 'rgba(255,255,255,0.55)';
}

// The Kuo tab's "Trending" rail — a horizontal-scroll hero row above
// the plain list, same text-over-photo/gradient-scrim treatment as
// EventHighlightCard's "Happening Now" strip, so both discovery
// surfaces in the app read as one consistent visual language. Falls
// back to a solid accent panel (not a placeholder icon) when a Kuo
// has no banner yet — a wall of identical gray boxes in a hero rail
// would defeat the point of the rail.
export function FeaturedCommunityCard({
  community,
  intensity,
  onPress,
  onToggleJoin,
}: {
  community: CommunityWithMembership;
  intensity: number;
  onPress: () => void;
  onToggleJoin: () => void;
}) {
  const theme = useTheme();
  const categoryMeta = getCommunityCategoryMeta(community.category);

  return (
    <Pressable onPress={onPress} style={[styles.card, CardShadow]}>
      {community.banner_url ? (
        <Image source={{ uri: community.banner_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.accent }]} />
      )}

      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.8)']}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.topRow}>
        {categoryMeta ? (
          <View style={styles.categoryBadge}>
            <Ionicons name={categoryMeta.icon} size={11} color="#ffffff" />
            <ThemedText type="small" style={styles.categoryText} numberOfLines={1}>
              {categoryMeta.label}
            </ThemedText>
          </View>
        ) : (
          <View />
        )}

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onToggleJoin();
          }}
          style={[
            styles.joinButton,
            { backgroundColor: community.joined_by_me ? 'rgba(255,255,255,0.25)' : theme.accent },
          ]}>
          <ThemedText
            type="small"
            style={{ color: community.joined_by_me ? '#ffffff' : theme.accentText, fontWeight: '700' }}>
            {community.joined_by_me ? 'Joined' : 'Join'}
          </ThemedText>
        </Pressable>
      </View>

      <View style={styles.textBlock}>
        <ThemedText type="smallBold" numberOfLines={2} style={styles.title}>
          {community.name}
        </ThemedText>
        <Ionicons name="flame" size={18} color={flameColor(intensity)} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    height: 140,
    borderRadius: Radius.large,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  topRow: {
    position: 'absolute',
    top: Spacing.two,
    left: Spacing.two,
    right: Spacing.two,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
    maxWidth: CARD_WIDTH * 0.55,
  },
  categoryText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 11,
  },
  joinButton: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: 5,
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
});
