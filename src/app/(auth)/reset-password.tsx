import { useURL } from 'expo-linking';
import { Link, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

// The recovery credentials a Supabase reset link carries, in whichever
// of the two flow shapes the project is configured for.
type RecoveryCredentials =
  | { kind: 'tokens'; accessToken: string; refreshToken: string }
  | { kind: 'code'; code: string };

// Implicit flow: session tokens ride in the URL fragment —
// kuo://reset-password#access_token=...&refresh_token=...&type=recovery.
// PKCE flow: a one-time `?code=...` in the query string instead.
// expo-router's useLocalSearchParams never sees the fragment, which is
// why this parses the raw incoming URL from expo-linking instead.
function parseRecoveryUrl(url: string): RecoveryCredentials | null {
  const hash = url.split('#')[1];
  if (hash) {
    const params = new URLSearchParams(hash);
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (params.get('type') === 'recovery' && accessToken && refreshToken) {
      return { kind: 'tokens', accessToken, refreshToken };
    }
  }

  const query = url.split('?')[1]?.split('#')[0];
  if (query) {
    const code = new URLSearchParams(query).get('code');
    if (code) return { kind: 'code', code };
  }

  return null;
}

export default function ResetPasswordScreen() {
  const theme = useTheme();
  const router = useRouter();
  const url = useURL();
  // Derived during render, not stored in state — parsing the incoming
  // URL is pure and cheap, so no effect is needed to sync it.
  const credentials = url ? parseRecoveryUrl(url) : null;
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const confirmRef = useRef<TextInput>(null);

  async function handleReset() {
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords don’t match');
      return;
    }
    if (!credentials) {
      setError('This reset link is invalid or has expired — request a new one.');
      return;
    }

    setIsSubmitting(true);

    // Establish the short-lived recovery session the link carries, use
    // it to set the new password, then end it again — a recovery session
    // is a full session, and leaving it active would silently keep the
    // user logged in from whatever device opened the email link.
    const { error: sessionError } =
      credentials.kind === 'code'
        ? await supabase.auth.exchangeCodeForSession(credentials.code)
        : await supabase.auth.setSession({
            access_token: credentials.accessToken,
            refresh_token: credentials.refreshToken,
          });

    if (sessionError) {
      setIsSubmitting(false);
      setError('This reset link is invalid or has expired — request a new one.');
      return;
    }

    const { error: updateError } = await supabase.auth.updateUser({ password });
    await supabase.auth.signOut();
    setIsSubmitting(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    // The session dance above flips the root navigator's signed-in/out
    // guards twice; give the auth-state listener a beat to settle back
    // on the signed-out stack before replacing, otherwise the replace
    // can land while (auth) is still protected off and get dropped.
    // Worst case the notice param is lost and login shows without it.
    setTimeout(() => {
      router.replace({ pathname: '/(auth)/login', params: { notice: 'password-reset' } });
    }, 100);
  }

  // Still waiting for expo-linking to hand over the incoming URL.
  if (url === null) {
    return (
      <SafeAreaView style={[styles.safeArea, styles.centered, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.accent} />
      </SafeAreaView>
    );
  }

  if (!credentials) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.message}>
          <ThemedText type="title">Link expired</ThemedText>
          <ThemedText type="default" themeColor="textSecondary">
            This reset link is invalid or has already been used. Request a fresh one.
          </ThemedText>
          <Link href="/(auth)/forgot-password" style={styles.messageLink}>
            <ThemedText themeColor="accentStrong">Request a new link</ThemedText>
          </Link>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <ThemedText type="title">Choose a new password</ThemedText>
            <ThemedText type="default" themeColor="textSecondary">
              You’ll log back in with it once it’s set
            </ThemedText>
          </View>

          <View style={styles.form}>
            <TextField
              label="New password"
              placeholder="At least 6 characters"
              secureTextEntry
              autoCapitalize="none"
              value={password}
              onChangeText={setPassword}
              returnKeyType="next"
              onSubmitEditing={() => confirmRef.current?.focus()}
              blurOnSubmit={false}
            />
            <TextField
              ref={confirmRef}
              label="Confirm new password"
              placeholder="••••••••"
              secureTextEntry
              autoCapitalize="none"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              returnKeyType="go"
              onSubmitEditing={() => password && confirmPassword && handleReset()}
            />
            {error ? (
              <ThemedText type="small" themeColor="danger">
                {error}
              </ThemedText>
            ) : null}
            <Button
              label="Update password"
              onPress={handleReset}
              loading={isSubmitting}
              disabled={!password || !confirmPassword}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
    gap: Spacing.five,
  },
  header: {
    gap: Spacing.two,
  },
  form: {
    gap: Spacing.three,
  },
  message: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  messageLink: {
    marginTop: Spacing.three,
  },
});
