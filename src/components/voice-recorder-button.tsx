import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAudioModule, type AudioModule } from '@/hooks/use-audio-module';
import { useVoiceRecorder } from '@/hooks/use-voice-recorder';
import { useTheme } from '@/hooks/use-theme';

// Slide the finger this far left (in points) while holding to arm the
// cancel — the standard WhatsApp/Telegram/iMessage escape hatch.
const CANCEL_THRESHOLD = 80;
const LEVEL_BAR_COUNT = 20;
// expo-audio's metering is in dBFS (0 = loudest, very negative =
// silence) — this floor is well below normal speech, so quiet moments
// still show *some* bar height instead of flatlining to nothing.
const METERING_FLOOR = -50;

interface VoiceRecorderButtonProps {
  onRecorded: (uri: string, durationSeconds: number) => void;
  maxDurationSeconds: number;
  // The recording overlay needs open horizontal space to expand into.
  // ChatComposer/the comment composer put the mic at the right end of
  // a wide input row, so it defaults to expanding leftward (over the
  // input) — but compose.tsx's toolbar has the mic sitting among other
  // icons near the screen's left edge, where a leftward overlay would
  // clip off-screen, so it opts into 'right' instead.
  overlayDirection?: 'left' | 'right';
}

export function VoiceRecorderButton(props: VoiceRecorderButtonProps) {
  const theme = useTheme();
  const audioModule = useAudioModule();

  if (audioModule.status !== 'ready') {
    return (
      <View style={[styles.micButton, { opacity: 0.4 }]}>
        <Ionicons name="mic-outline" size={22} color={theme.textSecondary} />
      </View>
    );
  }

  return <VoiceRecorderActive {...props} module={audioModule.module} />;
}

function VoiceRecorderActive({
  onRecorded,
  maxDurationSeconds,
  overlayDirection = 'left',
  module,
}: VoiceRecorderButtonProps & { module: AudioModule }) {
  const theme = useTheme();
  const { isRecording, durationMillis, metering, start, stopAndGetResult, discard } = useVoiceRecorder(module);

  const [isCancelArmed, setIsCancelArmed] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  const [permissionError, setPermissionError] = useState(false);
  const hasStartedRef = useRef(false);
  const isCancelArmedRef = useRef(false);

  useEffect(() => {
    if (!isRecording || metering === undefined) return;
    const normalized = Math.max(0, Math.min(1, (metering - METERING_FLOOR) / -METERING_FLOOR));
    setLevels((current) => [...current, normalized].slice(-LEVEL_BAR_COUNT));
  }, [metering, isRecording]);

  // A hard cap so nobody can hold past it — release is simulated by
  // just finishing the recording once the limit is hit.
  useEffect(() => {
    if (isRecording && durationMillis / 1000 >= maxDurationSeconds) {
      finish();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationMillis, isRecording]);

  async function begin() {
    hasStartedRef.current = true;
    setPermissionError(false);
    setLevels([]);
    const granted = await start();
    if (!granted) {
      setPermissionError(true);
      hasStartedRef.current = false;
    }
  }

  async function finish() {
    if (!hasStartedRef.current) return;
    hasStartedRef.current = false;
    const result = await stopAndGetResult();
    setIsCancelArmed(false);
    isCancelArmedRef.current = false;
    if (result) onRecorded(result.uri, result.durationSeconds);
  }

  function cancel() {
    if (!hasStartedRef.current) return;
    hasStartedRef.current = false;
    discard();
    setIsCancelArmed(false);
    isCancelArmedRef.current = false;
  }

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        begin();
      },
      onPanResponderMove: (_evt, gesture) => {
        const armed = gesture.dx < -CANCEL_THRESHOLD;
        isCancelArmedRef.current = armed;
        setIsCancelArmed(armed);
      },
      onPanResponderRelease: () => {
        if (isCancelArmedRef.current) cancel();
        else finish();
      },
      onPanResponderTerminate: () => {
        cancel();
      },
    })
  ).current;

  const seconds = Math.floor(durationMillis / 1000);
  const timeLabel = `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;

  return (
    <View style={styles.wrap}>
      {isRecording ? (
        <View
          style={[
            styles.recordingOverlay,
            overlayDirection === 'right' ? styles.recordingOverlayRight : styles.recordingOverlayLeft,
            { backgroundColor: theme.surface },
          ]}
          pointerEvents="none">
          <View style={styles.levelBars}>
            {levels.map((level, index) => (
              <View
                key={index}
                style={[
                  styles.levelBar,
                  { height: 4 + level * 20, backgroundColor: isCancelArmed ? theme.textSecondary : theme.accent },
                ]}
              />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {timeLabel}
          </ThemedText>
          <ThemedText type="small" themeColor={isCancelArmed ? 'danger' : 'textSecondary'} style={styles.cancelHint}>
            {isCancelArmed ? 'Release to cancel' : '‹ Slide to cancel'}
          </ThemedText>
        </View>
      ) : null}

      {permissionError ? (
        <ThemedText
          type="small"
          themeColor="danger"
          style={[
            styles.permissionError,
            overlayDirection === 'right' ? styles.permissionErrorRight : styles.permissionErrorLeft,
          ]}>
          Microphone access needed
        </ThemedText>
      ) : null}

      <View
        {...panResponder.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel={isRecording ? 'Recording voice note, release to send' : 'Record a voice note'}
        accessibilityHint={isRecording ? 'Slide left to cancel' : 'Touch and hold to record'}
        style={[
          styles.micButton,
          { backgroundColor: isRecording ? (isCancelArmed ? theme.danger : theme.accent) : theme.surfaceSelected },
        ]}>
        <Ionicons name="mic" size={20} color={isRecording ? theme.accentText : theme.textSecondary} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  micButton: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingOverlay: {
    position: 'absolute',
    top: -8,
    bottom: -8,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  recordingOverlayLeft: {
    right: 44,
    left: -220,
  },
  recordingOverlayRight: {
    left: 44,
    right: -220,
  },
  levelBars: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  levelBar: {
    width: 3,
    borderRadius: 2,
  },
  cancelHint: {
    fontWeight: '600',
  },
  permissionError: {
    position: 'absolute',
    top: -20,
  },
  permissionErrorLeft: {
    right: 44,
  },
  permissionErrorRight: {
    left: 44,
  },
});
