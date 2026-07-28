import { Ionicons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? '';

export default function SignUpScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [hasConfirmedAge, setHasConfirmedAge] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const passwordRef = useRef<TextInput>(null);

  async function handleSignUp() {
    setError(null);

    const trimmedEmail = email.trim();

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    if (!hasConfirmedAge) {
      setError('Please confirm you’re 16 or older to create an account');
      return;
    }

    setIsSubmitting(true);
    const { error: signUpError } = await supabase.auth.signUp({
      email: trimmedEmail,
      password,
    });
    setIsSubmitting(false);

    if (signUpError) {
      setError(signUpError.message);
      return;
    }

    router.push({ pathname: '/(auth)/check-email', params: { email: trimmedEmail } });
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
            <ThemedText type="title">Join kuo</ThemedText>
            <ThemedText type="default" themeColor="textSecondary">
              Verify your email, then tell us your school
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
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              blurOnSubmit={false}
            />
            <TextField
              ref={passwordRef}
              label="Password"
              placeholder="At least 6 characters"
              secureTextEntry
              autoCapitalize="none"
              value={password}
              onChangeText={setPassword}
              returnKeyType="go"
              onSubmitEditing={() => email && password && handleSignUp()}
            />
            <Pressable onPress={() => setHasConfirmedAge((v) => !v)} style={styles.ageRow} hitSlop={8}>
              <Ionicons
                name={hasConfirmedAge ? 'checkbox' : 'square-outline'}
                size={22}
                color={hasConfirmedAge ? theme.accent : theme.textSecondary}
              />
              <ThemedText type="small" style={styles.ageLabel}>
                I confirm I am 16 or older
              </ThemedText>
            </Pressable>
            {error ? (
              <ThemedText type="small" themeColor="danger">
                {error}
              </ThemedText>
            ) : null}
            <Button
              label="Create account"
              onPress={handleSignUp}
              loading={isSubmitting}
              disabled={!email || !password}
            />
            <ThemedText type="small" themeColor="textSecondary" style={styles.terms}>
              By signing up you agree to our{' '}
              <ThemedText type="small" themeColor="accentStrong" onPress={() => openBrowserAsync(`${WEB_URL}/terms`)}>
                Terms
              </ThemedText>{' '}
              and{' '}
              <ThemedText type="small" themeColor="accentStrong" onPress={() => openBrowserAsync(`${WEB_URL}/privacy`)}>
                Privacy Policy
              </ThemedText>
            </ThemedText>
          </View>

          <Link href="/(auth)/login" style={styles.footerLink}>
            <ThemedText type="default" themeColor="textSecondary">
              Already have an account? <ThemedText themeColor="accentStrong">Log in</ThemedText>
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
  ageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  ageLabel: {
    flex: 1,
  },
  terms: {
    textAlign: 'center',
  },
  footerLink: {
    alignSelf: 'center',
  },
});
