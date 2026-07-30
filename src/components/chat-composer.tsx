import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { VoiceRecorderButton } from '@/components/voice-recorder-button';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { type ChatMediaType, uploadChatMedia } from '@/lib/chat-media';
import { formatFileSize, MAX_DOCUMENT_BYTES, pickDocument, uploadDocument, type PickedDocument } from '@/lib/chat-documents';
import { lightHaptic } from '@/lib/haptics';
import { uploadVoiceNote } from '@/lib/voice-note';

// Conversational voice notes can run longer than a post/comment's —
// this matches the 5-minute cap set server-side in
// 0034_voice_notes_chat.sql (messages_audio_consistency_check /
// kuo_messages_audio_consistency_check).
const MAX_VOICE_NOTE_SECONDS = 300;

interface PendingMedia {
  uri: string;
  type: ChatMediaType;
}

interface ReplyPreview {
  authorName: string;
  snippet: string;
}

interface ChatComposerProps {
  folderId: string;
  placeholder: string;
  onSendText: (text: string) => Promise<boolean>;
  onSendMedia: (mediaPath: string, mediaType: ChatMediaType) => Promise<boolean>;
  onSendVoice: (audioUrl: string, durationSeconds: number) => Promise<boolean>;
  // Optional quote-reply context (DMs only — Kuo chat never passes
  // this, and its behavior is unchanged). The parent_message_id
  // itself stays with the caller's send closures; this is purely the
  // "Replying to …" banner plus its cancel button.
  replyTo?: ReplyPreview | null;
  onCancelReply?: () => void;
  // Optional game-launch button (tic-tac-toe, 0106) — only the DM
  // thread passes this; Kuo chat and threads never see the icon.
  onStartGame?: () => void;
  // Optional document sending (0107) — the attach sheet gains a
  // "Document" option when present. Both chat surfaces pass it.
  onSendDocument?: (path: string, name: string, size: number) => Promise<boolean>;
}

// A floating pill bar (shadow, no hairline border) rather than a flat
// bottom-anchored strip — reads as one deliberate "compose" object
// sitting on top of the conversation, matching the floating composer
// every mainstream chat app uses, instead of the plain full-width
// input bar this used to be.
function SendButton({ onPress, disabled, loading }: { onPress: () => void; disabled: boolean; loading: boolean }) {
  const theme = useTheme();
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        onPressIn={() => {
          scale.value = withTiming(0.88, { duration: 90 });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: 120 });
        }}
        accessibilityRole="button"
        accessibilityLabel="Send"
        accessibilityState={{ disabled, busy: loading }}
        style={[styles.sendButton, { backgroundColor: theme.accent, opacity: disabled ? 0.5 : 1 }]}>
        {loading ? (
          <ActivityIndicator size="small" color={theme.accentText} />
        ) : (
          <Ionicons name="arrow-up" size={18} color={theme.accentText} />
        )}
      </Pressable>
    </Animated.View>
  );
}

// Shared by both DM and Kuo chat (channel + thread) — a photo/video is
// always sent view-once, so there's nothing to toggle: pick, preview,
// send. Text and media are mutually exclusive per message, same as
// Snapchat/WhatsApp/Instagram's camera-first chat composer, rather
// than trying to attach a caption onto the same bubble.
export function ChatComposer({ folderId, placeholder, onSendText, onSendMedia, onSendVoice, replyTo, onCancelReply, onStartGame, onSendDocument }: ChatComposerProps) {
  const theme = useTheme();
  const { profile } = useAuth();
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<PendingMedia | null>(null);
  const [pendingDocument, setPendingDocument] = useState<PickedDocument | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Quoted-reply context banner — same accent-bar snippet treatment
  // the bubble's own quote block uses, so the two read as one feature.
  const replyBanner = replyTo ? (
    <View style={[styles.replyBanner, { backgroundColor: theme.surface }, CardShadow]}>
      <View style={[styles.replyBannerAccent, { backgroundColor: theme.accent }]} />
      <View style={styles.replyBannerText}>
        <ThemedText type="smallBold" numberOfLines={1}>
          Replying to {replyTo.authorName}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {replyTo.snippet}
        </ThemedText>
      </View>
      <Pressable
        onPress={onCancelReply}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Cancel reply">
        <Ionicons name="close-circle" size={22} color={theme.textSecondary} />
      </Pressable>
    </View>
  ) : null;

  async function handleVoiceRecorded(uri: string, durationSeconds: number) {
    if (!profile) return;
    setError(null);
    try {
      const url = await uploadVoiceNote(profile.upload_token, uri);
      const succeeded = await onSendVoice(url, durationSeconds);
      if (!succeeded) throw new Error('Could not send');
    } catch {
      setError('Could not send voice note, please try again');
    }
  }

  async function handleSendText() {
    if (!draft.trim() || isSending) return;
    lightHaptic();
    setIsSending(true);
    const succeeded = await onSendText(draft.trim());
    setIsSending(false);
    if (succeeded) setDraft('');
  }

  function handlePickedAsset(result: ImagePicker.ImagePickerResult) {
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setError(null);
    setPendingMedia({ uri: asset.uri, type: asset.type === 'video' ? 'video' : 'image' });
  }

  async function handleOpenCamera() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Camera access is needed to take a photo or video');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images', 'videos'], quality: 0.7 });
    handlePickedAsset(result);
  }

  async function handleOpenLibrary() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library access is needed to send a photo or video');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.7 });
    handlePickedAsset(result);
  }

  function openAttachSheet() {
    showActionSheet({
      title: 'Attach',
      message: 'Photos and videos disappear after one view; documents stay.',
      options: [
        { label: 'Take Photo or Video', onPress: handleOpenCamera },
        { label: 'Choose from Library', onPress: handleOpenLibrary },
        ...(onSendDocument ? [{ label: 'Send a Document', onPress: handlePickDocument }] : []),
      ],
    });
  }

  async function handlePickDocument() {
    if (!onSendDocument) return;
    try {
      const doc = await pickDocument();
      if (!doc) return;
      if (doc.size > MAX_DOCUMENT_BYTES) {
        setError('That file is too large — 25 MB max');
        return;
      }
      setError(null);
      setPendingDocument(doc);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open documents');
    }
  }

  async function handleSendPendingDocument() {
    if (!pendingDocument || !onSendDocument || isSending) return;
    lightHaptic();
    setIsSending(true);
    setError(null);
    try {
      const path = await uploadDocument(folderId, pendingDocument);
      const succeeded = await onSendDocument(path, pendingDocument.name, pendingDocument.size);
      if (!succeeded) throw new Error('Could not send');
      setPendingDocument(null);
    } catch {
      setError('Could not send, please try again');
    } finally {
      setIsSending(false);
    }
  }

  async function handleSendPendingMedia() {
    if (!pendingMedia || isSending) return;
    lightHaptic();
    setIsSending(true);
    setError(null);
    try {
      const path = await uploadChatMedia(folderId, pendingMedia.uri, pendingMedia.type);
      const succeeded = await onSendMedia(path, pendingMedia.type);
      if (!succeeded) throw new Error('Could not send');
      setPendingMedia(null);
    } catch {
      setError('Could not send, please try again');
    } finally {
      setIsSending(false);
    }
  }

  if (pendingDocument) {
    return (
      <View style={styles.wrap}>
        {replyBanner}
        <View style={[styles.composer, { backgroundColor: theme.surface }, CardShadow]}>
          <View style={[styles.previewRow, { backgroundColor: theme.surfaceSelected }]}>
            <View style={[styles.previewThumb, styles.previewVideoThumb, { backgroundColor: theme.border }]}>
              <Ionicons name="document-outline" size={20} color={theme.textSecondary} />
            </View>
            <ThemedText type="small" themeColor="textSecondary" style={styles.previewLabel} numberOfLines={1}>
              {pendingDocument.name}
              {formatFileSize(pendingDocument.size) ? ` · ${formatFileSize(pendingDocument.size)}` : ''}
            </ThemedText>
            <Pressable
              onPress={() => setPendingDocument(null)}
              disabled={isSending}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Remove attachment">
              <Ionicons name="close-circle" size={22} color={theme.textSecondary} />
            </Pressable>
          </View>
          <SendButton onPress={handleSendPendingDocument} disabled={isSending} loading={isSending} />
        </View>
      </View>
    );
  }

  if (pendingMedia) {
    return (
      <View style={styles.wrap}>
        {replyBanner}
        <View style={[styles.composer, { backgroundColor: theme.surface }, CardShadow]}>
          <View style={[styles.previewRow, { backgroundColor: theme.surfaceSelected }]}>
            {pendingMedia.type === 'image' ? (
              <Image source={{ uri: pendingMedia.uri }} style={styles.previewThumb} contentFit="cover" />
            ) : (
              <View style={[styles.previewThumb, styles.previewVideoThumb, { backgroundColor: theme.border }]}>
                <Ionicons name="videocam" size={20} color={theme.textSecondary} />
              </View>
            )}
            <ThemedText type="small" themeColor="textSecondary" style={styles.previewLabel}>
              {pendingMedia.type === 'image' ? 'Photo' : 'Video'} · view once
            </ThemedText>
            <Pressable
              onPress={() => setPendingMedia(null)}
              disabled={isSending}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Remove attachment">
              <Ionicons name="close-circle" size={22} color={theme.textSecondary} />
            </Pressable>
          </View>
          <SendButton onPress={handleSendPendingMedia} disabled={isSending} loading={isSending} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {replyBanner}
      {error ? (
        <ThemedText type="small" themeColor="danger" style={styles.error}>
          {error}
        </ThemedText>
      ) : null}
      <View style={[styles.composer, { backgroundColor: theme.surface }, CardShadow]}>
        {onStartGame ? (
          <Pressable
            onPress={onStartGame}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Start a tic-tac-toe game"
            style={[styles.attachButton, { backgroundColor: theme.surfaceSelected }]}>
            <Ionicons name="game-controller-outline" size={20} color={theme.textSecondary} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={openAttachSheet}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Attach a photo, video, or document"
          style={[styles.attachButton, { backgroundColor: theme.surfaceSelected }]}>
          <Ionicons name="add" size={24} color={theme.textSecondary} />
        </Pressable>
        <TextInput
          placeholder={placeholder}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={placeholder}
          style={[styles.input, { color: theme.text }]}
          value={draft}
          onChangeText={setDraft}
          multiline
        />
        {draft.trim() ? (
          <SendButton onPress={handleSendText} disabled={isSending} loading={false} />
        ) : (
          <VoiceRecorderButton onRecorded={handleVoiceRecorded} maxDurationSeconds={MAX_VOICE_NOTE_SECONDS} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  error: {
    paddingHorizontal: Spacing.two,
    paddingBottom: Spacing.one,
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    marginBottom: Spacing.two,
  },
  replyBannerAccent: {
    width: 3,
    alignSelf: 'stretch',
    borderRadius: Radius.pill,
  },
  replyBannerText: {
    flex: 1,
    gap: 1,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
  },
  attachButton: {
    width: 34,
    height: 34,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    fontSize: 15,
    maxHeight: 100,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.pill,
    padding: Spacing.two,
  },
  previewThumb: {
    width: 40,
    height: 40,
    borderRadius: Radius.medium,
  },
  previewVideoThumb: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewLabel: {
    flex: 1,
  },
});
