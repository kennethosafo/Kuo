import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  loading?: boolean;
  disabled?: boolean;
  // Compact: smaller height/radius/label for profile-style action rows
  // (Instagram's edit/share buttons) — the default size is intentionally
  // loud for form submits, and reads as oversized in dense headers.
  compact?: boolean;
}

export function Button({ label, onPress, variant = 'primary', loading, disabled, compact }: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const backgroundColor = variant === 'primary' ? theme.accent : theme.surface;
  const textColor = variant === 'primary' ? theme.accentText : theme.text;

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        onPressIn={() => {
          scale.value = withTiming(0.97, { duration: 90 });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: 120 });
        }}
        style={[
          styles.button,
          compact && styles.buttonCompact,
          {
            backgroundColor,
            opacity: isDisabled ? 0.5 : 1,
            borderWidth: variant === 'secondary' ? 1 : 0,
            borderColor: theme.border,
          },
        ]}>
        {/*
          The label stays in the layout (just invisible) instead of
          being replaced by the spinner outright — swapping it out
          entirely let the button's own width collapse to whatever the
          spinner alone needs, which is narrower than most labels, so
          tapping it visibly shrank/jumped the button for the whole
          loading duration. Keeping the label's box reserves the real
          width; the spinner just draws over it.
        */}
        <Text style={[styles.label, compact && styles.labelCompact, { color: textColor, opacity: loading ? 0 : 1 }]}>{label}</Text>
        {loading ? (
          <ActivityIndicator color={textColor} style={styles.spinner} />
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.three + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: {
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  label: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  labelCompact: {
    fontSize: 14,
    fontWeight: '700',
  },
  spinner: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
