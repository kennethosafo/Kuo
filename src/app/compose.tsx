import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { CategoryPicker } from '@/components/ui/category-picker';
import { VoiceNoteBubble } from '@/components/voice-note-bubble';
import { VoiceRecorderButton } from '@/components/voice-recorder-button';
import { Radius, Spacing } from '@/constants/theme';
import { getCategoryMeta } from '@/constants/post-categories';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { IMAGE_PRESETS, optimizeImage } from '@/lib/image-optimizer';
import { safeBack } from '@/lib/navigation';
import { anonymousUploadPath, uploadPath } from '@/lib/storage-path';
import { supabase } from '@/lib/supabase';
import { uploadVoiceNote } from '@/lib/voice-note';
import type { LostOrFound, PostCategory } from '@/types/database';

const MAX_LENGTH = 2000;
// A post attachment, not a conversation — shorter cap than chat's
// 5-minute limit, matches posts_audio_consistency_check in
// 0035_voice_notes_posts_comments.sql.
const MAX_VOICE_NOTE_SECONDS = 120;

export default function ComposeScreen() {
  const theme = useTheme();
  const { session, profile } = useAuth();
  const { communityId, communityName, postId } = useLocalSearchParams<{
    communityId?: string;
    communityName?: string;
    postId?: string;
  }>();
  const isEditMode = !!postId;

  const [category, setCategory] = useState<PostCategory>('general');
  const [lostOrFound, setLostOrFound] = useState<LostOrFound>('lost');
  const [content, setContent] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<{ uri: string; durationSeconds: number } | null>(null);
  const [isPollMode, setIsPollMode] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingPost, setIsLoadingPost] = useState(isEditMode);

  const categoryMeta = getCategoryMeta(category);
  const effectiveIsAnonymous = categoryMeta.forcesAnonymous || isAnonymous;

  const initial = (profile?.full_name ?? 'S').charAt(0).toUpperCase();

  // Prefill from the existing post when editing. feed_posts is the
  // only readable path to a post at all (posts itself has no SELECT
  // policy — see 0080's header comment), which conveniently already
  // has every field this form needs.
  useEffect(() => {
    if (!postId) return;
    supabase
      .from('feed_posts')
      .select('content, image_url, is_anonymous, category, lost_or_found, poll_options, audio_url, audio_duration_seconds')
      .eq('id', postId)
      .single()
      .then(({ data }) => {
        if (!data) {
          setError('Could not load this Kasa');
          setIsLoadingPost(false);
          return;
        }
        setContent(data.content ?? '');
        setImageUri(data.image_url);
        setIsAnonymous(data.is_anonymous);
        setCategory(data.category);
        if (data.lost_or_found) setLostOrFound(data.lost_or_found);
        if (data.poll_options) {
          setIsPollMode(true);
          setPollOptions(data.poll_options);
        }
        if (data.audio_url) {
          setVoiceNote({ uri: data.audio_url, durationSeconds: data.audio_duration_seconds ?? 0 });
        }
        setIsLoadingPost(false);
      });
  }, [postId]);

  async function pickImage() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library access is needed to attach an image');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
    });

    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
      setVoiceNote(null);
    }
  }

  // Poll, photo, and voice note are mutually exclusive (one attachment
  // slot, enforced server-side too — see posts_audio_consistency_check
  // in 0035_voice_notes_posts_comments.sql) — turning one on clears the
  // others rather than trying to support combinations at once.
  function togglePollMode() {
    setIsPollMode((current) => !current);
    setImageUri(null);
    setVoiceNote(null);
  }

  function handleVoiceRecorded(uri: string, durationSeconds: number) {
    setVoiceNote({ uri, durationSeconds });
    setImageUri(null);
    setIsPollMode(false);
  }

  function updatePollOption(index: number, value: string) {
    setPollOptions((current) => current.map((option, i) => (i === index ? value : option)));
  }

  function addPollOption() {
    setPollOptions((current) => (current.length < 4 ? [...current, ''] : current));
  }

  function removePollOption(index: number) {
    setPollOptions((current) => (current.length > 2 ? current.filter((_, i) => i !== index) : current));
  }

  async function uploadImage(): Promise<string> {
    // Compress before upload — the raw camera file is multi-MB and the
    // feed renders it into small boxes anyway. No-op passthrough until
    // the next native rebuild adds expo-image-manipulator — see
    // image-optimizer.ts.
    const optimized = await optimizeImage(imageUri!, IMAGE_PRESETS.FEED_IMAGE);
    const response = await fetch(optimized.uri);
    const blob = await response.blob();
    const extension = optimized.uri.split('.').pop() ?? 'jpg';
    // Anonymous posts go to the identity-free 'anon' folder — your
    // upload_token is learnable from your public avatar URL, so a
    // token-prefixed photo on an "anonymous" post names its author
    // (0090_anonymous_media_deanonymization.sql).
    const path = effectiveIsAnonymous
      ? anonymousUploadPath(extension)
      : uploadPath(profile!.upload_token, extension);

    const { error: uploadError } = await supabase.storage
      .from('post-images')
      .upload(path, blob, { contentType: blob.type || optimized.contentType || 'image/jpeg' });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from('post-images').getPublicUrl(path);
    return data.publicUrl;
  }

  async function handlePost() {
    // Content is otherwise required, but a voice note can stand alone
    // — same as chat, per live testing: forcing a caption just to post
    // a recording broke the "hold, speak, release, done" flow.
    if (!session || (!content.trim() && !voiceNote)) return;

    const trimmedOptions = pollOptions.map((option) => option.trim()).filter(Boolean);
    if (isPollMode && trimmedOptions.length < 2) {
      setError('Add at least 2 poll options');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      // In edit mode, imageUri/voiceNote start out holding the
      // existing remote URL (prefilled above) — only re-upload if the
      // user actually picked/recorded something new, i.e. it's a
      // local file path rather than the http(s) URL already sitting
      // in storage. Exception: a remote image URL containing your own
      // upload_token must ALSO be re-uploaded (to the 'anon' folder)
      // when the post is anonymous — otherwise the token in the URL
      // identifies the "anonymous" author (0090).
      const mustReuploadForAnonymity =
        effectiveIsAnonymous && !!imageUri?.includes(profile!.upload_token);
      const image_url = imageUri
        ? imageUri.startsWith('http') && !mustReuploadForAnonymity
          ? imageUri
          : await uploadImage()
        : null;
      const audio_url = voiceNote
        ? voiceNote.uri.startsWith('http')
          ? voiceNote.uri
          : await uploadVoiceNote(profile!.upload_token, voiceNote.uri)
        : null;

      if (isEditMode) {
        const { error: updateError } = await supabase.rpc('update_post', {
          target_post_id: postId!,
          new_content: content.trim() || null,
          new_image_url: image_url,
          new_is_anonymous: effectiveIsAnonymous,
          new_category: category,
          new_lost_or_found: category === 'lost_and_found' ? lostOrFound : null,
          new_poll_options: isPollMode ? trimmedOptions : null,
          new_audio_url: audio_url,
          new_audio_duration_seconds: voiceNote ? voiceNote.durationSeconds : null,
        });

        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase.from('posts').insert({
          content: content.trim() || null,
          image_url,
          is_anonymous: effectiveIsAnonymous,
          category,
          lost_or_found: category === 'lost_and_found' ? lostOrFound : null,
          poll_options: isPollMode ? trimmedOptions : null,
          community_id: communityId ?? null,
          audio_url,
          audio_duration_seconds: voiceNote ? voiceNote.durationSeconds : null,
        });

        if (insertError) throw insertError;
      }

      safeBack('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong, please try again');
    } finally {
      setIsSubmitting(false);
    }
  }

  const remaining = MAX_LENGTH - content.length;
  const validPollOptionCount = pollOptions.filter((option) => option.trim()).length;
  const canPost =
    (!!content.trim() || !!voiceNote) && !isSubmitting && (!isPollMode || validPollOptionCount >= 2);

  if (isLoadingPost) {
    return (
      <SafeAreaView style={[styles.safeArea, styles.centered, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.accent} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={styles.topBar}>
          <Pressable onPress={() => safeBack('/')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={26} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={handlePost}
            disabled={!canPost}
            accessibilityRole="button"
            accessibilityLabel={isEditMode ? 'Save Kasa' : 'Post Kasa'}
            accessibilityState={{ disabled: !canPost, busy: isSubmitting }}
            style={[styles.postButton, { backgroundColor: theme.accent, opacity: canPost ? 1 : 0.5 }]}>
            {isSubmitting ? (
              <ActivityIndicator size="small" color={theme.accentText} />
            ) : (
              <ThemedText type="smallBold" style={{ color: theme.accentText }}>
                {isEditMode ? 'Save' : 'Kasa'}
              </ThemedText>
            )}
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}>
          {!isEditMode && communityId && communityName ? (
            <View style={[styles.communityChip, { backgroundColor: theme.surfaceSelected }]}>
              <Ionicons name="people" size={14} color={theme.accent} />
              <ThemedText type="small" themeColor="accentStrong" style={{ fontWeight: '600' }}>
                Posting in {communityName}
              </ThemedText>
            </View>
          ) : null}

          <CategoryPicker value={category} onChange={setCategory} />

          {category === 'lost_and_found' ? (
            <View style={styles.lostFoundRow}>
              {(['lost', 'found'] as const).map((value) => {
                const selected = lostOrFound === value;
                return (
                  <Pressable
                    key={value}
                    onPress={() => setLostOrFound(value)}
                    style={[
                      styles.lostFoundChip,
                      {
                        backgroundColor: selected ? theme.accent : theme.surface,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}>
                    <ThemedText
                      type="small"
                      style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                      {value === 'lost' ? 'Lost' : 'Found'}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <View style={styles.composerRow}>
            <View style={[styles.avatarRing, { borderColor: theme.accent }]}>
              <View style={[styles.avatar, { backgroundColor: theme.surfaceSelected }]}>
                <ThemedText type="smallBold">{initial}</ThemedText>
              </View>
            </View>

            <View style={styles.inputColumn}>
              <TextInput
                multiline
                placeholder={categoryMeta.placeholder}
                placeholderTextColor={theme.textSecondary}
                style={[styles.input, { color: theme.text }]}
                value={content}
                onChangeText={(text) => setContent(text.slice(0, MAX_LENGTH))}
                autoFocus
              />

              {imageUri ? (
                <View style={styles.imagePreviewWrap}>
                  <Image source={{ uri: imageUri }} style={styles.imagePreview} contentFit="cover" />
                  <Pressable
                    onPress={() => setImageUri(null)}
                    style={[styles.removeImage, { backgroundColor: theme.background }]}
                    hitSlop={8}>
                    <Ionicons name="close" size={16} color={theme.text} />
                  </Pressable>
                </View>
              ) : null}

              {voiceNote ? (
                <View style={styles.voiceNotePreviewWrap}>
                  <VoiceNoteBubble url={voiceNote.uri} durationSeconds={voiceNote.durationSeconds} tone="neutral" />
                  <Pressable
                    onPress={() => setVoiceNote(null)}
                    style={[styles.removeImage, { backgroundColor: theme.background }]}
                    hitSlop={8}>
                    <Ionicons name="close" size={16} color={theme.text} />
                  </Pressable>
                </View>
              ) : null}

              {isPollMode ? (
                <View style={styles.pollOptionsWrap}>
                  {pollOptions.map((option, index) => (
                    <View key={index} style={styles.pollOptionRow}>
                      <TextInput
                        placeholder={`Option ${index + 1}`}
                        placeholderTextColor={theme.textSecondary}
                        style={[
                          styles.pollOptionInput,
                          { backgroundColor: theme.surfaceSelected, color: theme.text },
                        ]}
                        value={option}
                        onChangeText={(text) => updatePollOption(index, text)}
                        maxLength={60}
                      />
                      {pollOptions.length > 2 ? (
                        <Pressable onPress={() => removePollOption(index)} hitSlop={8}>
                          <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
                        </Pressable>
                      ) : null}
                    </View>
                  ))}

                  {pollOptions.length < 4 ? (
                    <Pressable onPress={addPollOption} style={styles.addOptionRow}>
                      <Ionicons name="add-circle-outline" size={18} color={theme.accent} />
                      <ThemedText type="small" themeColor="accentStrong">
                        Add option
                      </ThemedText>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          </View>

          <View style={[styles.toolbar, { borderTopColor: theme.border }]}>
            <View style={styles.toolbarIcons}>
              {!isPollMode && !voiceNote ? (
                <Pressable onPress={pickImage} hitSlop={8}>
                  <Ionicons name="image-outline" size={22} color={theme.accent} />
                </Pressable>
              ) : null}
              <Pressable onPress={togglePollMode} hitSlop={8}>
                <Ionicons
                  name="stats-chart-outline"
                  size={22}
                  color={isPollMode ? theme.accent : theme.textSecondary}
                />
              </Pressable>
              {/* Hidden for forced-anonymous categories and the manual
                  anonymous toggle — a voice recording carries an
                  identifiable voice, the same identity-risk logic that
                  already applies to everything else on these posts. */}
              {!effectiveIsAnonymous && !isPollMode && !imageUri ? (
                <VoiceRecorderButton
                  onRecorded={handleVoiceRecorded}
                  maxDurationSeconds={MAX_VOICE_NOTE_SECONDS}
                  overlayDirection="right"
                />
              ) : null}
            </View>

            {remaining < 200 ? (
              <ThemedText type="small" themeColor={remaining < 0 ? 'danger' : 'textSecondary'}>
                {remaining}
              </ThemedText>
            ) : null}
          </View>

          {categoryMeta.forcesAnonymous ? (
            <View style={styles.forcedAnonymousRow}>
              <Ionicons name="eye-off-outline" size={18} color={theme.accent} />
              <ThemedText type="small" themeColor="accentStrong">
                {categoryMeta.label} Kasa are always anonymous — your name won&apos;t be shown
              </ThemedText>
            </View>
          ) : (
            <View style={styles.toggleRow}>
              <View style={{ gap: 2 }}>
                <ThemedText type="smallBold">Kasa anonymously</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Your name won&apos;t be shown on this Kasa
                </ThemedText>
              </View>
              <Switch
                value={isAnonymous}
                onValueChange={setIsAnonymous}
                trackColor={{ true: theme.accent, false: theme.surfaceSelected }}
              />
            </View>
          )}

          {error ? (
            <ThemedText type="small" themeColor="danger">
              {error}
            </ThemedText>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  postButton: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    minWidth: 72,
    alignItems: 'center',
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
  },
  composerRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  avatarRing: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputColumn: {
    flex: 1,
    gap: Spacing.two,
  },
  input: {
    fontSize: 18,
    lineHeight: 26,
    minHeight: 120,
    textAlignVertical: 'top',
  },
  imagePreviewWrap: {
    alignSelf: 'flex-start',
  },
  imagePreview: {
    width: 140,
    height: 140,
    borderRadius: Radius.medium,
  },
  voiceNotePreviewWrap: {
    alignSelf: 'flex-start',
  },
  removeImage: {
    position: 'absolute',
    top: -8,
    right: -8,
    borderRadius: Radius.pill,
    padding: 4,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toolbarIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
  },
  pollOptionsWrap: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  pollOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  pollOptionInput: {
    flex: 1,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 15,
  },
  addOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    alignSelf: 'flex-start',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lostFoundRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  lostFoundChip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  forcedAnonymousRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  communityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: 6,
  },
});
