import { Ionicons } from '@expo/vector-icons';
import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { EventMediaItem } from '@/types/database';

// Matches the detail screen's own content padding (Spacing.four on
// both sides) — each carousel "page" fills exactly the same width the
// single photo used to occupy, not the raw screen width, so it stays
// inset with rounded corners instead of going edge-to-edge.
const CAROUSEL_WIDTH = Dimensions.get('window').width - Spacing.four * 2;

// Video behavior here deliberately matches what's already established
// in Kuo chat/DMs (MediaViewer) and Stories: autoplay with sound, no
// mute toggle — neither of those ever mutes. The one real adaptation
// needed for a carousel specifically (as opposed to a single full-
// screen video) is play/pause driven by which item is actually
// visible, since every item exists in the tree at once, just
// off-screen — MediaViewer/Stories never had to solve that, they only
// ever show one video at a time to begin with.
export function EventMediaCarousel({ items }: { items: EventMediaItem[] }) {
  const theme = useTheme();
  const [activeIndex, setActiveIndex] = useState(0);

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const index = Math.round(event.nativeEvent.contentOffset.x / CAROUSEL_WIDTH);
    if (index !== activeIndex) setActiveIndex(index);
  }

  if (items.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <FlatList
        data={items}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item.id}
        onScroll={handleScroll}
        scrollEventThrottle={32}
        getItemLayout={(_, index) => ({ length: CAROUSEL_WIDTH, offset: CAROUSEL_WIDTH * index, index })}
        renderItem={({ item, index }) =>
          item.media_type === 'video' ? (
            <CarouselVideo url={item.media_url} thumbnailUrl={item.thumbnail_url} isActive={index === activeIndex} />
          ) : (
            <Image source={{ uri: item.media_url }} style={styles.media} contentFit="cover" />
          )
        }
      />

      {items.length > 1 ? (
        <View style={styles.dotsRow}>
          {items.map((item, index) => (
            <View
              key={item.id}
              style={[
                styles.dot,
                { backgroundColor: index === activeIndex ? theme.accent : 'rgba(255,255,255,0.55)' },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

// Same deferred-require pattern as media-viewer.tsx/story/[authorId].tsx
// — contains a missing expo-video native module to "this one video
// falls back to a blank frame" instead of crashing the whole screen.
// A missing native module is a genuinely different situation from a
// video that's present but fails to load/play, though — that second
// case (bad file, unsupported codec, network hiccup) used to look
// identical to this fallback: a plain black rectangle, no explanation.
// CarouselVideoPlayer below now tells the two apart.
function CarouselVideo({
  url,
  thumbnailUrl,
  isActive,
}: {
  url: string;
  thumbnailUrl: string | null;
  isActive: boolean;
}) {
  let videoModule: typeof import('expo-video') | null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    videoModule = require('expo-video');
  } catch {
    videoModule = null;
  }

  if (!videoModule) return <View style={[styles.media, styles.videoFallback]} />;

  return <CarouselVideoPlayer url={url} thumbnailUrl={thumbnailUrl} isActive={isActive} videoModule={videoModule} />;
}

function CarouselVideoPlayer({
  url,
  thumbnailUrl,
  isActive,
  videoModule,
}: {
  url: string;
  thumbnailUrl: string | null;
  isActive: boolean;
  videoModule: typeof import('expo-video');
}) {
  const { useVideoPlayer, VideoView } = videoModule;
  const [status, setStatus] = useState<import('expo-video').VideoPlayerStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Tracks the viewer's own play/pause choice separately from `status`
  // — without this, pausing right as a `statusChange` event lands
  // (e.g. a mid-buffer refresh) could otherwise get silently
  // overridden by the isActive-driven autoplay effect below.
  const [isPaused, setIsPaused] = useState(false);
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
  });

  useEventListener(player, 'statusChange', ({ status: nextStatus, error }) => {
    setStatus(nextStatus);
    setErrorMessage(nextStatus === 'error' ? (error?.message ?? 'Playback failed') : null);
  });

  // Every item in the carousel has its own player instance (mounted
  // whether or not it's currently visible), so play/pause has to be
  // driven explicitly by which page is active — unlike Stories/
  // MediaViewer, which always autoplay on mount because there's only
  // ever the one video on screen to begin with.
  useEffect(() => {
    if (isActive && !isPaused) player.play();
    else player.pause();
  }, [isActive, isPaused, player]);

  useEventListener(player, 'playToEnd', () => {
    if (isActive && !isPaused) player.play();
  });

  function retry() {
    setIsPaused(false);
    player.replace(url);
  }

  const showPoster = status === 'idle' || status === 'loading';
  const showPlayButton = status === 'readyToPlay' && (isPaused || !isActive);

  return (
    <Pressable
      style={styles.media}
      disabled={status === 'error'}
      onPress={() => setIsPaused((current) => !current)}>
      <VideoView player={player} style={styles.media} contentFit="cover" nativeControls={false} />

      {showPoster ? (
        <View style={[StyleSheet.absoluteFill, styles.mediaOverlay]}>
          {thumbnailUrl ? (
            <Image source={{ uri: thumbnailUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : null}
          {status === 'loading' ? <ActivityIndicator color="#ffffff" /> : null}
        </View>
      ) : null}

      {status === 'error' ? (
        <View style={[StyleSheet.absoluteFill, styles.mediaOverlay]}>
          <Ionicons name="alert-circle-outline" size={28} color="#ffffff" />
          <ThemedText type="small" style={styles.errorText}>
            {errorMessage}
          </ThemedText>
          <Pressable onPress={retry} style={styles.retryButton} hitSlop={8}>
            <ThemedText type="smallBold" style={styles.retryButtonText}>
              Retry
            </ThemedText>
          </Pressable>
        </View>
      ) : null}

      {showPlayButton ? (
        <View style={[StyleSheet.absoluteFill, styles.mediaOverlay]} pointerEvents="none">
          <View style={styles.playButton}>
            <Ionicons name="play" size={22} color="#ffffff" />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.two,
  },
  media: {
    width: CAROUSEL_WIDTH,
    height: 200,
    borderRadius: Radius.large,
    overflow: 'hidden',
  },
  videoFallback: {
    backgroundColor: '#000000',
  },
  mediaOverlay: {
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  errorText: {
    color: '#ffffff',
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  retryButtonText: {
    color: '#14232E',
  },
  playButton: {
    width: 48,
    height: 48,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignSelf: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
