import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useMutedPhrases } from '@/hooks/use-muted-phrases';
import { useTheme } from '@/hooks/use-theme';
import { safeBack } from '@/lib/navigation';

export default function MutedPhrasesScreen() {
  const theme = useTheme();
  const { phrases, isLoading, error, add, remove } = useMutedPhrases();
  const [draft, setDraft] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  async function handleAdd() {
    if (!draft.trim() || isAdding) return;
    setIsAdding(true);
    await add(draft);
    setIsAdding(false);
    setDraft('');
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/safety')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Muted phrases</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      <View style={styles.inputRow}>
        <TextInput
          placeholder="Add a word or phrase"
          placeholderTextColor={theme.textSecondary}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={handleAdd}
          returnKeyType="done"
          maxLength={60}
          style={[styles.input, { backgroundColor: theme.surface, color: theme.text }]}
        />
        <Pressable
          onPress={handleAdd}
          disabled={!draft.trim() || isAdding}
          style={[styles.addButton, { backgroundColor: theme.accent, opacity: draft.trim() ? 1 : 0.5 }]}>
          {isAdding ? (
            <ActivityIndicator size="small" color={theme.accentText} />
          ) : (
            <Ionicons name="add" size={20} color={theme.accentText} />
          )}
        </Pressable>
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={phrases}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                {error ? 'Couldn’t load muted phrases.' : 'Kasa containing a muted phrase won’t show up in your feed.'}
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.row, { backgroundColor: theme.surface }]}>
              <ThemedText type="default" style={styles.rowText}>
                {item.phrase}
              </ThemedText>
              <Pressable onPress={() => remove(item.id)} hitSlop={8}>
                <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
              </Pressable>
            </View>
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
        />
      )}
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
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  input: {
    flex: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    fontSize: 16,
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: {
    marginTop: Spacing.six,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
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
  emptyState: {
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.six,
    alignItems: 'center',
  },
});
