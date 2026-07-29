import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';

// One toggle per push category, writing profiles.push_muted_types
// (0097_push_tokens.sql). "Connections" is a single switch over the
// two connection notification types — nobody wants to mute requests
// and acceptances separately. These only silence the PUSH; in-app
// notification rows are still created for everything.
const CATEGORIES: { key: string; label: string; types: string[] }[] = [
  { key: 'dm', label: 'Direct messages', types: ['dm'] },
  { key: 'like', label: 'Likes', types: ['like'] },
  { key: 'comment', label: 'Comments', types: ['comment'] },
  { key: 'reply', label: 'Replies', types: ['reply'] },
  { key: 'mention', label: 'Mentions', types: ['mention'] },
  { key: 'kuo_message', label: 'Kuo messages', types: ['kuo_message'] },
  { key: 'connections', label: 'Connections', types: ['connection_request', 'connection_accepted'] },
  { key: 'story_reaction', label: 'Story reactions', types: ['story_reaction'] },
];

// Each row saves immediately on toggle — same independent-preferences
// shape as hidden-categories.tsx, not a form with one submit action.
// Unlike that screen (switch on = hidden), here the switch is the
// positive case: on means pushes for this category are ENABLED, which
// reads naturally under the screen's "Push notifications" title.
export default function PushPreferencesScreen() {
  const theme = useTheme();
  const { session, profile, refreshProfile } = useAuth();
  const [muted, setMuted] = useState<string[]>(profile?.push_muted_types ?? []);
  const [savingValue, setSavingValue] = useState<string | null>(null);

  async function toggle(category: (typeof CATEGORIES)[number]) {
    if (!session) return;
    // A category counts as enabled unless every one of its types is
    // muted (matters only for "Connections", which covers two types).
    const isEnabled = !category.types.every((t) => muted.includes(t));
    const next = isEnabled
      ? [...muted, ...category.types.filter((t) => !muted.includes(t))]
      : muted.filter((t) => !category.types.includes(t));

    setSavingValue(category.key);
    setMuted(next);

    const { error } = await supabase.from('profiles').update({ push_muted_types: next }).eq('id', session.user.id);
    setSavingValue(null);

    if (error) {
      setMuted(muted);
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
        <ThemedText type="heading">Push notifications</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      <ThemedText type="small" themeColor="textSecondary" style={styles.subtitle}>
        Turn off a category to stop push notifications for it. You’ll still see everything in the app.
      </ThemedText>

      <View style={styles.content}>
        {CATEGORIES.map((category) => (
          <View key={category.key} style={[styles.row, { backgroundColor: theme.surface }]}>
            <ThemedText type="default" style={styles.rowText}>
              {category.label}
            </ThemedText>
            <Switch
              value={!category.types.every((t) => muted.includes(t))}
              onValueChange={() => toggle(category)}
              disabled={savingValue === category.key}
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
