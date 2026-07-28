import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface ToastConfig {
  message: string;
  tone?: 'default' | 'danger';
}

const DISPLAY_MS = 2600;

// Same imperative-API idiom as showActionSheet — callable from plain
// functions (report handlers, etc.), not just components. Replaces
// Alert.alert for lightweight confirmations: Alert.alert renders the
// bare OS dialog, which looks and feels like a completely different
// app the moment it appears — this stays on-brand (pill shape, app
// typography, accent color) for feedback that doesn't need a decision
// from the user, just an acknowledgement.
let setConfig: ((config: ToastConfig | null) => void) | null = null;

export function showToast(config: ToastConfig) {
  setConfig?.(config);
}

export function ToastHost() {
  const theme = useTheme();
  const [config, _setConfig] = useState<ToastConfig | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setConfig = (next) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      _setConfig(next);
      if (next) {
        timerRef.current = setTimeout(() => _setConfig(null), DISPLAY_MS);
      }
    };
    return () => {
      setConfig = null;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!config) return null;

  const isDanger = config.tone === 'danger';

  return (
    <SafeAreaView style={styles.wrap} pointerEvents="none">
      <Animated.View
        entering={FadeInDown.duration(220)}
        exiting={FadeOutUp.duration(160)}
        style={[styles.toast, CardShadow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Ionicons
          name={isDanger ? 'alert-circle' : 'checkmark-circle'}
          size={18}
          color={isDanger ? theme.danger : theme.accent}
        />
        <ThemedText type="small" style={{ fontWeight: '600', flexShrink: 1 }}>
          {config.message}
        </ThemedText>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1,
    maxWidth: '90%',
  },
});
