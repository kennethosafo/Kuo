import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAudioModule, type AudioModule } from '@/hooks/use-audio-module';
import { useTheme } from '@/hooks/use-theme';
import { getVoiceNoteSignedUrl } from '@/lib/voice-note';
import { generateWaveformBars } from '@/lib/pseudo-waveform';

const BAR_COUNT = 28;
const SPEEDS = [1, 1.5, 2] as const;

interface VoiceNoteBubbleProps {
  // Exactly one of these. `path` is a stored voice note in the
  // private voice-notes bucket — resolved to a signed URL before
  // playback. `url` is already directly playable (a local file:// URI
  // for previewing your own recording before it's even uploaded) and
  // is used as-is, no signing needed since it was never in the bucket
  // to begin with.
  path?: string;
  url?: string;
  durationSeconds: number;
  // 'mine'/'theirs' are the chat tint (accent vs surface, matching
  // whichever side of the conversation sent it). 'neutral' is for
  // surfaces with no sender-side distinction (a post or comment
  // attachment) — surfaceSelected so it doesn't blend into the card's
  // own surface-colored background.
  tone: 'mine' | 'theirs' | 'neutral';
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
}

export function VoiceNoteBubble({ path, url, durationSeconds, tone }: VoiceNoteBubbleProps) {
  const theme = useTheme();
  const audioModule = useAudioModule();
  const [signedUrl, setSignedUrl] = useState<string | null>(url ?? null);
  const [error, setError] = useState(false);
  const bubbleColor = tone === 'mine' ? theme.accent : tone === 'neutral' ? theme.surfaceSelected : theme.surface;
  const contentColor = tone === 'mine' ? theme.accentText : theme.text;

  useEffect(() => {
    if (url) {
      setSignedUrl(url);
      return;
    }
    if (!path) return;
    let isMounted = true;
    getVoiceNoteSignedUrl(path)
      .then((resolved) => {
        if (isMounted) setSignedUrl(resolved);
      })
      .catch(() => {
        if (isMounted) setError(true);
      });
    return () => {
      isMounted = false;
    };
  }, [path, url]);

  const bars = useMemo(() => generateWaveformBars(path ?? url ?? '', BAR_COUNT), [path, url]);

  if (error) {
    return (
      <View style={[styles.bubble, { backgroundColor: bubbleColor, opacity: 0.6 }]}>
        <Ionicons name="alert-circle-outline" size={18} color={contentColor} />
        <ThemedText type="small" style={{ color: contentColor }}>
          Voice note unavailable
        </ThemedText>
      </View>
    );
  }

  if (audioModule.status !== 'ready' || !signedUrl) {
    return (
      <View style={[styles.bubble, { backgroundColor: bubbleColor, opacity: 0.6 }]}>
        <Ionicons name="mic-outline" size={18} color={contentColor} />
        <ThemedText type="small" style={{ color: contentColor }}>
          Voice note · {formatTime(durationSeconds)}
        </ThemedText>
      </View>
    );
  }

  return (
    <VoiceNotePlayer
      url={signedUrl}
      durationSeconds={durationSeconds}
      bars={bars}
      bubbleColor={bubbleColor}
      contentColor={contentColor}
      module={audioModule.module}
    />
  );
}

function VoiceNotePlayer({
  url,
  durationSeconds,
  bars,
  bubbleColor,
  contentColor,
  module,
}: {
  url: string;
  durationSeconds: number;
  bars: number[];
  bubbleColor: string;
  contentColor: string;
  module: AudioModule;
}) {
  const { useAudioPlayer, useAudioPlayerStatus } = module;
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const [speedIndex, setSpeedIndex] = useState(0);
  const waveformWidth = useRef(0);

  const duration = status.duration || durationSeconds;
  const progress = duration > 0 ? Math.min(1, status.currentTime / duration) : 0;
  const litBars = Math.round(progress * bars.length);

  function togglePlay() {
    if (status.playing) {
      player.pause();
    } else {
      player.play();
    }
  }

  function cycleSpeed() {
    const nextIndex = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(nextIndex);
    player.setPlaybackRate(SPEEDS[nextIndex]);
  }

  function handleScrub(event: GestureResponderEvent) {
    if (waveformWidth.current <= 0) return;
    const fraction = Math.max(0, Math.min(1, event.nativeEvent.locationX / waveformWidth.current));
    player.seekTo(fraction * duration);
  }

  return (
    <View style={[styles.bubble, { backgroundColor: bubbleColor }]}>
      <Pressable onPress={togglePlay} hitSlop={8}>
        <Ionicons name={status.playing ? 'pause' : 'play'} size={20} color={contentColor} />
      </Pressable>

      <Pressable
        style={styles.waveform}
        onLayout={(e) => {
          waveformWidth.current = e.nativeEvent.layout.width;
        }}
        onPress={handleScrub}>
        {bars.map((height, index) => (
          <View
            key={index}
            style={[
              styles.bar,
              {
                height: 3 + height * 16,
                backgroundColor: contentColor,
                opacity: index < litBars ? 1 : 0.35,
              },
            ]}
          />
        ))}
      </Pressable>

      <ThemedText
        type="small"
        style={[styles.time, { color: contentColor }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}>
        {status.currentTime > 0 ? formatTime(status.currentTime) : formatTime(duration)}
      </ThemedText>

      <Pressable onPress={cycleSpeed} hitSlop={8} style={[styles.speedBadge, { borderColor: contentColor }]}>
        <ThemedText
          type="small"
          style={{ color: contentColor, fontWeight: '700' }}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}>
          {SPEEDS[speedIndex]}x
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 20,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minWidth: 200,
  },
  waveform: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 24,
    // The bars are fixed-pixel width, not flexible — if this row ever
    // gets squeezed narrower than their combined natural width (e.g.
    // under a larger system text size, which grows the time/speed
    // labels next to this but leaves these bars untouched), they'd
    // otherwise spill out past this container's own edge and visibly
    // sit on top of those labels instead of just running out of room.
    overflow: 'hidden',
  },
  bar: {
    width: 3,
    borderRadius: 2,
  },
  time: {
    flexShrink: 0,
  },
  speedBadge: {
    flexShrink: 0,
    minWidth: 34,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
});
