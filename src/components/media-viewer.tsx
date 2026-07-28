import { Ionicons } from '@expo/vector-icons';
import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getChatMediaSignedUrl } from '@/lib/chat-media';

interface MediaViewerProps {
  path: string;
  mediaType: 'image' | 'video';
  // Omitted for the sender's own preview — opening your own send
  // doesn't consume anyone's one-time view.
  onConsume?: () => void;
  onClose: () => void;
}

// Full-screen, not a screen route — this is the "reveal" moment for a
// view-once photo/video, so it stays a modal overlay on top of
// whatever chat screen opened it rather than a navigable route (no
// back button to reopen it, no way to screenshot-and-share the route).
export function MediaViewer({ path, mediaType, onConsume, onClose }: MediaViewerProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    getChatMediaSignedUrl(path)
      .then((url) => {
        if (!isMounted) return;
        setSignedUrl(url);
        onConsume?.();
      })
      .catch(() => {
        if (isMounted) setError('This is no longer available.');
      });
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  return (
    <Modal visible animationType="fade" transparent={false} onRequestClose={onClose}>
      <View style={styles.container}>
        {error ? (
          <View style={styles.centered}>
            <Ionicons name="eye-off-outline" size={32} color="#ffffff" />
            <ThemedText type="default" style={styles.errorText}>
              {error}
            </ThemedText>
          </View>
        ) : !signedUrl ? (
          <ActivityIndicator color="#ffffff" style={styles.centered} />
        ) : mediaType === 'video' ? (
          <VideoContent url={signedUrl} onEnd={onClose} />
        ) : (
          <Image source={{ uri: signedUrl }} style={StyleSheet.absoluteFill} contentFit="contain" />
        )}

        <SafeAreaView style={styles.closeWrap} pointerEvents="box-none">
          <Pressable onPress={onClose} hitSlop={12} style={styles.closeButton}>
            <Ionicons name="close" size={24} color="#ffffff" />
          </Pressable>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

// expo-video's native module isn't present in every Expo Go build
// (confirmed missing in the 57.0.5 client despite the JS package
// installing and typechecking fine) — a static top-level `import`
// throws the moment THIS FILE loads, which took down every chat
// screen, even for plain photos and text, since media-viewer.tsx is
// imported unconditionally by both chat screens. Deferring the
// require to here, inside a try/catch, contains that failure to "this
// one video can't play" instead of crashing the whole app. A custom
// dev build (rather than Expo Go) will have the native module and
// this path won't be hit.
function VideoContent({ url, onEnd }: { url: string; onEnd: () => void }) {
  const [videoModule, setVideoModule] = useState<typeof import('expo-video') | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      setVideoModule(require('expo-video'));
    } catch {
      setUnavailable(true);
    }
  }, []);

  if (unavailable) {
    return (
      <View style={styles.centered}>
        <Ionicons name="videocam-off-outline" size={32} color="#ffffff" />
        <ThemedText type="default" style={styles.errorText}>
          Video playback isn’t available in this build.
        </ThemedText>
      </View>
    );
  }

  if (!videoModule) return <ActivityIndicator color="#ffffff" style={styles.centered} />;

  return <VideoPlayerContent url={url} onEnd={onEnd} videoModule={videoModule} />;
}

function VideoPlayerContent({
  url,
  onEnd,
  videoModule,
}: {
  url: string;
  onEnd: () => void;
  videoModule: typeof import('expo-video');
}) {
  const { useVideoPlayer, VideoView } = videoModule;
  const player = useVideoPlayer(url, (p) => {
    p.play();
  });

  useEventListener(player, 'playToEnd', onEnd);

  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  errorText: {
    color: '#ffffff',
    textAlign: 'center',
    paddingHorizontal: Spacing.five,
  },
  closeWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
  },
  closeButton: {
    margin: Spacing.three,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
});
