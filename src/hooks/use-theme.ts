import { useThemeMode } from '@/contexts/theme-context';

export function useTheme() {
  return useThemeMode().colors;
}
