import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

// A single reserved mark for verified/official identities (the Kuo
// system account today, paid "Verified Organization" accounts later) —
// deliberately not the generic checkmark-circle that used to render on
// every profile and every non-anonymous post, since a badge everyone
// already has for free is worthless to sell. A bold "K" monogram (own
// brand identity, unique to this app) with a small checkmark chip
// fused to its corner (the universal "verified" cue) — together read
// as a single distinct mark rather than a copy of the generic
// checkmark-circle Ionicons glyph used everywhere else.
export function OfficialBadge({ size = 14 }: { size?: number }) {
  const theme = useTheme();
  const chip = size * 0.52;

  return (
    <View style={{ width: size, height: size }}>
      <View
        style={[
          styles.circle,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.accent },
        ]}>
        <Text
          style={[
            styles.k,
            {
              fontSize: size * 0.62,
              lineHeight: size * 0.62,
              color: theme.accentText,
            },
          ]}>
          K
        </Text>
      </View>
      <View
        style={[
          styles.chip,
          {
            width: chip,
            height: chip,
            borderRadius: chip / 2,
            backgroundColor: theme.accentText,
            borderColor: theme.surface,
            borderWidth: Math.max(size * 0.07, 1),
          },
        ]}>
        <Ionicons name="checkmark-sharp" size={chip * 0.62} color={theme.accent} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  k: {
    fontWeight: '800',
    includeFontPadding: false,
  },
  chip: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
