import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { showToast } from '@/components/ui/toast';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { deleteAccountRequest } from '@/lib/account';
import { safeBack } from '@/lib/navigation';

const ROWS: { label: string; description: string; icon: keyof typeof Ionicons.glyphMap; href: string }[] = [
  {
    label: 'Blocked accounts',
    description: 'People you’ve blocked can’t see your Kasa, message you, or find you in search',
    icon: 'person-remove-outline',
    href: '/blocked-accounts',
  },
  {
    label: 'Muted phrases',
    description: 'Hide Kasa containing words or phrases you don’t want to see',
    icon: 'eye-off-outline',
    href: '/muted-phrases',
  },
  {
    label: 'Hidden categories',
    description: 'Turn off entire categories, like Confession or Hot Take, from your feed',
    icon: 'filter-outline',
    href: '/hidden-categories',
  },
  {
    label: 'Push notifications',
    description: 'Choose which categories can send push notifications to this device',
    icon: 'notifications-outline',
    href: '/push-preferences',
  },
  {
    label: 'My reports',
    description: 'See the status of anything you’ve reported',
    icon: 'flag-outline',
    href: '/my-reports',
  },
];

export default function SafetyScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { signOut } = useAuth();

  async function handleDeleteAccount() {
    const { error } = await deleteAccountRequest();
    if (error) {
      showToast({ message: 'Could not delete your account, please try again.', tone: 'danger' });
      return;
    }
    // The server-side identity is gone; drop the local session and land
    // on the login screen (RootNavigator would redirect on the missing
    // session anyway — this just makes the destination explicit).
    await signOut();
    router.replace('/(auth)/login');
  }

  // Two-step confirmation, same pattern as post deletion in
  // src/lib/post-menu.ts — this is irreversible and takes everything
  // (posts, messages, uploads) with it, so a single tap must not do it.
  function openDeleteAccountConfirm() {
    showActionSheet({
      title: 'Delete account',
      message: 'This permanently deletes your account, all your Kasa, messages, and uploads.',
      options: [
        {
          label: 'Continue',
          destructive: true,
          onPress: () =>
            showActionSheet({
              title: 'Are you sure?',
              message: "This can't be undone.",
              options: [{ label: 'Delete my account', destructive: true, onPress: handleDeleteAccount }],
            }),
        },
      ],
    });
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/profile')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Safety</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      <View style={styles.content}>
        {ROWS.map((row) => (
          <Pressable
            key={row.href}
            onPress={() => router.push(row.href as never)}
            style={[styles.row, { backgroundColor: theme.surface }]}>
            <View style={[styles.iconWrap, { backgroundColor: theme.surfaceSelected }]}>
              <Ionicons name={row.icon} size={20} color={theme.accent} />
            </View>
            <View style={styles.rowBody}>
              <ThemedText type="smallBold">{row.label}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {row.description}
              </ThemedText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
          </Pressable>
        ))}

        <Pressable onPress={openDeleteAccountConfirm} style={[styles.row, { backgroundColor: theme.surface }]}>
          <View style={[styles.iconWrap, { backgroundColor: theme.surfaceSelected }]}>
            <Ionicons name="trash-outline" size={20} color={theme.danger} />
          </View>
          <View style={styles.rowBody}>
            <ThemedText type="smallBold" themeColor="danger">
              Delete account
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Permanently delete your account and everything on it
            </ThemedText>
          </View>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.large,
    padding: Spacing.three,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
});
