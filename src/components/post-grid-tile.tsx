import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Dimensions, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { FeedPost } from '@/types/database';

const GRID_GAP = 2;
export const POST_GRID_TILE_SIZE = (Dimensions.get('window').width - Spacing.four * 2 - GRID_GAP * 2) / 3;

// Shared by the owner's own Profile tab and the /user/[id] "their
// Kasa" grid — same square tile either way, so someone's own profile
// and how everyone else sees it stay visually identical (only the
// data feeding the grid differs).
export function PostGridTile({ post, onPress }: { post: FeedPost; onPress: () => void }) {
  const theme = useTheme();

  return (
    <Pressable onPress={onPress} style={[styles.tile, { backgroundColor: theme.surface }]}>
      {post.image_url ? (
        <Image source={{ uri: post.image_url }} style={styles.tileImage} contentFit="cover" />
      ) : (
        <View style={styles.tileTextWrap}>
          <ThemedText type="small" numberOfLines={5}>
            {post.content}
          </ThemedText>
        </View>
      )}
      {post.is_spotlight ? (
        <View style={[styles.tileBadge, { backgroundColor: theme.spotlightAccent }]}>
          <Ionicons name="sparkles" size={10} color={theme.accentText} />
        </View>
      ) : null}
    </Pressable>
  );
}

export const postGridStyles = StyleSheet.create({
  row: {
    gap: GRID_GAP,
  },
});

const styles = StyleSheet.create({
  tile: {
    width: POST_GRID_TILE_SIZE,
    height: POST_GRID_TILE_SIZE,
    marginTop: GRID_GAP,
    marginBottom: GRID_GAP,
    borderRadius: Radius.small,
    overflow: 'hidden',
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  tileTextWrap: {
    flex: 1,
    padding: Spacing.two,
    justifyContent: 'center',
  },
  tileBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
