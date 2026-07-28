import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getKuoInvitePreview, joinKuoByInviteCode } from '@/lib/communities';
import { safeBack } from '@/lib/navigation';
import type { Database } from '@/types/database';

type InvitePreview = Database['public']['Functions']['get_kuo_invite_preview']['Returns'][number];

// The landing screen for kuo://join-kuo/<code> links — the only way
// into a private Kuo, and a consistent join path for public ones too.
// Shows a preview (name/photo/member count) before committing, same
// as tapping a Telegram invite link does, rather than joining blind.
export default function JoinKuoScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { code } = useLocalSearchParams<{ code: string }>();

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    getKuoInvitePreview(code)
      .then(({ data, error: fetchError }) => {
        if (!isMounted) return;
        if (fetchError || !data) {
          setError('This invite link is invalid or has expired.');
        } else {
          setPreview(data);
        }
        setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [code]);

  async function handleJoin() {
    if (!preview) return;
    setIsJoining(true);
    setError(null);

    const { data: communityId, error: joinError } = await joinKuoByInviteCode(code);
    setIsJoining(false);

    if (joinError || !communityId) {
      setError(joinError?.message ?? 'Could not join this Kuo, please try again');
      return;
    }

    router.replace(`/community/${communityId}`);
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/communities')} hitSlop={8}>
          <Ionicons name="close" size={26} color={theme.text} />
        </Pressable>
      </View>

      <View style={styles.content}>
        {isLoading ? (
          <ActivityIndicator color={theme.accent} style={styles.loading} />
        ) : error || !preview ? (
          <View style={styles.centered}>
            <Ionicons name="link-outline" size={32} color={theme.textSecondary} />
            <ThemedText type="default" themeColor="textSecondary" style={styles.centeredText}>
              {error ?? 'This invite link is invalid or has expired.'}
            </ThemedText>
          </View>
        ) : (
          <View style={styles.centered}>
            {preview.visibility === 'private' ? (
              <View style={styles.privateBadge}>
                <Ionicons name="lock-closed" size={12} color={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary">
                  Private Kuo
                </ThemedText>
              </View>
            ) : null}

            <Avatar url={preview.avatar_url} label={preview.name.charAt(0).toUpperCase()} size={84} />

            <ThemedText type="title" style={styles.centeredText}>
              {preview.name}
            </ThemedText>

            {preview.description ? (
              <ThemedText type="default" themeColor="textSecondary" style={styles.centeredText}>
                {preview.description}
              </ThemedText>
            ) : null}

            <ThemedText type="small" themeColor="textSecondary">
              {preview.member_count} {preview.member_count === 1 ? 'member' : 'members'}
            </ThemedText>

            {error ? (
              <ThemedText type="small" themeColor="danger" style={styles.centeredText}>
                {error}
              </ThemedText>
            ) : null}

            {preview.already_joined ? (
              <Button label="Go to Kuo" onPress={() => router.replace(`/community/${preview.id}`)} />
            ) : (
              <Button label="Join Kuo" onPress={handleJoin} loading={isJoining} />
            )}
          </View>
        )}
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
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
  },
  loading: {
    alignSelf: 'center',
  },
  centered: {
    alignItems: 'center',
    gap: Spacing.two,
  },
  centeredText: {
    textAlign: 'center',
  },
  privateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: Spacing.two,
  },
});
