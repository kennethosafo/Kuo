import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { Colors, type ThemeColor } from '@/constants/theme';

type ThemeMode = 'dark' | 'light';
// What the user actually picked in the profile settings sheet: a fixed
// mode, or 'system' to track the device's OS appearance live.
export type ThemePreference = ThemeMode | 'system';

const STORAGE_KEY = 'fie.themeMode';

interface ThemeContextValue {
  // The resolved mode the app is rendering with right now — after
  // applying a 'system' preference to the current OS scheme.
  mode: ThemeMode;
  preference: ThemePreference;
  // Kept for existing callers; equivalent to setPreference with a fixed mode.
  setMode: (mode: ThemeMode) => void;
  setPreference: (preference: ThemePreference) => void;
  colors: Record<ThemeColor, string>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// The theme follows the OS scheme by default (matching app.json's
// userInterfaceStyle: "automatic", so splash/system UI and app content
// now agree). A manual pick from the profile settings sheet (Light /
// Dark / System) persists via AsyncStorage; 'system' resumes live OS
// tracking, so useColorScheme changes re-render automatically.
export function ThemeModeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, _setPreference] = useState<ThemePreference>('system');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === 'light' || stored === 'dark' || stored === 'system') _setPreference(stored);
    });
  }, []);

  function setPreference(next: ThemePreference) {
    _setPreference(next);
    AsyncStorage.setItem(STORAGE_KEY, next);
  }

  function setMode(next: ThemeMode) {
    setPreference(next);
  }

  const mode: ThemeMode = preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference;

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, preference, setMode, setPreference, colors: Colors[mode] }),
    [mode, preference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useThemeMode() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useThemeMode must be used within a ThemeModeProvider');
  return ctx;
}
