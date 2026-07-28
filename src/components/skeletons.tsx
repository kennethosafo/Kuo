import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// Same pulse as SkeletonCard — one shared driver so every skeleton on
// screen breathes in sync instead of each row animating on its own
// phase. Keep new skeletons built from these primitives rather than
// introducing a skeleton library.
function usePulse() {
  const opacity = useSharedValue(0.5);

  useEffect(() => {
    opacity.value = withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.5, { duration: 700 })), -1);
  }, [opacity]);

  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

function PulseBlock({ style }: { style: object }) {
  const theme = useTheme();
  const animatedStyle = usePulse();
  return <Animated.View style={[{ backgroundColor: theme.surfaceSelected }, style, animatedStyle]} />;
}

// One conversation/notification-style row: avatar circle on the left,
// two text bars beside it.
export function ListRowSkeleton({ avatarSize = 48 }: { avatarSize?: number }) {
  return (
    <View style={styles.row}>
      <PulseBlock style={{ width: avatarSize, height: avatarSize, borderRadius: Radius.pill }} />
      <View style={styles.rowBody}>
        <PulseBlock style={[styles.line, { width: '45%' }]} />
        <PulseBlock style={[styles.line, { width: '80%' }]} />
      </View>
    </View>
  );
}

// A comment row — same shape as ListRowSkeleton but with the smaller
// 32px avatar comments use.
export function CommentRowSkeleton() {
  return <ListRowSkeleton avatarSize={32} />;
}

// Profile header while the profile/stats are still loading: avatar
// circle, name bar, and a couple of secondary bars.
export function ProfileHeaderSkeleton() {
  const theme = useTheme();
  const animatedStyle = usePulse();

  return (
    <Animated.View style={[styles.profileHeader, animatedStyle]}>
      <View style={[styles.profileCover, { backgroundColor: theme.surfaceSelected }]} />
      <View style={styles.profileBody}>
        <View style={[styles.profileAvatar, { backgroundColor: theme.surfaceSelected, borderColor: theme.background }]} />
        <View style={[styles.profileLine, { width: '40%', backgroundColor: theme.surfaceSelected }]} />
        <View style={[styles.profileLine, { width: '55%', backgroundColor: theme.surfaceSelected }]} />
        <View style={[styles.profileLine, { width: '30%', backgroundColor: theme.surfaceSelected }]} />
      </View>
    </Animated.View>
  );
}

// One square tile of the profile post grid.
export function GridTileSkeleton() {
  const theme = useTheme();
  const animatedStyle = usePulse();
  return <Animated.View style={[styles.gridTile, { backgroundColor: theme.surfaceSelected }, animatedStyle]} />;
}

// A full 3-across row of grid tiles.
export function GridRowSkeleton() {
  return (
    <View style={styles.gridRow}>
      <GridTileSkeleton />
      <GridTileSkeleton />
      <GridTileSkeleton />
    </View>
  );
}

// Post-detail loading: the post card shape plus a few comment rows.
export function PostDetailSkeleton() {
  const theme = useTheme();
  const animatedStyle = usePulse();

  return (
    <View style={styles.postDetail}>
      <Animated.View style={[styles.postCard, { backgroundColor: theme.surface }, animatedStyle]}>
        <View style={styles.row}>
          <View style={[styles.postAvatar, { backgroundColor: theme.surfaceSelected }]} />
          <View style={styles.rowBody}>
            <View style={[styles.line, { width: '40%', backgroundColor: theme.surfaceSelected }]} />
            <View style={[styles.line, { width: '25%', backgroundColor: theme.surfaceSelected }]} />
          </View>
        </View>
        <View style={[styles.line, { width: '90%', backgroundColor: theme.surfaceSelected }]} />
        <View style={[styles.line, { width: '60%', backgroundColor: theme.surfaceSelected }]} />
      </Animated.View>
      <CommentRowSkeleton />
      <CommentRowSkeleton />
      <CommentRowSkeleton />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.two,
  },
  rowBody: {
    flex: 1,
    gap: Spacing.two,
  },
  line: {
    height: 12,
    borderRadius: Radius.small,
  },
  profileHeader: {
    gap: Spacing.three,
  },
  profileCover: {
    height: 220,
    marginHorizontal: -Spacing.four,
  },
  profileBody: {
    gap: Spacing.two,
  },
  profileAvatar: {
    width: 90,
    height: 90,
    borderRadius: Radius.pill,
    borderWidth: 3,
    marginTop: -Spacing.six,
  },
  profileLine: {
    height: 14,
    borderRadius: Radius.small,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 2,
  },
  gridTile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: Radius.small,
  },
  postDetail: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.four,
  },
  postCard: {
    borderRadius: Radius.large,
    padding: Spacing.three,
    gap: Spacing.two,
    ...CardShadow,
  },
  postAvatar: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
  },
});
