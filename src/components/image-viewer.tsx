import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { Modal, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';

// A plain-URL full-screen viewer — media-viewer.tsx's MediaViewer is
// built specifically for private chat-media paths that need signing;
// a post's image_url is already public, so this is a lighter sibling
// rather than overloading that component with a second mode.
export function ImageViewer({ url, onClose }: { url: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={!!url} transparent animationType="fade" onRequestClose={onClose}>
      <StatusBar style="light" />
      <Pressable style={styles.backdrop} onPress={onClose}>
        {url ? <Image source={{ uri: url }} style={styles.image} contentFit="contain" /> : null}
        <Pressable onPress={onClose} hitSlop={12} style={[styles.close, { top: insets.top + Spacing.two }]}>
          <Ionicons name="close" size={28} color="#ffffff" />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  close: {
    position: 'absolute',
    right: Spacing.three,
    padding: Spacing.two,
  },
});
