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
        {[0, 1, 2].map((row) => (
          <View key={row} style={styles.gridRow}>
            {[0, 1, 2].map((col) => {
              const index = row * 3 + col;
              const cell = state.board[index];
              return (
                <Pressable
                  key={col}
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
              );
            })}
          </View>
        ))}
      </View>

      <ThemedText type="small" themeColor={state.status === 'won' && state.winner === myMark ? 'accentStrong' : 'textSecondary'}>
        {statusLine}
      </ThemedText>
    </Pressable>
  );
}

const CELL_SIZE = 56;
const GRID_GAP = Spacing.two;

const styles = StyleSheet.create({
  card: {
    // Hug the grid exactly — a fixed-width card inside a chat row was
    // what let the old flex-wrap grid collapse into two columns
    // (reported live 2026-07-29). Rows are explicit now, so the 3x3
    // shape is structural, not computed.
    alignSelf: 'flex-start',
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
    gap: GRID_GAP,
  },
  gridRow: {
    flexDirection: 'row',
    gap: GRID_GAP,
  },
  cell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
