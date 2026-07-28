import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// Shared by Create and Edit Kuo — the exact same cover-photo-with-
// overlapping-avatar picker in both places, so creating a Kuo doesn't
// feel like a stripped-down version of editing one. `avatarUrl`/
// `bannerUrl` accept either a remote URL (editing an existing Kuo) or
// a local file:// uri (a photo just picked, not uploaded yet —
// expo-image renders both the same way), so the same component works
// whether the Kuo already has an id or not.
export function CommunityPhotoPicker({
  name,
  avatarUrl,
  bannerUrl,
  isUploadingAvatar,
  isUploadingBanner,
  onPickAvatar,
  onPickBanner,
}: {
  name: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  isUploadingAvatar: boolean;
  isUploadingBanner: boolean;
  onPickAvatar: () => void;
  onPickBanner: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable onPress={onPickBanner} disabled={isUploadingBanner} style={styles.bannerWrap}>
      {bannerUrl ? (
        <Image source={{ uri: bannerUrl }} style={styles.banner} contentFit="cover" />
      ) : (
        <View style={[styles.banner, styles.bannerPlaceholder, { backgroundColor: theme.surfaceSelected }]}>
          <Ionicons name="image-outline" size={22} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary">
            Add a cover photo
          </ThemedText>
        </View>
      )}
      <View style={[styles.bannerBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
        {isUploadingBanner ? (
          <ActivityIndicator size="small" color={theme.accentText} />
        ) : (
          <Ionicons name="camera" size={14} color={theme.accentText} />
        )}
      </View>

      <Pressable onPress={onPickAvatar} disabled={isUploadingAvatar} style={styles.avatarOverlapWrap} hitSlop={4}>
        <View style={[styles.avatarRing, { borderColor: theme.background }]}>
          <Avatar url={avatarUrl} label={(name || 'K').charAt(0).toUpperCase()} size={72} />
        </View>
        <View style={[styles.avatarBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
          {isUploadingAvatar ? (
            <ActivityIndicator size="small" color={theme.accentText} />
          ) : (
            <Ionicons name="camera" size={12} color={theme.accentText} />
          )}
        </View>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bannerWrap: {
    height: 120,
    marginBottom: 36,
    borderRadius: Radius.large,
    overflow: 'visible',
  },
  banner: {
    width: '100%',
    height: 120,
    borderRadius: Radius.large,
  },
  bannerPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  bannerBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 28,
    height: 28,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarOverlapWrap: {
    position: 'absolute',
    left: Spacing.three,
    bottom: -36,
  },
  avatarRing: {
    padding: 3,
    borderRadius: Radius.pill,
    borderWidth: 2,
  },
  avatarBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 24,
    height: 24,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
