import { Link, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function CheckEmailScreen() {
  const theme = useTheme();
  const { email } = useLocalSearchParams<{ email?: string }>();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.content}>
        <ThemedText type="title">Check your inbox</ThemedText>
        <ThemedText type="default" themeColor="textSecondary">
          We sent a confirmation link to{' '}
          <ThemedText type="default" themeColor="text">
            {email ?? 'your email'}
          </ThemedText>
          . Open it, confirm your account, then come back here and log in.
        </ThemedText>

        <Link href="/(auth)/login" style={styles.link}>
          <ThemedText themeColor="accentStrong">Back to log in</ThemedText>
        </Link>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  link: {
    marginTop: Spacing.three,
  },
});
