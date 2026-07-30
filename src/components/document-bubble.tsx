import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/ui/toast';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatFileSize, getDocumentSignedUrl } from '@/lib/chat-documents';
import { captureException } from '@/lib/sentry';

// Document message card (0107) — filename, type icon, size, tap to
// open. Persistent (unlike view-once media): every open mints a fresh
// signed URL, and the chat_document_can_view storage gate re-checks
// membership on every mint.
export function DocumentBubble({
  path,
  name,
  size,
  isMine,
  onLongPress,
}: {
  path: string;
  name: string;
  size: number | null;
  isMine: boolean;
  onLongPress?: () => void;
}) {
  const theme = useTheme();
  const [isOpening, setIsOpening] = useState(false);

  const extension = name.includes('.') ? (name.split('.').pop() ?? '').toUpperCase() : '';
  const iconByExtension: Record<string, keyof typeof Ionicons.glyphMap> = {
    PDF: 'document-text-outline',
    DOC: 'document-outline',
    DOCX: 'document-outline',
    PPT: 'easel-outline',
    PPTX: 'easel-outline',
    XLS: 'grid-outline',
    XLSX: 'grid-outline',
    TXT: 'document-outline',
  };
  const icon = iconByExtension[extension] ?? 'document-outline';

  async function handleOpen() {
    if (isOpening) return;
    setIsOpening(true);
    try {
      const { data, error } = await getDocumentSignedUrl(path);
      if (error || !data?.signedUrl) throw error ?? new Error('Could not open file');
      await WebBrowser.openBrowserAsync(data.signedUrl);
    } catch (e) {
      captureException(e instanceof Error ? e : new Error(String(e)));
      showToast({ message: 'Couldn’t open that document, please try again', tone: 'danger' });
    } finally {
      setIsOpening(false);
    }
  }

  return (
    <Pressable
      onPress={handleOpen}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${name}, document, tap to open`}
      style={[styles.card, CardShadow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.iconBox, { backgroundColor: theme.surfaceSelected }]}>
        {isOpening ? (
          <ActivityIndicator size="small" color={theme.accent} />
        ) : (
          <Ionicons name={icon} size={22} color={theme.accent} />
        )}
      </View>
      <View style={styles.textColumn}>
        <ThemedText type="smallBold" numberOfLines={2}>
          {name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {[extension || null, size ? formatFileSize(size) : null, isMine ? 'Document' : 'Document · tap to open']
            .filter(Boolean)
            .join(' · ')}
        </ThemedText>
      </View>
      <Ionicons name="download-outline" size={18} color={theme.textSecondary} />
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
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textColumn: {
    flex: 1,
    gap: 2,
  },
});
