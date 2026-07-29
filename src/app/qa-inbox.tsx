import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { showToast } from '@/components/ui/toast';
import { Radius, Spacing } from '@/constants/theme';
import { useQaInbox } from '@/hooks/use-qa-inbox';
import { useRelativeTime } from '@/hooks/use-relative-time';
import { useTheme } from '@/hooks/use-theme';
import { safeBack } from '@/lib/navigation';
import { answerQuestionRequest, deleteQuestionRequest } from '@/lib/qa';
import type { InboxQuestion } from '@/types/database';

function QuestionRow({
  question,
  onDone,
  onFailed,
}: {
  question: InboxQuestion;
  onDone: (questionId: string) => void;
  onFailed: () => void;
}) {
  const theme = useTheme();
  const relativeTime = useRelativeTime(question.created_at);
  const [isAnswering, setIsAnswering] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);

  async function handleSendAnswer() {
    if (!draft.trim() || isSending) return;
    setIsSending(true);
    const { error } = await answerQuestionRequest(question.id, draft);
    setIsSending(false);
    if (error) {
      showToast({ message: error.message, tone: 'danger' });
      onFailed();
    } else {
      showToast({ message: 'Answer posted to your feed.' });
      onDone(question.id);
    }
  }

  function handleDelete() {
    showActionSheet({
      title: 'Delete this question?',
      message: 'This can’t be undone.',
      options: [
        {
          label: 'Delete',
          destructive: true,
          onPress: async () => {
            onDone(question.id);
            const { error } = await deleteQuestionRequest(question.id);
            if (error) {
              showToast({ message: 'Couldn’t delete that question, please try again.', tone: 'danger' });
              onFailed();
            }
          },
        },
      ],
    });
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <ThemedText type="default">{question.content}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {relativeTime} · anonymous
      </ThemedText>

      {isAnswering ? (
        <View style={styles.answerComposer}>
          <TextInput
            placeholder="Your answer — posted publicly as a Kasa"
            placeholderTextColor={theme.textSecondary}
            value={draft}
            onChangeText={setDraft}
            multiline
            maxLength={2000}
            autoFocus
            style={[styles.answerInput, { backgroundColor: theme.surfaceSelected, color: theme.text }]}
          />
          <View style={styles.answerActions}>
            <Pressable onPress={() => setIsAnswering(false)} hitSlop={8} disabled={isSending}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                Cancel
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={handleSendAnswer}
              disabled={!draft.trim() || isSending}
              style={[styles.sendButton, { backgroundColor: theme.accent, opacity: draft.trim() ? 1 : 0.5 }]}>
              {isSending ? (
                <ActivityIndicator size="small" color={theme.accentText} />
              ) : (
                <ThemedText type="smallBold" style={{ color: theme.accentText }}>
                  Post answer
                </ThemedText>
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <Pressable
            onPress={() => setIsAnswering(true)}
            style={[styles.answerButton, { backgroundColor: theme.accent }]}>
            <ThemedText type="smallBold" style={{ color: theme.accentText }}>
              Answer
            </ThemedText>
          </Pressable>
          <Pressable onPress={handleDelete} hitSlop={8} style={styles.deleteButton}>
            <Ionicons name="trash-outline" size={18} color={theme.textSecondary} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

export default function QaInboxScreen() {
  const theme = useTheme();
  const { questions, isLoading, error, refresh, removeFromList } = useQaInbox();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/profile')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Q&A inbox</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={questions}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                {error
                  ? 'Couldn’t load your questions.'
                  : 'Questions people ask you will show up here. Share your Q&A link from your profile to get started.'}
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => (
            <QuestionRow question={item} onDone={removeFromList} onFailed={refresh} />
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
  loading: {
    marginTop: Spacing.six,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
  },
  card: {
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  answerButton: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  deleteButton: {
    padding: Spacing.one,
  },
  answerComposer: {
    gap: Spacing.two,
  },
  answerInput: {
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 15,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  answerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sendButton: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  emptyState: {
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.six,
    alignItems: 'center',
  },
});
