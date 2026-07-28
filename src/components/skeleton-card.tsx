import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function SkeletonCard() {
  const theme = useTheme();
  const opacity = useSharedValue(0.5);

  useEffect(() => {
    opacity.value = withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.5, { duration: 700 })), -1);
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View style={[styles.card, { backgroundColor: theme.surface }, animatedStyle]}>
      <View style={styles.header}>
        <View style={[styles.avatar, { backgroundColor: theme.surfaceSelected }]} />
        <View style={styles.headerText}>
          <View style={[styles.line, { width: '40%', backgroundColor: theme.surfaceSelected }]} />
          <View style={[styles.line, { width: '25%', backgroundColor: theme.surfaceSelected }]} />
        </View>
      </View>
      <View style={[styles.line, { width: '90%', backgroundColor: theme.surfaceSelected }]} />
      <View style={[styles.line, { width: '60%', backgroundColor: theme.surfaceSelected }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.large,
    padding: Spacing.three,
    gap: Spacing.two,
    ...CardShadow,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headerText: {
    flex: 1,
    gap: Spacing.two,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
  },
  line: {
    height: 12,
    borderRadius: Radius.small,
  },
});
