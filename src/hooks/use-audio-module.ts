import { requireOptionalNativeModule } from 'expo-modules-core';
import { useEffect, useState } from 'react';

export type AudioModule = typeof import('expo-audio');

// expo-video and expo-linear-gradient both turned out to be missing
// their native module in this project's Expo Go client despite the
// JS package installing and typechecking fine — expo-audio has the
// same gap ("Cannot find native module 'ExpoAudio'"), confirmed live.
// expo-audio's own top-level code (AudioModule.js) calls
// requireNativeModule('ExpoAudio'), which throws synchronously the
// moment expo-audio is require()'d — but that throw kept escaping a
// try/catch wrapped around the require() call itself (still an
// "Uncaught Error" at the useEffect boundary), so instead of ever
// calling require('expo-audio') when the module is missing, probe
// with expo-modules-core's own lookup (the same one
// requireNativeModule uses internally) which returns null instead of
// throwing. require('expo-audio') is only reached once that lookup
// confirms the native module actually exists.
export type AudioModuleStatus =
  | { status: 'loading' }
  | { status: 'ready'; module: AudioModule }
  | { status: 'unavailable' };

export function useAudioModule(): AudioModuleStatus {
  const [state, setState] = useState<AudioModuleStatus>({ status: 'loading' });

  useEffect(() => {
    if (!requireOptionalNativeModule('ExpoAudio')) {
      setState({ status: 'unavailable' });
      return;
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const module = require('expo-audio') as AudioModule;
      setState({ status: 'ready', module });
    } catch {
      setState({ status: 'unavailable' });
    }
  }, []);

  return state;
}
