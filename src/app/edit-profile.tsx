import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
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

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/ui/button';
import { SchoolPicker } from '@/components/ui/school-picker';
import { TextField } from '@/components/ui/text-field';
import { YearLevelPicker } from '@/components/ui/year-level-picker';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { uploadAvatar } from '@/lib/avatar';
import { safeBack } from '@/lib/navigation';
import { uploadCover } from '@/lib/cover';
import { supabase } from '@/lib/supabase';

export default function EditProfileScreen() {
  const theme = useTheme();
  const { session, profile, refreshProfile } = useAuth();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [yearLevel, setYearLevel] = useState<string | null>(profile?.year_level ?? null);
  const [school, setSchool] = useState<string | null>(profile?.school ?? null);
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url ?? null);
  const [coverUrl, setCoverUrl] = useState(profile?.cover_url ?? null);
  const [showYearLevel, setShowYearLevel] = useState(profile?.show_year_level ?? true);
  const [mentionsOnly, setMentionsOnly] = useState(profile?.mentions_only ?? false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const bioRef = useRef<TextInput>(null);

  async function handlePickAvatar() {
    if (!session || !profile) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library access is needed to set a profile photo');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
      aspect: [1, 1],
    });

    if (result.canceled || !result.assets[0]) return;

    setIsUploadingAvatar(true);
    try {
      const url = await uploadAvatar(profile.upload_token, result.assets[0].uri);
      setAvatarUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload photo, please try again');
    } finally {
      setIsUploadingAvatar(false);
    }
  }

  async function handlePickCover() {
    if (!session || !profile) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library access is needed to set a cover photo');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
      aspect: [3, 1],
    });

    if (result.canceled || !result.assets[0]) return;

    setIsUploadingCover(true);
    try {
      const url = await uploadCover(profile.upload_token, result.assets[0].uri);
      setCoverUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload cover photo, please try again');
    } finally {
      setIsUploadingCover(false);
    }
  }

  async function handleSave() {
    if (!session) return;
    setError(null);

    if (!fullName.trim() || !yearLevel || !school) {
      setError('Name, year/level, and school are all required');
      return;
    }

    setIsSubmitting(true);
    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        full_name: fullName.trim(),
        year_level: yearLevel,
        school,
        bio: bio.trim() || null,
        avatar_url: avatarUrl,
        cover_url: coverUrl,
        show_year_level: showYearLevel,
        mentions_only: mentionsOnly,
      })
      .eq('id', session.user.id);
    setIsSubmitting(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    await refreshProfile();
    safeBack('/(tabs)/profile');
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={styles.topBar}>
          <Pressable onPress={() => safeBack('/(tabs)/profile')} hitSlop={8}>
            <Ionicons name="close" size={26} color={theme.text} />
          </Pressable>
          <ThemedText type="heading">Edit profile</ThemedText>
          <View style={{ width: 26 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}>
          <Pressable
            onPress={handlePickCover}
            disabled={isUploadingCover}
            style={[styles.coverWrap, { backgroundColor: theme.surfaceSelected }]}>
            {coverUrl ? <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
            <View style={[styles.coverBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
              {isUploadingCover ? (
                <ActivityIndicator size="small" color={theme.accentText} />
              ) : (
                <Ionicons name="camera" size={14} color={theme.accentText} />
              )}
            </View>
          </Pressable>

          <View style={styles.avatarSection}>
            <Pressable
              onPress={handlePickAvatar}
              disabled={isUploadingAvatar}
              style={[styles.avatarWrap, { borderColor: theme.background, backgroundColor: theme.background }]}>
              <Avatar url={avatarUrl} label={(fullName || 'S').charAt(0).toUpperCase()} size={84} />
              <View style={[styles.avatarBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
                {isUploadingAvatar ? (
                  <ActivityIndicator size="small" color={theme.accentText} />
                ) : (
                  <Ionicons name="camera" size={14} color={theme.accentText} />
                )}
              </View>
            </Pressable>
          </View>

          <View style={styles.form}>
            <TextField
              label="Full name"
              value={fullName}
              onChangeText={setFullName}
              returnKeyType="next"
              onSubmitEditing={() => bioRef.current?.focus()}
              blurOnSubmit={false}
            />

            <TextField
              ref={bioRef}
              label="Bio"
              placeholder="Say something about yourself"
              value={bio}
              onChangeText={(text) => setBio(text.slice(0, 160))}
              multiline
              maxLength={160}
            />

            <View style={styles.chipSection}>
              <ThemedText type="small" themeColor="textSecondary">
                Year / level
              </ThemedText>
              <YearLevelPicker value={yearLevel} onChange={setYearLevel} />
            </View>

            <View style={styles.toggleRow}>
              <View style={{ gap: 2, flex: 1 }}>
                <ThemedText type="smallBold">Show my year/level</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Hides it from your profile, posts, and comments — you still need to pick one above
                </ThemedText>
              </View>
              <Switch
                value={showYearLevel}
                onValueChange={setShowYearLevel}
                trackColor={{ true: theme.accent, false: theme.surfaceSelected }}
              />
            </View>

            <View style={styles.toggleRow}>
              <View style={{ gap: 2, flex: 1 }}>
                <ThemedText type="smallBold">Mentions only</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Only notify me when someone @mentions me — no notifications for general likes, comments, or Kuo
                  chat activity
                </ThemedText>
              </View>
              <Switch
                value={mentionsOnly}
                onValueChange={setMentionsOnly}
                trackColor={{ true: theme.accent, false: theme.surfaceSelected }}
              />
            </View>

            <View style={styles.chipSection}>
              <ThemedText type="small" themeColor="textSecondary">
                School
              </ThemedText>
              <SchoolPicker value={school} onChange={setSchool} />
            </View>

            {error ? (
              <ThemedText type="small" themeColor="danger">
                {error}
              </ThemedText>
            ) : null}

            <Button label="Save" onPress={handleSave} loading={isSubmitting} />
          </View>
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
  scrollContent: {
    paddingBottom: Spacing.six,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  form: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
    marginTop: Spacing.three,
  },
  chipSection: {
    gap: Spacing.two,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  coverWrap: {
    height: 96,
    overflow: 'hidden',
  },
  coverBadge: {
    position: 'absolute',
    bottom: Spacing.two,
    right: Spacing.two,
    width: 28,
    height: 28,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSection: {
    alignItems: 'center',
    paddingBottom: Spacing.two,
  },
  avatarWrap: {
    width: 90,
    height: 90,
    borderRadius: Radius.pill,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -Spacing.six + Spacing.two,
  },
  avatarBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 28,
    height: 28,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
