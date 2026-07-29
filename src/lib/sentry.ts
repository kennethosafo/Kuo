// Crash reporting via Sentry (@sentry/react-native).
//
// The DSN comes from the environment (EXPO_PUBLIC_SENTRY_DSN), never
// hardcoded — .env.local for dev, EAS environment variables for prod
// builds. When it's unset (e.g. before a Sentry project exists), Sentry
// is a complete no-op: _layout.tsx skips Sentry.init entirely, so there
// are no network attempts and nothing to fail, and captureException
// below drops its event. A missing DSN must never crash the app.
import * as Sentry from '@sentry/react-native';

export const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;

export const isSentryEnabled = !!SENTRY_DSN;

// Fire-and-forget error capture for non-fatal paths (error boundary,
// swallowed catch blocks). Safe to call anywhere, initialized or not.
export function captureException(error: unknown) {
  if (!isSentryEnabled) return;
  Sentry.captureException(error);
}
