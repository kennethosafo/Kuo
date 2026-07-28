/**
 * Kuo design tokens. The active palette is chosen by ThemeModeProvider
 * (src/contexts/theme-context.tsx): the OS scheme by default, or a
 * user-picked override from the profile settings sheet.
 */

import '@/global.css';

import { Platform } from 'react-native';

// One signature palette: Soft Sky Blue as the single accent, Warm Gray
// as the neutral family, Charcoal for text. Spotlight is distinguished
// with a warm cream card + the same sky-blue border/chip — not a
// separate gold identity, so the whole app reads as one consistent
// color system. `like` is the same accent blue, not a separate hue —
// a heart is engagement, not a semantic danger/warning/success signal,
// so it doesn't get its own color the way those do. warning/danger/
// success stay muted, desaturated, and reserved for actual
// warning/error/success states, never used as decoration.
export const Colors = {
  light: {
    background: '#F4F4F2',
    surface: '#FFFFFF',
    surfaceSelected: '#E8E7E3',
    border: '#E2E0DB',
    text: '#222222',
    textSecondary: '#6E6C68',
    accent: '#6FB7E9',
    accentText: '#14232E',
    // Accent-colored TEXT on background/surface. accent itself is only
    // ~2.2:1 on #F4F4F2 — fine for fills/icons, failing for text — so
    // links, retries, and accent-tinted labels use this deeper shade
    // instead: 4.9:1 on background, 5.4:1 on surface. Fills stay accent
    // with accentText on top; this is never a fill color.
    accentStrong: '#2A6FA3',
    like: '#6FB7E9',
    spotlightBg: '#F3EFE6',
    spotlightBorder: '#AFC7E2',
    spotlightAccent: '#6FB7E9',
    danger: '#D97A6C',
    warning: '#D8A857',
    success: '#7FAE8C',
  },
  dark: {
    background: '#1B1A18',
    surface: '#242321',
    surfaceSelected: '#2E2C29',
    border: '#3A3835',
    text: '#F4F4F2',
    textSecondary: '#A6A29B',
    accent: '#6FB7E9',
    accentText: '#14232E',
    // Dark-side counterpart of the light theme's accentStrong — accent
    // itself already passes on #1B1A18 (7.9:1), this slightly lighter
    // shade (9.8:1) keeps accent text legible on the dark stage.
    accentStrong: '#93C9EF',
    like: '#6FB7E9',
    spotlightBg: '#16232C',
    spotlightBorder: '#2C4A5E',
    spotlightAccent: '#6FB7E9',
    danger: '#E0897C',
    warning: '#E0B972',
    success: '#8FC29D',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  small: 12,
  medium: 16,
  large: 20,
  pill: 999,
} as const;

// A whisper-soft card shadow (Notion/Airbnb-style ambient elevation,
// not a heavy drop shadow) to lift white cards off the warm gray
// background. Android has no shadow props, so `elevation` stands in.
export const CardShadow = {
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.06,
  shadowRadius: 6,
  elevation: 2,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
