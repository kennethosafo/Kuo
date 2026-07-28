import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

// Where the recovery email's link points back into the app. Must be
// added to the Supabase project's redirect-URL allowlist in the
// dashboard, or Supabase refuses to send with this redirect.
const RESET_REDIRECT_URL = 'kuo://reset-password';

export default function ForgotPasswordScreen() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    setIsSubmitting(true);

    const trimmedEmail = email.trim();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: RESET_REDIRECT_URL,
    });

    setIsSubmitting(false);

    if (resetError) {
      setError(resetError.message);
      return;
    }
    setSentTo(trimmedEmail);
  }

  // Confirmation state, mirroring check-email.tsx's UX.
  if (sentTo) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.confirmation}>
          <ThemedText type="title">Check your inbox</ThemedText>
          <ThemedText type="default" themeColor="textSecondary">
            We sent a password reset link to{' '}
            <ThemedText type="default" themeColor="text">
              {sentTo}
            </ThemedText>
            . Open it on this device to set a new password.
          </ThemedText>

          <Link href="/(auth)/login" style={styles.confirmationLink}>
            <ThemedText themeColor="accentStrong">Back to log in</ThemedText>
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
            <ThemedText type="title">Reset your password</ThemedText>
            <ThemedText type="default" themeColor="textSecondary">
              Enter your account email and we’ll send you a reset link
            </ThemedText>
          </View>

          <View style={styles.form}>
            <TextField
              label="Email"
              placeholder="you@example.com"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              returnKeyType="go"
              onSubmitEditing={() => email && handleSubmit()}
            />
            {error ? (
              <ThemedText type="small" themeColor="danger">
                {error}
              </ThemedText>
            ) : null}
            <Button
              label="Send reset link"
              onPress={handleSubmit}
              loading={isSubmitting}
              disabled={!email}
            />
          </View>

          <Link href="/(auth)/login" style={styles.footerLink}>
            <ThemedText type="default" themeColor="textSecondary">
              Remembered it? <ThemedText themeColor="accentStrong">Back to log in</ThemedText>
            </ThemedText>
          </Link>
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
  footerLink: {
    alignSelf: 'center',
  },
  confirmation: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  confirmationLink: {
    marginTop: Spacing.three,
  },
});
