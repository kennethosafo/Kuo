import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { CommunityPhotoPicker } from '@/components/community-photo-picker';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { COMMUNITY_CATEGORIES } from '@/constants/community-categories';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { uploadCommunityBanner, uploadCommunityIcon } from '@/lib/community-icon';
import {
  kickVoiceParticipantRequest,
  regenerateInviteCodeRequest,
  removeMemberRequest,
  updateCommunityRequest,
  updateMemberRoleRequest,
} from '@/lib/communities';
import { sendKuoMessageRequest } from '@/lib/kuo-chat';
import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import type { CommunityCategory, CommunityRosterMember } from '@/types/database';

export default function EditCommunityScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { id: communityId } = useLocalSearchParams<{ id: string }>();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [category, setCategory] = useState<CommunityCategory | null>(null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [myRole, setMyRole] = useState<'owner' | 'admin' | 'member' | null>(null);
  const [members, setMembers] = useState<CommunityRosterMember[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadingIcon, setIsUploadingIcon] = useState(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const descriptionRef = useRef<TextInput>(null);

  const canManage = myRole === 'owner' || myRole === 'admin';

  const loadRoster = useCallback(async () => {
    const { data } = await supabase.from('community_roster').select('*').eq('community_id', communityId);
    setMembers(data ?? []);
  }, [communityId]);

  useFocusEffect(
    useCallback(() => {
      supabase
        .from('communities_with_membership')
        .select('name, description, avatar_url, banner_url, category, visibility, invite_code, my_role')
        .eq('id', communityId)
        .single()
        .then(({ data, error: fetchError }) => {
          if (fetchError || !data) {
            setError(fetchError?.message ?? 'Could not load this Kuo');
            setIsLoading(false);
            return;
          }
          setName(data.name);
          setDescription(data.description ?? '');
          setAvatarUrl(data.avatar_url);
          setBannerUrl(data.banner_url);
          setCategory(data.category);
          setIsPrivate(data.visibility === 'private');
          setInviteCode(data.invite_code);
          setMyRole(data.my_role);
          setIsLoading(false);
        });
      loadRoster();
    }, [communityId, loadRoster])
  );

  async function handlePickIcon() {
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

    setIsUploadingIcon(true);
    try {
      const url = await uploadCommunityIcon(communityId, result.assets[0].uri);
      setAvatarUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload photo, please try again');
    } finally {
      setIsUploadingIcon(false);
    }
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

    setIsUploadingBanner(true);
    try {
      const url = await uploadCommunityBanner(communityId, result.assets[0].uri);
      setBannerUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload cover photo, please try again');
    } finally {
      setIsUploadingBanner(false);
    }
  }

  function handleClose() {
    safeBack(`/community/${communityId}`);
  }

  async function handleSave() {
    if (!name.trim()) return;
    setError(null);

    const { data: before } = await supabase
      .from('communities_with_membership')
      .select('name, avatar_url, banner_url')
      .eq('id', communityId)
      .single();

    setIsSubmitting(true);
    const { error: updateError } = await updateCommunityRequest(communityId, {
      name: name.trim(),
      description: description.trim() || null,
      avatar_url: avatarUrl,
      banner_url: bannerUrl,
      category,
      visibility: isPrivate ? 'private' : 'public',
    });
    setIsSubmitting(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    // Let members actually see that something changed, not just have
    // the data silently update underneath them.
    const changes: string[] = [];
    if (before && before.name !== name.trim()) changes.push(`changed the Kuo name to "${name.trim()}"`);
    if (before && before.avatar_url !== avatarUrl) changes.push('changed the Kuo photo');
    if (before && before.banner_url !== bannerUrl) changes.push('changed the Kuo cover photo');
    if (changes.length > 0) {
      // Announce it in the default channel — there's no single
      // "the channel" anymore now that a Kuo can have several, so
      // this system message lands wherever every member already is.
      const { data: defaultChannel } = await supabase
        .from('kuo_channels')
        .select('id')
        .eq('community_id', communityId)
        .eq('is_default', true)
        .single();

      if (defaultChannel) {
        // Must be awaited — supabase-js builders are lazy and never
        // fire if discarded (same stuck-request bug as the unread
        // badges).
        await sendKuoMessageRequest(communityId, defaultChannel.id, changes.join(' and '));
      }
    }

    handleClose();
  }

  async function handleShareInvite() {
    if (!inviteCode) return;
    await Share.share({ message: `Join "${name}" on Kuo\nkuo://join-kuo/${inviteCode}` });
  }

  async function handleRegenerateInvite() {
    setIsRegenerating(true);
    const { data, error: regenError } = await regenerateInviteCodeRequest(communityId);
    setIsRegenerating(false);
    if (regenError) {
      setError(regenError.message);
      return;
    }
    setInviteCode(data);
  }

  function handleKick(member: CommunityRosterMember) {
    showActionSheet({
      title: `Remove ${member.full_name}?`,
      message: 'They can rejoin later with a new invite link.',
      options: [
        {
          label: 'Remove from Kuo',
          destructive: true,
          onPress: async () => {
            const { error: removeError } = await removeMemberRequest(communityId, member.user_id);
            if (!removeError) {
              setMembers((current) => current.filter((m) => m.user_id !== member.user_id));
              // Fire-and-forget: the membership removal above is what
              // matters, this is just belt-and-suspenders cleanup for
              // anyone currently mid-call in a voice channel. If this
              // fails (LiveKit unreachable, etc.) there is no retry —
              // see kick-voice-participant's header comment for the
              // known gap this leaves (a removed member can stay
              // connected to voice until they disconnect themselves).
              kickVoiceParticipantRequest(communityId, member.user_id).catch(() => {});
            }
          },
        },
      ],
    });
  }

  async function handleToggleAdmin(member: CommunityRosterMember) {
    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    const { error: roleError } = await updateMemberRoleRequest(communityId, member.user_id, nextRole);
    if (!roleError) {
      setMembers((current) => current.map((m) => (m.user_id === member.user_id ? { ...m, role: nextRole } : m)));
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={styles.topBar}>
          <Pressable onPress={handleClose} hitSlop={8}>
            <Ionicons name="close" size={26} color={theme.text} />
          </Pressable>
          <ThemedText type="heading">Edit Kuo</ThemedText>
          <View style={{ width: 26 }} />
        </View>

        {isLoading ? (
          <ActivityIndicator color={theme.accent} style={styles.loading} />
        ) : (
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <CommunityPhotoPicker
              name={name}
              avatarUrl={avatarUrl}
              bannerUrl={bannerUrl}
              isUploadingAvatar={isUploadingIcon}
              isUploadingBanner={isUploadingBanner}
              onPickAvatar={handlePickIcon}
              onPickBanner={handlePickBanner}
            />

            <TextField
              label="Name"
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

            <Button label="Save" onPress={handleSave} loading={isSubmitting} disabled={!name.trim()} />

            <View style={[styles.section, { borderTopColor: theme.border }]}>
              <ThemedText type="smallBold">Invite link</ThemedText>
              <View style={styles.inviteRow}>
                <Pressable
                  onPress={handleShareInvite}
                  style={[styles.inviteButton, { backgroundColor: theme.accent }]}>
                  <Ionicons name="share-outline" size={16} color={theme.accentText} />
                  <ThemedText type="small" style={{ color: theme.accentText, fontWeight: '700' }}>
                    Share
                  </ThemedText>
                </Pressable>
                {canManage ? (
                  <Pressable
                    onPress={handleRegenerateInvite}
                    disabled={isRegenerating}
                    style={[styles.inviteButton, { backgroundColor: theme.surfaceSelected }]}>
                    {isRegenerating ? (
                      <ActivityIndicator size="small" color={theme.text} />
                    ) : (
                      <>
                        <Ionicons name="refresh-outline" size={16} color={theme.text} />
                        <ThemedText type="small" style={{ fontWeight: '700' }}>
                          Regenerate
                        </ThemedText>
                      </>
                    )}
                  </Pressable>
                ) : null}
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                Regenerating invalidates the old link immediately.
              </ThemedText>
            </View>

            <View style={[styles.section, { borderTopColor: theme.border }]}>
              <ThemedText type="smallBold">Members ({members.length})</ThemedText>
              {members.map((member) => (
                <View key={member.id} style={styles.memberRow}>
                  <Avatar url={member.avatar_url} label={member.full_name.charAt(0).toUpperCase()} size={36} />
                  <View style={styles.memberBody}>
                    <ThemedText type="small" style={{ fontWeight: '600' }}>
                      {member.full_name}
                      {member.user_id === session?.user.id ? ' (you)' : ''}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {member.role === 'owner' ? 'Owner' : member.role === 'admin' ? 'Admin' : 'Member'}
                    </ThemedText>
                  </View>
                  {canManage && member.role !== 'owner' && member.user_id !== session?.user.id ? (
                    <View style={styles.memberActions}>
                      {myRole === 'owner' ? (
                        <Pressable onPress={() => handleToggleAdmin(member)} hitSlop={8}>
                          <ThemedText type="small" themeColor="accentStrong">
                            {member.role === 'admin' ? 'Demote' : 'Make admin'}
                          </ThemedText>
                        </Pressable>
                      ) : null}
                      {member.role === 'member' ? (
                        <Pressable onPress={() => handleKick(member)} hitSlop={8}>
                          <Ionicons name="person-remove-outline" size={18} color={theme.danger} />
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </ScrollView>
        )}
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
  loading: {
    marginTop: Spacing.six,
  },
  content: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
    marginTop: Spacing.three,
    paddingBottom: Spacing.six,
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
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.three,
    gap: Spacing.two,
  },
  inviteRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  inviteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  memberBody: {
    flex: 1,
    gap: 1,
  },
  memberActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
});
