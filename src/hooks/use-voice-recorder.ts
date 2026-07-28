import { useEffect, useRef } from 'react';

import type { AudioModule } from '@/hooks/use-audio-module';

// Only ever called from a component that already confirmed the module
// is loaded (see VoiceRecorderButton) — the module's own hooks
// (useAudioRecorder/useAudioRecorderState) are called unconditionally
// here, same as any other hook, which is only safe because this
// component tree doesn't mount until that's already true.
export function useVoiceRecorder(audioModule: AudioModule) {
  const { useAudioRecorder, useAudioRecorderState, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync } =
    audioModule;

  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const state = useAudioRecorderState(recorder, 100);

  // VoiceRecorderButton's PanResponder is created once (via useRef) so
  // its handlers permanently close over whichever start/stopAndGetResult
  // existed at that first render — reading `state.durationMillis`
  // directly there would always see that first render's stale (zero)
  // snapshot. A ref sidesteps that: the closure captures the ref
  // itself (stable identity), and .current is read at call time.
  const durationRef = useRef(0);
  useEffect(() => {
    durationRef.current = state.durationMillis;
  }, [state.durationMillis]);

  async function start(): Promise<boolean> {
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) return false;
    // expo-audio requires recording to be explicitly enabled via the
    // audio mode — unlike expo-av, it isn't implied by permission grant.
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    return true;
  }

  // Returns null for a too-short recording (accidental tap) rather
  // than sending a near-silent blip.
  async function stopAndGetResult(): Promise<{ uri: string; durationSeconds: number } | null> {
    const durationSeconds = Math.round(durationRef.current / 1000);
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    const uri = recorder.uri;
    if (!uri || durationSeconds < 1) return null;
    return { uri, durationSeconds };
  }

  function discard() {
    recorder
      .stop()
      .catch(() => {})
      .finally(() => setAudioModeAsync({ allowsRecording: false }).catch(() => {}));
  }

  return {
    isRecording: state.isRecording,
    durationMillis: state.durationMillis,
    metering: state.metering,
    start,
    stopAndGetResult,
    discard,
  };
}
