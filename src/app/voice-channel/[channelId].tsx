import { Ionicons } from '@expo/vector-icons';
import { useConnectionState, useIsMuted, useIsSpeaking, useLocalParticipant, useParticipants } from '@livekit/react-native';
import { useLocalSearchParams } from 'expo-router';
import { ConnectionState, Track, type Participant } from 'livekit-client';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useVoiceCall } from '@/contexts/voice-call-context';
import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';

// Discord-style voice room: a fixed dark "stage" (same reasoning as
// the story viewer's hardcoded black — this screen has one look in
// both app themes), participant tiles with a green speaking ring and
// muted-mic badge, and a floating bottom control bar (self-mute +
// leave). Speaking green is Discord's own #23A55A on purpose — it's
// the color users already read as "this person is talking".
const Stage = {
  background: '#0F1418',
  tile: '#1C2229',
  speaking: '#23A55A',
  leave: '#D93B3B',
  textDim: 'rgba(255,255,255,0.6)',
} as const;

export default function VoiceChannelScreen() {
  const { channelId, channelName } = useLocalSearchParams<{
    channelId: string;
    channelName?: string;
  }>();
  const voiceCall = useVoiceCall();

  // The connection itself lives above the navigator (see
  // voice-call-context.tsx) so it survives this screen being
  // dismissed — dismissing just minimizes to the floating pill
  // (cleanup below), rather than ending the call. Only the hang-up
  // button actually ends it.
  useEffect(() => {
    voiceCall.joinChannel(channelId, channelName ?? null);
    return () => voiceCall.minimize();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  function handleMinimize() {
    safeBack('/');
  }

  function handleHangUp() {
    voiceCall.leaveChannel();
    safeBack('/');
  }

  if (voiceCall.error) {
    return (
      <SafeAreaView style={[styles.screen, styles.centered]}>
        <Ionicons name="mic-off-outline" size={32} color="#ffffff" />
        <ThemedText type="default" style={styles.errorText}>
          {voiceCall.error}
        </ThemedText>
        <Pressable onPress={handleMinimize} style={styles.errorBackButton}>
          <ThemedText type="smallBold" style={{ color: '#14232E' }}>
            Go back
          </ThemedText>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!voiceCall.activeCall || voiceCall.activeCall.channelId !== channelId) {
    return (
      <SafeAreaView style={[styles.screen, styles.centered]}>
        <ActivityIndicator color="#ffffff" />
        <ThemedText type="default" style={styles.errorText}>
          Joining {channelName ?? 'voice channel'}…
        </ThemedText>
      </SafeAreaView>
    );
  }

  return <VoiceRoomContent channelName={channelName} onMinimize={handleMinimize} onHangUp={handleHangUp} />;
}

function VoiceRoomContent({
  channelName,
  onMinimize,
  onHangUp,
}: {
  channelName?: string;
  onMinimize: () => void;
  onHangUp: () => void;
}) {
  const { profile } = useAuth();
  const participants = useParticipants();
  const connectionState = useConnectionState();
  const { isMicrophoneEnabled, localParticipant } = useLocalParticipant();

  // LiveKit identities are Supabase user ids (set by the token
  // function), so avatars come from profiles_search — the local
  // participant's own avatar comes from the auth context instead,
  // since profiles_search excludes self.
  const [avatarByIdentity, setAvatarByIdentity] = useState<Record<string, string | null>>({});
  const identityKey = participants
    .map((p) => p.identity)
    .sort()
    .join(',');

  useEffect(() => {
    const others = identityKey.split(',').filter((id) => id && id !== profile?.id);
    if (others.length === 0) return;
    supabase
      .from('profiles_search')
      .select('id, avatar_url')
      .in('id', others)
      .then(({ data }) => {
        if (!data) return;
        setAvatarByIdentity((current) => ({
          ...current,
          ...Object.fromEntries(data.map((row) => [row.id, row.avatar_url])),
        }));
      });
  }, [identityKey, profile?.id]);

  const isConnected = connectionState === ConnectionState.Connected;

  // Same fullScreenModal zero-inset issue as story-camera (see that
  // screen's comment, reported live 2026-07-28): inside this modal the
  // nested SafeAreaProvider's frame reads as a zero top inset, leaving
  // the header controls under the Dynamic Island. Portrait-locked app,
  // so the startup window metrics are a stable fallback.
  const insets = useSafeAreaInsets();
  const topInset = insets.top > 0 ? insets.top : (initialWindowMetrics?.insets.top ?? 0);
  const bottomInset = insets.bottom > 0 ? insets.bottom : (initialWindowMetrics?.insets.bottom ?? 0);

  return (
    <View style={[styles.screen, { paddingTop: topInset, paddingBottom: bottomInset }]}>
      <View style={styles.header}>
        <Pressable
          onPress={onMinimize}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Minimize voice channel"
          style={styles.headerButton}>
          <Ionicons name="chevron-down" size={24} color="#ffffff" />
        </Pressable>
        <View style={styles.headerCenter}>
          <View style={styles.headerTitleRow}>
            <Ionicons name="volume-high" size={16} color={Stage.textDim} />
            <ThemedText type="heading" style={styles.headerText} numberOfLines={1}>
              {channelName ?? 'Voice channel'}
            </ThemedText>
          </View>
          <ThemedText type="small" style={styles.statusText}>
            {isConnected
              ? `${participants.length} ${participants.length === 1 ? 'person' : 'people'} connected`
              : 'Connecting…'}
          </ThemedText>
        </View>
        <View style={styles.headerButton} />
      </View>

      <FlatList
        data={participants}
        keyExtractor={(p) => p.identity}
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.grid}
        renderItem={({ item }) => (
          <ParticipantTile
            participant={item}
            avatarUrl={item.isLocal ? (profile?.avatar_url ?? null) : (avatarByIdentity[item.identity] ?? null)}
          />
        )}
      />

      {isConnected && participants.length === 1 ? (
        <ThemedText type="small" style={styles.aloneHint}>
          You’re the only one here — others will appear as they join.
        </ThemedText>
      ) : null}

      <View style={styles.controlBar}>
        <Pressable
          onPress={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
          accessibilityRole="button"
          accessibilityLabel={isMicrophoneEnabled ? 'Mute microphone' : 'Unmute microphone'}
          accessibilityState={{ selected: !isMicrophoneEnabled }}
          style={[styles.controlButton, !isMicrophoneEnabled && styles.controlButtonMuted]}>
          <Ionicons
            name={isMicrophoneEnabled ? 'mic' : 'mic-off'}
            size={24}
            color={isMicrophoneEnabled ? '#ffffff' : Stage.leave}
          />
        </Pressable>
        <Pressable
          onPress={onHangUp}
          accessibilityRole="button"
          accessibilityLabel="Leave voice channel"
          style={[styles.controlButton, styles.leaveButton]}>
          <Ionicons name="call" size={24} color="#ffffff" style={{ transform: [{ rotate: '135deg' }] }} />
        </Pressable>
      </View>
    </View>
  );
}

function ParticipantTile({ participant, avatarUrl }: { participant: Participant; avatarUrl: string | null }) {
  const isSpeaking = useIsSpeaking(participant);
  const isMuted = useIsMuted({ participant, source: Track.Source.Microphone });
  const name = participant.isLocal ? 'You' : (participant.name ?? 'Someone');

  return (
    <View style={[styles.tile, isSpeaking && styles.tileSpeaking]}>
      <Avatar
        url={avatarUrl}
        label={(participant.name ?? participant.identity).charAt(0).toUpperCase()}
        size={64}
        fallbackBackgroundColor="rgba(255,255,255,0.15)"
        fallbackTextColor="#ffffff"
      />
      <View style={styles.tileNameRow}>
        {isMuted ? <Ionicons name="mic-off" size={13} color={Stage.textDim} /> : null}
        <ThemedText type="smallBold" numberOfLines={1} style={styles.tileName}>
          {name}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Stage.background,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.five,
  },
  errorText: {
    color: '#ffffff',
    textAlign: 'center',
  },
  errorBackButton: {
    backgroundColor: '#ffffff',
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.three,
    borderRadius: Radius.pill,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  headerButton: {
    width: 40,
    alignItems: 'flex-start',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headerText: {
    color: '#ffffff',
  },
  statusText: {
    color: Stage.textDim,
  },
  grid: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.three,
  },
  gridRow: {
    gap: Spacing.three,
  },
  tile: {
    flex: 1,
    aspectRatio: 1.15,
    backgroundColor: Stage.tile,
    borderRadius: Radius.large,
    borderWidth: 3,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  tileSpeaking: {
    borderColor: Stage.speaking,
  },
  tileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.two,
    maxWidth: '90%',
  },
  tileName: {
    color: '#ffffff',
  },
  aloneHint: {
    color: Stage.textDim,
    textAlign: 'center',
    paddingHorizontal: Spacing.five,
    paddingBottom: Spacing.three,
  },
  controlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.four,
    alignSelf: 'center',
    backgroundColor: Stage.tile,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    marginBottom: Spacing.four,
  },
  controlButton: {
    width: 56,
    height: 56,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  controlButtonMuted: {
    backgroundColor: '#ffffff',
  },
  leaveButton: {
    backgroundColor: Stage.leave,
  },
});
