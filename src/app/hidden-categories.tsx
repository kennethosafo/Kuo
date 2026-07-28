import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { POST_CATEGORIES } from '@/constants/post-categories';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';

// Each row saves immediately on toggle — this screen is a set of
// independent on/off preferences, not a form with one submit action
// like edit-profile.tsx. The switch reads "Hide [category]" — on
// means hidden from the feed, matching the screen's own name.
export default function HiddenCategoriesScreen() {
  const theme = useTheme();
  const { session, profile, refreshProfile } = useAuth();
  const [hidden, setHidden] = useState<string[]>(profile?.hidden_categories ?? []);
  const [savingValue, setSavingValue] = useState<string | null>(null);

  async function toggle(categoryValue: string) {
    if (!session) return;
    const isHidden = hidden.includes(categoryValue);
    const next = isHidden ? hidden.filter((c) => c !== categoryValue) : [...hidden, categoryValue];

    setSavingValue(categoryValue);
    setHidden(next);

    const { error } = await supabase.from('profiles').update({ hidden_categories: next }).eq('id', session.user.id);
    setSavingValue(null);

    if (error) {
      setHidden(hidden);
      return;
    }
    await refreshProfile();
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/safety')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Hidden categories</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      <ThemedText type="small" themeColor="textSecondary" style={styles.subtitle}>
        Kasa in a hidden category won’t show up in your feed. Your own Kasa is never hidden from you.
      </ThemedText>

      <View style={styles.content}>
        {POST_CATEGORIES.map((category) => (
          <View key={category.value} style={[styles.row, { backgroundColor: theme.surface }]}>
            <ThemedText type="default" style={styles.rowText}>
              {category.label}
            </ThemedText>
            <Switch
              value={hidden.includes(category.value)}
              onValueChange={() => toggle(category.value)}
              disabled={savingValue === category.value}
              trackColor={{ true: theme.accent, false: theme.surfaceSelected }}
            />
          </View>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  subtitle: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
  },
  content: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  rowText: {
    flex: 1,
  },
});
