import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { SchoolPicker } from '@/components/ui/school-picker';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { generateLocalVideoThumbnail, insertEventMediaRequest, uploadEventMediaItem, type EventMediaType } from '@/lib/event-media';
import { createEventRequest } from '@/lib/events';
import { formatEventDateTime } from '@/lib/format-time';
import { safeBack } from '@/lib/navigation';

const HOUR_MS = 60 * 60 * 1000;
// Matches Instagram's own carousel cap exactly — the explicit
// reference pattern this whole feature is modeled on.
const MAX_MEDIA_ITEMS = 10;
// Reuses Stories' existing video-length cap (story-camera.tsx) rather
// than inventing a separate limit — the picker can't trim a video
// pulled from the library the way the in-app camera caps a fresh
// recording, so this is enforced by rejecting anything longer after
// selection instead.
const MAX_VIDEO_SECONDS = 20;
// Kept safely under Storage's 50MiB bucket limit (supabase/config.toml)
// rather than matching it exactly — decimal MB vs binary MiB plus
// upload overhead means a file sitting right at 50MiB could still
// bounce off the real ceiling even after passing this check.
const MAX_MEDIA_SIZE_BYTES = 50 * 1000 * 1000;

interface SelectedMedia {
  uri: string;
  type: EventMediaType;
  // What actually gets rendered in the picker preview — the file
  // itself for an image, or a real extracted frame for a video
  // (generateLocalVideoThumbnail), not a generic placeholder icon.
  previewUri: string;
}

export default function CreateEventScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { profile } = useAuth();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  // Defaults to the creator's own school (the common case) but is a
  // genuine picker field now, not server-derived — see
  // 0032_events_discovery.sql for why that trust boundary moved.
  const [school, setSchool] = useState<string | null>(profile?.school ?? null);
  const [registrationUrl, setRegistrationUrl] = useState('');
  const descriptionRef = useRef<TextInput>(null);
  const locationRef = useRef<TextInput>(null);
  const registrationUrlRef = useRef<TextInput>(null);
  const [media, setMedia] = useState<SelectedMedia[]>([]);
  const [isPickingMedia, setIsPickingMedia] = useState(false);
  const [startTime, setStartTime] = useState(() => new Date(Date.now() + HOUR_MS));
  const [endTime, setEndTime] = useState<Date | null>(null);
  const [activePicker, setActivePicker] = useState<'start' | 'end' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function pickMedia() {
    if (media.length >= MAX_MEDIA_ITEMS) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library access is needed to attach photos or videos');
      return;
    }

    // allowsEditing is mutually exclusive with allowsMultipleSelection
    // (the crop UI can't handle a multi-item selection), so this
    // deliberately doesn't crop — unlike the old single-photo flow.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_MEDIA_ITEMS - media.length,
      quality: 0.7,
    });

    if (result.canceled || result.assets.length === 0) return;

    setIsPickingMedia(true);
    setError(null);

    const accepted: SelectedMedia[] = [];
    let skippedForLength = false;
    let skippedForSize = false;

    for (const asset of result.assets) {
      const type: EventMediaType = asset.type === 'video' ? 'video' : 'image';
      if (type === 'video' && asset.duration && asset.duration > MAX_VIDEO_SECONDS * 1000) {
        skippedForLength = true;
        continue;
      }
      // fileSize is sometimes missing (e.g. an iCloud-only asset not
      // yet downloaded locally) — when that happens this just can't
      // catch it here, and the upload itself is the backstop.
      if (asset.fileSize && asset.fileSize > MAX_MEDIA_SIZE_BYTES) {
        skippedForSize = true;
        continue;
      }
      const previewUri = type === 'video' ? ((await generateLocalVideoThumbnail(asset.uri)) ?? asset.uri) : asset.uri;
      accepted.push({ uri: asset.uri, type, previewUri });
    }

    setMedia((current) => [...current, ...accepted].slice(0, MAX_MEDIA_ITEMS));
    setIsPickingMedia(false);
    if (skippedForLength && skippedForSize) {
      setError(`Videos must be ${MAX_VIDEO_SECONDS}s or shorter and under 50MB — some items were skipped`);
    } else if (skippedForLength) {
      setError(`Videos longer than ${MAX_VIDEO_SECONDS}s were skipped`);
    } else if (skippedForSize) {
      setError('Files over 50MB were skipped');
    }
  }

  function removeMedia(index: number) {
    setMedia((current) => current.filter((_, i) => i !== index));
  }

  function moveMedia(index: number, direction: -1 | 1) {
    setMedia((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function handlePickerChange(target: 'start' | 'end', date: Date | undefined) {
    setActivePicker(Platform.OS === 'ios' ? activePicker : null);
    if (!date) return;
    if (target === 'start') {
      setStartTime(date);
      if (endTime && endTime < date) setEndTime(null);
    } else {
      setEndTime(date);
    }
  }

  async function handleCreate() {
    if (!title.trim() || !location.trim() || !school || !profile) return;
    setError(null);
    setIsSubmitting(true);

    try {
      // Media uploads happen BEFORE the event row is created. Nothing
      // is persisted until every file has actually made it to storage,
      // so an upload failure (a dropped connection, or a file that
      // slipped past the client-side size check above) can't leave a
      // half-created event behind — retrying after a failure here is
      // always a first attempt from the server's point of view, never
      // a duplicate.
      const uploaded =
        media.length > 0
          ? await Promise.all(media.map((item) => uploadEventMediaItem(profile.upload_token, item.uri, item.type)))
          : [];

      const { data, error: insertError } = await createEventRequest({
        title: title.trim(),
        description: description.trim() || null,
        location: location.trim(),
        startTime: startTime.toISOString(),
        endTime: endTime ? endTime.toISOString() : null,
        school,
        registrationUrl: registrationUrl.trim() || null,
      });

      if (insertError || !data) {
        setError(insertError?.message ?? 'Could not create the event, please try again');
        return;
      }

      if (uploaded.length > 0) {
        const { error: mediaError } = await insertEventMediaRequest(data.id, uploaded);
        // The event itself already saved successfully at this point —
        // a media hiccup shouldn't read as "event creation failed", so
        // this doesn't block navigation, just logs for now.
        if (mediaError) console.warn('Some event media failed to save:', mediaError.message);
      }

      router.replace(`/events/${data.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't upload your photos or videos — check your connection and try again"
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const canCreate = !!title.trim() && !!location.trim() && !!school && !isSubmitting;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={styles.topBar}>
          <Pressable onPress={() => safeBack('/events')} hitSlop={8}>
            <Ionicons name="close" size={26} color={theme.text} />
          </Pressable>
          <ThemedText type="heading">New event</ThemedText>
          <Pressable
            onPress={handleCreate}
            disabled={!canCreate}
            style={[styles.createButton, { backgroundColor: theme.accent, opacity: canCreate ? 1 : 0.5 }]}>
            {isSubmitting ? (
              <ActivityIndicator size="small" color={theme.accentText} />
            ) : (
              <ThemedText type="smallBold" style={{ color: theme.accentText }}>
                Create
              </ThemedText>
            )}
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.chipSection}>
            <ThemedText type="small" themeColor="textSecondary">
              Photos &amp; videos ({media.length}/{MAX_MEDIA_ITEMS})
            </ThemedText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaRow}>
              {media.map((item, index) => (
                <View key={item.uri} style={styles.mediaThumbWrap}>
                  <Image source={{ uri: item.previewUri }} style={styles.mediaThumb} contentFit="cover" />
                  {item.type === 'video' ? (
                    <View style={styles.videoBadge}>
                      <Ionicons name="videocam" size={12} color="#ffffff" />
                    </View>
                  ) : null}
                  <Pressable
                    onPress={() => removeMedia(index)}
                    style={[styles.removeMediaButton, { backgroundColor: theme.background }]}
                    hitSlop={8}>
                    <Ionicons name="close" size={14} color={theme.text} />
                  </Pressable>
                  {media.length > 1 ? (
                    <View style={styles.reorderRow}>
                      <Pressable
                        onPress={() => moveMedia(index, -1)}
                        disabled={index === 0}
                        style={[styles.reorderButton, { opacity: index === 0 ? 0.3 : 1 }]}
                        hitSlop={6}>
                        <Ionicons name="chevron-back" size={14} color="#ffffff" />
                      </Pressable>
                      <Pressable
                        onPress={() => moveMedia(index, 1)}
                        disabled={index === media.length - 1}
                        style={[styles.reorderButton, { opacity: index === media.length - 1 ? 0.3 : 1 }]}
                        hitSlop={6}>
                        <Ionicons name="chevron-forward" size={14} color="#ffffff" />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ))}
              {media.length < MAX_MEDIA_ITEMS ? (
                <Pressable
                  onPress={pickMedia}
                  disabled={isPickingMedia}
                  style={[styles.addMediaTile, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                  {isPickingMedia ? (
                    <ActivityIndicator color={theme.accent} size="small" />
                  ) : (
                    <>
                      <Ionicons name="image-outline" size={22} color={theme.accent} />
                      <ThemedText type="small" themeColor="accentStrong">
                        Add
                      </ThemedText>
                    </>
                  )}
                </Pressable>
              ) : null}
            </ScrollView>
          </View>

          <TextField
            label="Title"
            placeholder="e.g. Freshers' Night"
            value={title}
            onChangeText={setTitle}
            maxLength={120}
            returnKeyType="next"
            onSubmitEditing={() => descriptionRef.current?.focus()}
            blurOnSubmit={false}
          />

          <TextField
            ref={descriptionRef}
            label="Description"
            placeholder="What's happening?"
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={2000}
          />

          <TextField
            ref={locationRef}
            label="Location"
            placeholder="e.g. Great Hall, Main Campus"
            value={location}
            onChangeText={setLocation}
            maxLength={200}
            returnKeyType="next"
            onSubmitEditing={() => registrationUrlRef.current?.focus()}
            blurOnSubmit={false}
          />

          <View style={styles.chipSection}>
            <ThemedText type="small" themeColor="textSecondary">
              School
            </ThemedText>
            <SchoolPicker value={school} onChange={setSchool} />
          </View>

          <TextField
            ref={registrationUrlRef}
            label="Registration or ticket link (optional)"
            placeholder="https://…"
            value={registrationUrl}
            onChangeText={setRegistrationUrl}
            autoCapitalize="none"
            keyboardType="url"
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
          />

          <View style={styles.chipSection}>
            <ThemedText type="small" themeColor="textSecondary">
              Starts
            </ThemedText>
            <Pressable
              onPress={() => setActivePicker(activePicker === 'start' ? null : 'start')}
              style={[styles.dateButton, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <Ionicons name="calendar-outline" size={16} color={theme.text} />
              <ThemedText type="default">{formatEventDateTime(startTime.toISOString())}</ThemedText>
            </Pressable>
            {activePicker === 'start' ? (
              <DateTimePicker
                value={startTime}
                mode="datetime"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                minimumDate={new Date()}
                onChange={(_event, date) => handlePickerChange('start', date)}
              />
            ) : null}
          </View>

          <View style={styles.chipSection}>
            <View style={styles.endTimeHeader}>
              <ThemedText type="small" themeColor="textSecondary">
                Ends (optional)
              </ThemedText>
              {endTime ? (
                <Pressable onPress={() => setEndTime(null)} hitSlop={8}>
                  <ThemedText type="small" themeColor="danger">
                    Remove
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
            <Pressable
              onPress={() => setActivePicker(activePicker === 'end' ? null : 'end')}
              style={[styles.dateButton, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <Ionicons name="calendar-outline" size={16} color={theme.text} />
              <ThemedText type="default">
                {endTime ? formatEventDateTime(endTime.toISOString()) : 'Add an end time'}
              </ThemedText>
            </Pressable>
            {activePicker === 'end' ? (
              <DateTimePicker
                value={endTime ?? new Date(startTime.getTime() + HOUR_MS)}
                mode="datetime"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                minimumDate={startTime}
                onChange={(_event, date) => handlePickerChange('end', date)}
              />
            ) : null}
          </View>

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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  createButton: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    minWidth: 72,
    alignItems: 'center',
  },
  content: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.six,
  },
  mediaRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  mediaThumbWrap: {
    width: 88,
    height: 88,
    borderRadius: Radius.medium,
    overflow: 'hidden',
  },
  mediaThumb: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    width: 20,
    height: 20,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeMediaButton: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reorderRow: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    flexDirection: 'row',
    gap: 2,
  },
  reorderButton: {
    width: 20,
    height: 20,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addMediaTile: {
    width: 88,
    height: 88,
    borderRadius: Radius.medium,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  chipSection: {
    gap: Spacing.two,
  },
  endTimeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
});
