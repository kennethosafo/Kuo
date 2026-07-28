import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { POST_CATEGORIES } from '@/constants/post-categories';
import { useTheme } from '@/hooks/use-theme';
import type { PostCategory } from '@/types/database';

interface CategoryPickerProps {
  value: PostCategory;
  onChange: (value: PostCategory) => void;
}

export function CategoryPicker({ value, onChange }: CategoryPickerProps) {
  const theme = useTheme();

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
      {POST_CATEGORIES.map((category) => {
        const selected = category.value === value;
        return (
          <Pressable
            key={category.value}
            onPress={() => onChange(category.value)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? theme.accent : theme.surface,
                borderColor: selected ? theme.accent : theme.border,
              },
            ]}>
            <ThemedText
              type="small"
              style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
              {category.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  chip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
