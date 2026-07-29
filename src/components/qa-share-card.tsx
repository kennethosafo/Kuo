import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';
import type { ProfileView } from '@/types/database';

// Tappable "Ask me anything" card (0103) — the in-app rendering of a
// shared Q&A link, used by DM bubbles, Kuo channel bubbles, and both
// share screens' previews. Reads through profile_view (the same
// public-profile path as everywhere else); a deleted account renders
// the unavailable state, mirroring the shared-event card's fallback.
export function QaShareCard({ profileId, onLongPress }: { profileId: string; onLongPress?: () => void }) {
  const theme = useTheme();
  const router = useRouter();
  const [profile, setProfile] = useState<Pick<ProfileView, 'id' | 'full_name' | 'avatar_url'> | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    supabase
      .from('profile_view')
      .select('id, full_name, avatar_url')
      .eq('id', profileId)
      .maybeSingle()
      .then(({ data }) => {
        if (!isMounted) return;
        setProfile(data);
        setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [profileId]);

  if (isLoading) {
    return (
      <View style={[styles.card, styles.loadingBox, { backgroundColor: theme.surface }]}>
        <ActivityIndicator size="small" color={theme.textSecondary} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ThemedText type="small" themeColor="textSecondary">
          This Q&amp;A is no longer available
        </ThemedText>
      </View>
    );
  }

  const firstName = profile.full_name.trim().split(/\s+/)[0];

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/ask/[userId]', params: { userId: profile.id } })}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`Ask ${firstName} anything, anonymously`}
      style={[styles.card, CardShadow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Avatar url={profile.avatar_url} label={firstName.charAt(0).toUpperCase()} size={44} />
      <View style={styles.textColumn}>
        <ThemedText type="smallBold" numberOfLines={1}>
          Ask {firstName} anything
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          Anonymous Q&amp;A on Kuo
        </ThemedText>
      </View>
      <View style={[styles.iconBubble, { backgroundColor: theme.surfaceSelected }]}>
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={theme.accent} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 240,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
  },
  loadingBox: {
    justifyContent: 'center',
  },
  textColumn: {
    flex: 1,
    gap: 2,
  },
  iconBubble: {
    width: 34,
    height: 34,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
