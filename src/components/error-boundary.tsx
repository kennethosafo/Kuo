// Root React error boundary. Without it, a render crash anywhere in the
// tree whitescreens the whole app with zero telemetry. Mounted in
// _layout.tsx inside the providers but around the navigator, so a screen
// crash swaps in this fallback (themed, branded — same visual language
// as the feed's error empty-state in (tabs)/index.tsx) instead of
// killing the app, and the error lands in Sentry when initialized.
import { Ionicons } from '@expo/vector-icons';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { captureException } from '@/lib/sentry';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    // No-op when Sentry isn't initialized (no DSN) — see lib/sentry.ts.
    captureException(error);
  }

  // "Try again" drops back to the normal tree for a fresh render. If
  // the crash is deterministic the boundary re-catches and the fallback
  // returns — no infinite loop, the user just stays on this screen.
  handleTryAgain = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return <ErrorFallback onTryAgain={this.handleTryAgain} />;
    }
    return this.props.children;
  }
}

function ErrorFallback({ onTryAgain }: { onTryAgain: () => void }) {
  const theme = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.iconCircle, { backgroundColor: theme.surface }]}>
        <Ionicons name="alert-circle-outline" size={28} color={theme.textSecondary} />
      </View>
      <Text style={[styles.title, { color: theme.text }]}>Something went wrong</Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        The app hit an unexpected error. Try again — if it keeps happening, restart the app.
      </Text>
      <View style={styles.button}>
        <Button label="Try again" onPress={onTryAgain} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    textAlign: 'center',
  },
  button: {
    width: '100%',
    marginTop: Spacing.two,
  },
});
