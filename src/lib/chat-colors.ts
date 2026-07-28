import type { ThemeColor } from '@/constants/theme';

// Deterministic per-sender color for group chat — same idea as
// WhatsApp/Telegram group name colors, so a busy Kuo channel is
// scannable at a glance without reading every name. Built from the
// app's own muted palette (plus three hand-picked soft hues in the
// same family) rather than industry apps' usual bright/saturated set,
// to stay consistent with this app's "muted, never neon" design
// language. `theme.like` is deliberately excluded — it's now the same
// value as `theme.accent` (hearts use the app's one accent color, not
// a separate hue), so including both here would just repeat a color.
const EXTRA_HUES = ['#B7A6D9', '#7FC4B8', '#C9A66B'] as const;

export function getSenderColor(userId: string, theme: Record<ThemeColor, string>): string {
  const palette = [theme.accent, theme.warning, theme.success, ...EXTRA_HUES];
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % palette.length;
  return palette[index];
}
