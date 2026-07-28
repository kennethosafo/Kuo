import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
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

import { CommunityPhotoPicker } from '@/components/community-photo-picker';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { TextField } from '@/components/ui/text-field';
import { COMMUNITY_CATEGORIES } from '@/constants/community-categories';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { uploadCommunityBanner, uploadCommunityIcon } from '@/lib/community-icon';
import { createCommunityRequest, joinCommunityRequest, updateCommunityRequest } from '@/lib/communities';
import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import type { CommunityCategory } from '@/types/database';

export default function CreateCommunityScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useAuth();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CommunityCategory | null>(null);
  const [isPrivate, setIsPrivate] = useState(false);
  // Local file:// uris — a Kuo needs an id before anything can upload
  // to its storage folder, so photos picked here are only staged and
  // get uploaded right after the insert succeeds, not before.
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [bannerUri, setBannerUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const descriptionRef = useRef<TextInput>(null);

  async function handlePickAvatar() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library access is needed to set a Kuo photo');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (result.canceled || !result.assets[0]) return;
    setAvatarUri(result.assets[0].uri);
  }

  async function handlePickBanner() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library access is needed to set a cover photo');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
      aspect: [16, 9],
    });
    if (result.canceled || !result.assets[0]) return;
    setBannerUri(result.assets[0].uri);
  }

  async function submitCreate() {
    setError(null);
    setIsSubmitting(true);

    const { data, error: insertError } = await createCommunityRequest(
      name.trim(),
      description.trim() || null,
      isPrivate ? 'private' : 'public',
      category
    );

    if (insertError || !data) {
      setIsSubmitting(false);
      setError(insertError?.message ?? 'Something went wrong, please try again');
      return;
    }

    // The Kuo itself is created at this point — a photo upload
    // failing here shouldn't block the user from landing in their new
    // Kuo, it's a cosmetic follow-up they can always redo from Edit.
    const photoUpdates: { avatar_url?: string; banner_url?: string } = {};
    if (avatarUri) {
      try {
        photoUpdates.avatar_url = await uploadCommunityIcon(data.id, avatarUri);
      } catch {
        // Ignored — see comment above.
      }
    }
    if (bannerUri) {
      try {
        photoUpdates.banner_url = await uploadCommunityBanner(data.id, bannerUri);
      } catch {
        // Ignored — see comment above.
      }
    }
    if (Object.keys(photoUpdates).length > 0) {
      await updateCommunityRequest(data.id, photoUpdates);
    }

    setIsSubmitting(false);
    router.replace(`/community/${data.id}`);
  }

  async function handleJoinExisting(existingId: string) {
    if (!session) return;
    await joinCommunityRequest(existingId, session.user.id);
    router.replace(`/community/${existingId}`);
  }

  async function handleCreate() {
    if (!name.trim()) return;
    setError(null);

    // Soft, case-insensitive duplicate check — not a hard uniqueness
    // constraint, just a nudge. A race between two people creating the
    // same name at once is an accepted, low-stakes edge case here.
    const trimmedName = name.trim();
    const { data: existing } = await supabase
      .from('communities_with_membership')
      .select('id, name')
      .ilike('name', trimmedName)
      .limit(1)
      .maybeSingle();

    if (existing) {
      showActionSheet({
        title: 'A Kuo like this already exists',
        message: `A Kuo called "${existing.name}" already exists — join it instead?`,
        options: [
          { label: 'Join it instead', onPress: () => handleJoinExisting(existing.id) },
          { label: 'Create mine anyway', onPress: () => submitCreate() },
        ],
      });
      return;
    }

    await submitCreate();
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={styles.topBar}>
          <Pressable onPress={() => safeBack('/(tabs)/communities')} hitSlop={8}>
            <Ionicons name="close" size={26} color={theme.text} />
          </Pressable>
          <ThemedText type="heading">New Kuo</ThemedText>
          <Pressable
            onPress={handleCreate}
            disabled={!name.trim() || isSubmitting}
            style={[styles.createButton, { backgroundColor: theme.accent, opacity: name.trim() ? 1 : 0.5 }]}>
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
          <CommunityPhotoPicker
            name={name}
            avatarUrl={avatarUri}
            bannerUrl={bannerUri}
            isUploadingAvatar={false}
            isUploadingBanner={false}
            onPickAvatar={handlePickAvatar}
            onPickBanner={handlePickBanner}
          />

          <TextField
            label="Name"
            placeholder="e.g. Debate Society"
            value={name}
            onChangeText={setName}
            maxLength={80}
            returnKeyType="next"
            onSubmitEditing={() => descriptionRef.current?.focus()}
            blurOnSubmit={false}
          />
          <TextField
            ref={descriptionRef}
            label="Description"
            placeholder="What's this Kuo about?"
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={200}
          />

          <View style={{ gap: Spacing.two }}>
            <ThemedText type="smallBold">Category</ThemedText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
              {COMMUNITY_CATEGORIES.map((item) => {
                const selected = category === item.value;
                return (
                  <Pressable
                    key={item.value}
                    onPress={() => setCategory(selected ? null : item.value)}
                    style={[
                      styles.categoryChip,
                      { backgroundColor: selected ? theme.accent : theme.surface, borderColor: selected ? theme.accent : theme.border },
                    ]}>
                    <Ionicons name={item.icon} size={13} color={selected ? theme.accentText : theme.text} />
                    <ThemedText type="small" style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                      {item.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.toggleRow}>
            <View style={{ gap: 2, flex: 1 }}>
              <ThemedText type="smallBold">Private Kuo</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Hidden from Discover — people can only join via an invite link
              </ThemedText>
            </View>
            <Switch
              value={isPrivate}
              onValueChange={setIsPrivate}
              trackColor={{ true: theme.accent, false: theme.surfaceSelected }}
            />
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
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  categoryRow: {
    gap: Spacing.two,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
