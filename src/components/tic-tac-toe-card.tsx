import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/ui/toast';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { makeTicTacToeMoveRequest, type TicTacToeState } from '@/lib/games';
import { captureException } from '@/lib/sentry';

// The tic-tac-toe board rendered inside a chat bubble (0106). It's a
// dumb renderer — turn order, legal cells, and win/draw are all
// enforced by make_tic_tac_toe_move() server-side; a rejected tap
// just toasts the server's reason (e.g. "Not your turn" if the other
// player raced you to it).
export function TicTacToeCard({
  gameId,
  state,
  currentUserId,
  onLongPress,
}: {
  gameId: string;
  state: TicTacToeState;
  currentUserId: string;
  onLongPress?: () => void;
}) {
  const theme = useTheme();

  const myMark: 'X' | 'O' = currentUserId === state.x_player ? 'X' : 'O';
  const isMyTurn = state.status === 'active' && state.turn === myMark;

  const statusLine =
    state.status === 'draw'
      ? "It's a draw"
      : state.status === 'won'
        ? state.winner === myMark
          ? 'You won 🎉'
          : 'You lost'
        : isMyTurn
          ? 'Your turn'
          : 'Waiting for their move…';

  async function handleCellPress(index: number) {
    if (!isMyTurn || state.board[index] !== null) return;
    const { error } = await makeTicTacToeMoveRequest(gameId, index);
    if (error) {
      captureException(error);
      showToast({ message: error.message, tone: 'danger' });
    }
    // No local mutation — the games realtime subscription lands the
    // new state a moment later, identical for both players.
  }

  return (
    <Pressable onLongPress={onLongPress} delayLongPress={350} style={[styles.card, CardShadow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.headerRow}>
        <Ionicons name="game-controller-outline" size={16} color={theme.accent} />
        <ThemedText type="smallBold">Tic-tac-toe</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          You are {myMark}
        </ThemedText>
      </View>

      <View style={styles.grid}>
        {state.board.map((cell, index) => (
          <Pressable
            key={index}
            onPress={() => handleCellPress(index)}
            disabled={!isMyTurn || cell !== null}
            accessibilityRole="button"
            accessibilityLabel={cell ? `Cell ${index + 1}, ${cell}` : `Cell ${index + 1}, empty`}
            style={[
              styles.cell,
              {
                backgroundColor: theme.surfaceSelected,
                opacity: isMyTurn && cell === null ? 1 : 0.75,
              },
            ]}>
            <ThemedText
              type="subtitle"
              style={{ color: cell === 'X' ? theme.accent : cell === 'O' ? theme.danger : 'transparent' }}>
              {cell ?? '·'}
            </ThemedText>
          </Pressable>
        ))}
      </View>

      <ThemedText type="small" themeColor={state.status === 'won' && state.winner === myMark ? 'accentStrong' : 'textSecondary'}>
        {statusLine}
      </ThemedText>
    </Pressable>
  );
}

const CELL_SIZE = 56;

const styles = StyleSheet.create({
  card: {
    width: CELL_SIZE * 3 + Spacing.three * 2 + Spacing.two * 2,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  cell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
