import { Ionicons } from '@expo/vector-icons';
import { registerGlobals, setLogLevel } from '@livekit/react-native';
import * as Sentry from '@sentry/react-native';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBoundary } from '@/components/error-boundary';
import { ActionSheetHost } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { PromptHost } from '@/components/ui/prompt';
import { ToastHost } from '@/components/ui/toast';
import { VoiceCallPill } from '@/components/voice-call-pill';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { ThemeModeProvider, useThemeMode } from '@/contexts/theme-context';
import { VoiceCallProvider } from '@/contexts/voice-call-context';
import { routeForPushData, type PushRoute } from '@/lib/push';
import { SENTRY_DSN } from '@/lib/sentry';
import { Spacing } from '@/constants/theme';

SplashScreen.preventAutoHideAsync();

// Crash reporting. Sentry.init runs once at module scope, per the Sentry
// Expo docs — but ONLY when a DSN is configured (EXPO_PUBLIC_SENTRY_DSN,
// see lib/sentry.ts). With no DSN there is no init, no network activity,
// and no Sentry.wrap on the root component below: the app behaves
// exactly as it did before Sentry was added.
if (SENTRY_DSN) {
  Sentry.init({ dsn: SENTRY_DSN });
}

// Must run once, before any LiveKit API is touched anywhere in the
// app — registers the WebRTC globals LiveKit's JS layer expects to
// find on `global` (this is a polyfill-registration call, not
// something scoped to the voice-channel screen itself).
registerGlobals();

// livekit-client's default log level is verbose (full SDP/ICE debug
// dumps on every connection attempt). During a stuck/retrying
// connection this repeatedly crashed Metro's own dev-tools WebSocket
// server outright (WS_ERR_TOO_MANY_BUFFERED_PARTS, confirmed live
// 2026-07-20) — 'warn' wasn't quiet enough (connection-state warnings
// can still carry a full SDP blob), so this goes straight to
// 'silent'. This only affects local console output over Metro's dev
// pipe, which doesn't exist at all in a shipped build — it has no
// effect on the app's own error handling or on what a real user sees.
setLogLevel('silent');

export default SENTRY_DSN ? Sentry.wrap(RootLayout) : RootLayout;

function RootLayout() {
  return (
    <ThemeModeProvider>
      <AuthProvider>
        {/*
          Root error boundary: inside the providers (so its fallback
          screen can read the theme) but around the whole navigator, so a
          render crash in any screen shows the branded fallback instead
          of whitescreening the app. See components/error-boundary.tsx.
        */}
        <ErrorBoundary>
          <RootNavigator />
        </ErrorBoundary>
      </AuthProvider>
    </ThemeModeProvider>
  );
}

function RootNavigator() {
  const { session, profile, profileError, isLoading, refreshProfile, signOut } = useAuth();
  const { colors } = useThemeMode();
  const router = useRouter();
  const [isRetrying, setIsRetrying] = useState(false);

  const isSignedIn = !!session;
  const hasProfile = !!profile;
  const canRoute = isSignedIn && hasProfile;

  // Push-notification tap routing. The listener is registered once;
  // whether a tap is allowed to navigate is read through a ref so the
  // effect doesn't re-subscribe on every auth state change. A tap that
  // arrives before the signed-in UI exists (cold start from a push,
  // profile still loading) is stashed and applied by the effect below
  // once routing is actually possible — dropping it would lose the
  // most common push-open path.
  const canRouteRef = useRef(canRoute);
  const pendingPushRoute = useRef<PushRoute | null>(null);

  useEffect(() => {
    canRouteRef.current = canRoute;
  }, [canRoute]);

  useEffect(() => {
    function navigate(route: PushRoute) {
      if (!canRouteRef.current) {
        pendingPushRoute.current = route;
        return;
      }
      router.push({ pathname: route.pathname, params: route.params } as never);
    }

    function handleResponse(response: Notifications.NotificationResponse | null) {
      const data = response?.notification.request.content.data;
      if (!data) return;
      const route = routeForPushData(data);
      if (route) navigate(route);
    }

    // Cold start: the app was launched by tapping a notification.
    Notifications.getLastNotificationResponseAsync().then(handleResponse);
    const subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);
    return () => subscription.remove();
  }, [router]);

  useEffect(() => {
    if (canRoute && pendingPushRoute.current) {
      router.push({ pathname: pendingPushRoute.current.pathname, params: pendingPushRoute.current.params } as never);
      pendingPushRoute.current = null;
    }
  }, [canRoute, router]);

  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync();
    }
  }, [isLoading]);

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  // A transient profile-fetch failure (network blip, RLS hiccup) must
  // never fall through to complete-profile — that screen does a plain
  // INSERT, which fails outright for an existing user's already-real
  // row. Surface a retry instead of guessing which case this is.
  if (isSignedIn && !hasProfile && profileError) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          alignItems: 'center',
          justifyContent: 'center',
          padding: Spacing.four,
          gap: Spacing.three,
        }}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', textAlign: 'center' }}>
          Couldn&apos;t load your profile
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 14, textAlign: 'center' }}>
          Check your connection and try again.
        </Text>
        <View style={{ width: '100%', marginTop: Spacing.two }}>
          <Button
            label="Retry"
            loading={isRetrying}
            onPress={async () => {
              setIsRetrying(true);
              await refreshProfile();
              setIsRetrying(false);
            }}
          />
        </View>
      </View>
    );
  }

  // A moderator-issued suspension. This is a UX nicety, not the real
  // enforcement — current_user_is_banned() in RLS (see
  // 0075_admin_moderation_hardening.sql) is what actually blocks a
  // banned user's posts/comments/DMs/kuo_messages/events server-side,
  // regardless of what this screen shows. This just turns "every
  // action mysteriously fails" into a clear, immediate explanation,
  // checked at profile-fetch time (sign-in, and — since the heartbeat
  // in auth-context.tsx now also syncs banned_at on every tick — within
  // HEARTBEAT_INTERVAL_MS of a ban issued mid-session too, not just on
  // the next cold start).
  if (isSignedIn && hasProfile && profile.banned_at) {
    const bannedDate = new Date(profile.banned_at).toLocaleDateString(undefined, {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          alignItems: 'center',
          justifyContent: 'center',
          padding: Spacing.four,
          gap: Spacing.three,
        }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: colors.danger,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: Spacing.two,
          }}>
          <Ionicons name="ban-outline" size={28} color="#ffffff" />
        </View>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' }}>
          Your account has been suspended
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 14, textAlign: 'center' }}>
          Suspended on {bannedDate}. You can&apos;t post, comment, message, or join voice channels while suspended.
        </Text>
        {profile.ban_reason ? (
          <View
            style={{
              width: '100%',
              backgroundColor: colors.surfaceSelected,
              borderRadius: 12,
              padding: Spacing.three,
              gap: 2,
            }}>
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>REASON</Text>
            <Text style={{ color: colors.text, fontSize: 14 }}>{profile.ban_reason}</Text>
          </View>
        ) : null}
        <View style={{ width: '100%', marginTop: Spacing.two }}>
          <Button label="Sign out" variant="secondary" onPress={signOut} />
        </View>
      </View>
    );
  }

  return (
    <VoiceCallProvider>
      <View style={{ flex: 1 }}>
        <VoiceCallPill />
        {/*
          A second, nested SafeAreaProvider — not the one expo-router
          already installs at the true root. Insets are computed from
          where a SafeAreaProvider's own frame actually sits relative
          to the device's unsafe regions (notch, home indicator), not
          from anything about component nesting depth. Pushing the
          whole Stack down here, below the pill's own already-inset-
          padded height, would otherwise cause every screen's own
          SafeAreaView to ALSO pad for the same notch a second time —
          this inner provider re-measures its own (now lower) frame
          instead, so it reports a correspondingly smaller top inset to
          everything inside the Stack, and the doubled gap disappears.
        */}
        <SafeAreaProvider style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
            <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>

        <Stack.Protected guard={isSignedIn && !hasProfile && !profileError}>
          <Stack.Screen name="complete-profile" />
        </Stack.Protected>

        <Stack.Protected guard={isSignedIn && hasProfile}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="compose" options={{ presentation: 'modal' }} />
          <Stack.Screen name="edit-profile" options={{ presentation: 'modal' }} />
          <Stack.Screen name="saved" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="post/[id]" />
          <Stack.Screen name="post/likers" />
          <Stack.Screen name="community/[id]" />
          <Stack.Screen name="story/[authorId]" options={{ animation: 'fade' }} />
          <Stack.Screen name="story-camera" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
          <Stack.Screen name="message/[conversationId]" />
          <Stack.Screen name="share-to-dm" options={{ presentation: 'modal' }} />
          <Stack.Screen name="share-to-kuo" options={{ presentation: 'modal' }} />
          <Stack.Screen name="new-message" options={{ presentation: 'modal' }} />
          <Stack.Screen name="search-messages" options={{ presentation: 'modal' }} />
          <Stack.Screen name="create-community" options={{ presentation: 'modal' }} />
          <Stack.Screen name="edit-community" options={{ presentation: 'modal' }} />
          <Stack.Screen name="kuo-chat/[id]" />
          <Stack.Screen name="trivia/[gameId]" />
          <Stack.Screen name="voice-channel/[channelId]" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="events" />
          <Stack.Screen name="events/[id]" />
          <Stack.Screen name="create-event" options={{ presentation: 'modal' }} />
          <Stack.Screen name="join-kuo/[code]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="connections" />
          <Stack.Screen name="user/[id]" />
          <Stack.Screen name="safety" />
          <Stack.Screen name="blocked-accounts" />
          <Stack.Screen name="muted-phrases" />
          <Stack.Screen name="hidden-categories" />
          <Stack.Screen name="push-preferences" />
          <Stack.Screen name="my-reports" />
            </Stack.Protected>
          </Stack>
        </SafeAreaProvider>
      </View>
      <ActionSheetHost />
      <PromptHost />
      <ToastHost />
    </VoiceCallProvider>
  );
}
