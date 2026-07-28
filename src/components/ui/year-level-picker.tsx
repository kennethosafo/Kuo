import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const YEAR_LEVELS = ['Level 100', 'Level 200', 'Level 300', 'Level 400', 'Postgrad'];

interface YearLevelPickerProps {
  value: string | null;
  onChange: (value: string) => void;
}

export function YearLevelPicker({ value, onChange }: YearLevelPickerProps) {
  const theme = useTheme();

  return (
    <View style={styles.chipRow}>
      {YEAR_LEVELS.map((level) => {
        const selected = level === value;
        return (
          <Pressable
            key={level}
            onPress={() => onChange(level)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? theme.accent : theme.surface,
                borderColor: selected ? theme.accent : theme.border,
              },
            ]}>
            <ThemedText type="small" style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
              {level}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
