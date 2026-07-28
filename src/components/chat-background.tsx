import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { hexToRgba } from '@/lib/color-utils';

// A soft top-to-bottom wash instead of the flat background every
// other screen uses — the "flare" a real chat screen needs. Built
// from plain stacked Views rather than expo-linear-gradient: that
// package's native view manager isn't present in this Expo Go build
// either (confirmed live — same class of gap as expo-video), so this
// sticks to a primitive that can never have that problem.
export function ChatBackground() {
  const theme = useTheme();
  const tint = hexToRgba(theme.accent, 0.16);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]} pointerEvents="none">
      <View style={[styles.band, { height: '10%', backgroundColor: tint, opacity: 1 }]} />
      <View style={[styles.band, { height: '10%', backgroundColor: tint, opacity: 0.7 }]} />
      <View style={[styles.band, { height: '10%', backgroundColor: tint, opacity: 0.45 }]} />
      <View style={[styles.band, { height: '10%', backgroundColor: tint, opacity: 0.25 }]} />
      <View style={[styles.band, { height: '10%', backgroundColor: tint, opacity: 0.1 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    width: '100%',
  },
});
