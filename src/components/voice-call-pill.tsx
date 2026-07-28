import { Ionicons } from '@expo/vector-icons';
import { useParticipants } from '@livekit/react-native';
import { useRouter } from 'expo-router';
import { Pressable, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useVoiceCall } from '@/contexts/voice-call-context';

// Discord's mobile app keeps an active voice call alive behind any
// screen and surfaces it as a thin green bar pinned under the status
// bar, tappable to return to the call — that's the pattern this
// mirrors, rather than a draggable bubble (Instagram's Live) or a
// system call bar (VoIP), since a top bar needs no drag-state and
// never overlaps the tab bar or a screen's own bottom controls.
//
// This renders in normal flow (not position: absolute) as a sibling
// placed BEFORE the navigator in _layout.tsx, inside its own flex
// column — so it pushes every screen down by its own height instead
// of floating over whatever that screen put at the very top (a
// header's own action buttons, in particular). It still applies the
// device's real top inset itself, since it — not the screens below it
// — is now the topmost thing on screen.
export function VoiceCallPill() {
  const { activeCall, isExpanded, leaveChannel } = useVoiceCall();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  if (!activeCall || isExpanded) return null;

  return (
    <View style={[styles.pill, { paddingTop: insets.top + Spacing.two }]}>
      <Pressable
        onPress={() =>
          router.push({
            pathname: '/voice-channel/[channelId]',
            params: { channelId: activeCall.channelId, channelName: activeCall.channelName ?? undefined },
          })
        }
        style={styles.reopenArea}
        hitSlop={4}>
        <PillLabel channelName={activeCall.channelName} />
        <Ionicons name="chevron-up" size={16} color="#ffffff" />
      </Pressable>
      <Pressable onPress={leaveChannel} hitSlop={10} style={styles.leaveButton}>
        <Ionicons name="call" size={16} color="#ffffff" style={{ transform: [{ rotate: '135deg' }] }} />
      </Pressable>
    </View>
  );
}

function PillLabel({ channelName }: { channelName: string | null }) {
  const participants = useParticipants();
  return (
    <ThemedText type="smallBold" style={styles.text} numberOfLines={1}>
      Voice connected · {channelName ?? 'Channel'} · {participants.length}{' '}
      {participants.length === 1 ? 'person' : 'people'}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    backgroundColor: '#23A55A',
    paddingBottom: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  reopenArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  text: {
    color: '#ffffff',
    flexShrink: 1,
  },
  leaveButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
});
