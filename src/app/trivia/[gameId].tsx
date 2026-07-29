import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTriviaGame } from '@/hooks/use-trivia';
import { hexToRgba } from '@/lib/color-utils';
import { safeBack } from '@/lib/navigation';
import type { TriviaScoreEntry } from '@/types/database';

// Must match the ANSWER_WINDOW constant in 0105_trivia.sql — this is a
// visual aid only; answer_trivia_question() enforces the real window
// server-side.
const QUESTION_SECONDS = 20;
const TOTAL_QUESTIONS = 10;

const OPTION_LABELS = ['A', 'B', 'C', 'D'];

function useCountdown(questionStartedAt: string | null, questionIndex: number) {
  const [secondsLeft, setSecondsLeft] = useState(QUESTION_SECONDS);
  useEffect(() => {
    if (!questionStartedAt) {
      setSecondsLeft(QUESTION_SECONDS);
      return;
    }
    const startedAt = new Date(questionStartedAt).getTime();
    const tick = () => {
      const elapsed = (Date.now() - startedAt) / 1000;
      setSecondsLeft(Math.max(0, QUESTION_SECONDS - elapsed));
    };
    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
    // questionIndex restarts the bar on every advance even if the
    // server timestamp lands identical to the previous question's.
  }, [questionStartedAt, questionIndex]);
  return secondsLeft;
}

function ScoresCard({ scores, limit }: { scores: TriviaScoreEntry[]; limit?: number }) {
  const theme = useTheme();
  const rows = limit ? scores.slice(0, limit) : scores;
  if (rows.length === 0) return null;
  return (
    <View style={[styles.scoresCard, CardShadow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.scoresTitle}>
        SCORES
      </ThemedText>
      {rows.map((entry, index) => (
        <View key={entry.user_id} style={styles.scoreRow}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.scoreRank}>
            {index + 1}
          </ThemedText>
          <ThemedText type="default" numberOfLines={1} style={styles.scoreName}>
            {entry.full_name}
          </ThemedText>
          <ThemedText type="defaultBold" themeColor="accentStrong">
            {entry.correct}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

export default function TriviaGameScreen() {
  const theme = useTheme();
  const { gameId, channelId } = useLocalSearchParams<{ gameId: string; channelId: string }>();
  const { state, isLoading, error, isHost, begin, answer, advance, cancel } = useTriviaGame(channelId, gameId);

  // The option THIS device picked for the CURRENT question — reset on
  // every advance. Correctness is never shown client-side (the view
  // deliberately doesn't expose correct_index — see 0105_trivia.sql);
  // the picked card just goes into a waiting state.
  const [picked, setPicked] = useState<number | null>(null);
  const [isActing, setIsActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const questionIndex = state?.current_question_index ?? 0;
  useEffect(() => {
    setPicked(null);
    setActionError(null);
  }, [questionIndex]);

  const secondsLeft = useCountdown(state?.status === 'active' ? state.question_started_at : null, questionIndex);

  async function run(action: () => Promise<string | null>) {
    setIsActing(true);
    setActionError(null);
    const failure = await action();
    if (failure) setActionError(failure);
    setIsActing(false);
  }

  function handleAnswer(index: number) {
    if (picked !== null || secondsLeft <= 0 || isActing) return;
    setPicked(index);
    run(async () => {
      const failure = await answer(index);
      // A late/duplicate answer un-picks so the player can see why.
      if (failure) setPicked(null);
      return failure;
    });
  }

  const backToChannel = () => safeBack(state ? `/kuo-chat/${state.community_id}` : '/(tabs)');

  let body: React.ReactNode;
  if (isLoading) {
    body = <ActivityIndicator color={theme.accent} style={styles.loading} />;
  } else if (!state || error) {
    body = (
      <View style={styles.centerState}>
        <Ionicons name="alert-circle-outline" size={40} color={theme.textSecondary} />
        <ThemedText type="default" themeColor="textSecondary" style={styles.centerText}>
          {error ?? 'This game room isn’t available.'}
        </ThemedText>
        <View style={styles.centerButton}>
          <Button label="Back to channel" variant="secondary" onPress={backToChannel} />
        </View>
      </View>
    );
  } else if (state.status === 'lobby') {
    body = (
      <View style={styles.centerState}>
        <View style={[styles.heroIcon, { backgroundColor: hexToRgba(theme.accent, 0.15) }]}>
          <Ionicons name="game-controller" size={36} color={theme.accent} />
        </View>
        <ThemedText type="title" style={styles.centerText}>
          Trivia
        </ThemedText>
        <ThemedText type="default" themeColor="textSecondary" style={styles.centerText}>
          Hosted by {state.host_display_name} · {state.member_count}{' '}
          {state.member_count === 1 ? 'member' : 'members'} in this Kuo
        </ThemedText>
        <ThemedText type="default" themeColor="textSecondary" style={styles.centerText}>
          {isHost ? 'Start the round when everyone’s in.' : 'Waiting for the host to start…'}
        </ThemedText>
        {isHost ? (
          <View style={styles.centerButton}>
            <Button label="Start round" loading={isActing} onPress={() => run(begin)} />
          </View>
        ) : null}
      </View>
    );
  } else if (state.status === 'finished') {
    const podium = state.scores.slice(0, 3);
    const medals = ['trophy', 'medal', 'medal-outline'] as const;
    body = (
      <View style={styles.centerState}>
        <ThemedText type="title" style={styles.centerText}>
          Game over
        </ThemedText>
        {podium.length === 0 ? (
          <ThemedText type="default" themeColor="textSecondary" style={styles.centerText}>
            No one scored this time.
          </ThemedText>
        ) : (
          <View style={styles.podium}>
            {podium.map((entry, index) => (
              <View
                key={entry.user_id}
                style={[
                  styles.podiumRow,
                  CardShadow,
                  { backgroundColor: theme.surface, borderColor: index === 0 ? theme.accent : theme.border },
                ]}>
                <Ionicons name={medals[index]} size={22} color={index === 0 ? theme.accent : theme.textSecondary} />
                <ThemedText type="defaultBold" numberOfLines={1} style={styles.scoreName}>
                  {entry.full_name}
                </ThemedText>
                <ThemedText type="defaultBold" themeColor="accentStrong">
                  {entry.correct}/{entry.total}
                </ThemedText>
              </View>
            ))}
          </View>
        )}
        <View style={styles.centerButton}>
          <Button label="Back to channel" onPress={backToChannel} />
        </View>
      </View>
    );
  } else {
    // status === 'active'
    const options = state.current_options ?? [];
    const progress = secondsLeft / QUESTION_SECONDS;
    body = (
      <ScrollView style={styles.flex} contentContainerStyle={styles.questionContent}>
        <View style={styles.questionMetaRow}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            QUESTION {questionIndex + 1} OF {TOTAL_QUESTIONS}
          </ThemedText>
          <ThemedText type="smallBold" themeColor={secondsLeft <= 5 ? 'danger' : 'textSecondary'}>
            {Math.ceil(secondsLeft)}s
          </ThemedText>
        </View>
        <View style={[styles.timerTrack, { backgroundColor: theme.surfaceSelected }]}>
          <View
            style={[
              styles.timerFill,
              {
                width: `${progress * 100}%`,
                backgroundColor: secondsLeft <= 5 ? theme.danger : theme.accent,
              },
            ]}
          />
        </View>

        <View style={[styles.questionCard, CardShadow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <ThemedText type="heading" style={styles.questionText}>
            {state.current_question}
          </ThemedText>
        </View>

        {options.map((option, index) => {
          const isPicked = picked === index;
          const someonePicked = picked !== null;
          return (
            <Pressable
              key={index}
              onPress={() => handleAnswer(index)}
              disabled={someonePicked || secondsLeft <= 0 || isActing}
              style={[
                styles.optionCard,
                CardShadow,
                {
                  backgroundColor: isPicked ? theme.accent : theme.surface,
                  borderColor: isPicked ? theme.accent : theme.border,
                  opacity: someonePicked && !isPicked ? 0.5 : 1,
                },
              ]}>
              <View
                style={[
                  styles.optionBadge,
                  { backgroundColor: isPicked ? hexToRgba(theme.accentText, 0.12) : theme.surfaceSelected },
                ]}>
                <ThemedText type="smallBold" style={{ color: isPicked ? theme.accentText : theme.text }}>
                  {OPTION_LABELS[index]}
                </ThemedText>
              </View>
              <ThemedText type="default" style={[styles.optionText, { color: isPicked ? theme.accentText : theme.text }]}>
                {option}
              </ThemedText>
            </Pressable>
          );
        })}

        {picked !== null ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.waitingText}>
            Answer locked in — waiting for the host’s next question…
          </ThemedText>
        ) : secondsLeft <= 0 ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.waitingText}>
            Time’s up for this one.
          </ThemedText>
        ) : null}

        {isHost ? (
          <View style={styles.hostControls}>
            <Button
              label={questionIndex + 1 >= TOTAL_QUESTIONS ? 'Finish game' : 'Next question'}
              loading={isActing}
              onPress={() => run(advance)}
            />
          </View>
        ) : null}

        <ScoresCard scores={state.scores} limit={5} />
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.topBar, { borderBottomColor: theme.border }]}>
        <Pressable onPress={backToChannel} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading" numberOfLines={1} style={styles.topBarTitle}>
          Trivia
        </ThemedText>
        {isHost && state && state.status !== 'finished' ? (
          <Pressable
            onPress={() => run(cancel)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Cancel game">
            <Ionicons name="close-circle-outline" size={24} color={theme.danger} />
          </Pressable>
        ) : (
          <View style={styles.topBarSpacer} />
        )}
      </View>
      {actionError ? (
        <ThemedText type="small" themeColor="danger" style={styles.actionError}>
          {actionError}
        </ThemedText>
      ) : null}
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topBarTitle: {
    flexShrink: 1,
  },
  topBarSpacer: {
    width: 24,
  },
  loading: {
    marginTop: Spacing.six,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  centerText: {
    textAlign: 'center',
  },
  centerButton: {
    alignSelf: 'stretch',
    marginTop: Spacing.two,
  },
  heroIcon: {
    width: 72,
    height: 72,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  podium: {
    alignSelf: 'stretch',
    gap: Spacing.two,
  },
  podiumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  questionContent: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
  },
  questionMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timerTrack: {
    height: 6,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  timerFill: {
    height: '100%',
    borderRadius: Radius.pill,
  },
  questionCard: {
    borderRadius: Radius.large,
    borderWidth: 1,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
  },
  questionText: {
    textAlign: 'center',
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  optionBadge: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    flex: 1,
  },
  waitingText: {
    textAlign: 'center',
  },
  hostControls: {
    marginTop: Spacing.two,
  },
  scoresCard: {
    borderRadius: Radius.medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  scoresTitle: {
    letterSpacing: 1,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  scoreRank: {
    width: 20,
    textAlign: 'center',
  },
  scoreName: {
    flex: 1,
  },
  actionError: {
    textAlign: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
});
