import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface ActionSheetOption {
  label: string;
  destructive?: boolean;
  onPress: () => void;
}

// Optional emoji row rendered between the header and the options —
// used by the DM long-press sheet for reactions. Matches the story
// viewer's reaction tray visual language (large glyphs, the selected
// one scaled up).
interface ActionSheetEmojiRow {
  emojis: readonly string[];
  selected?: string | null;
  onSelect: (emoji: string) => void;
}

interface ActionSheetConfig {
  title: string;
  message?: string;
  emojiRow?: ActionSheetEmojiRow;
  options: ActionSheetOption[];
}

// Imperative API mirroring Alert.alert's ergonomics (callable from plain
// functions, not just components) but rendered as our own bottom sheet.
// Needed because Alert.alert reliably supports at most ~3 buttons on
// Android, and the report-reason picker needs more than that.
let setConfig: ((config: ActionSheetConfig | null) => void) | null = null;

export function showActionSheet(config: ActionSheetConfig) {
  setConfig?.(config);
}

export function ActionSheetHost() {
  const theme = useTheme();
  const [config, _setConfig] = useState<ActionSheetConfig | null>(null);

  useEffect(() => {
    setConfig = _setConfig;
    return () => {
      setConfig = null;
    };
  }, []);

  function close() {
    _setConfig(null);
  }

  return (
    <Modal visible={!!config} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} />
      <SafeAreaView style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {config ? (
            <>
              <View style={styles.header}>
                <ThemedText type="smallBold">{config.title}</ThemedText>
                {config.message ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {config.message}
                  </ThemedText>
                ) : null}
              </View>

              {config.emojiRow ? (
                <View style={styles.emojiRow}>
                  {config.emojiRow.emojis.map((emoji) => (
                    <Pressable
                      key={emoji}
                      onPress={() => {
                        close();
                        config.emojiRow?.onSelect(emoji);
                      }}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`React with ${emoji}`}
                      accessibilityState={{ selected: config.emojiRow?.selected === emoji }}
                      style={styles.emojiButton}>
                      <ThemedText style={[styles.emoji, config.emojiRow?.selected === emoji && styles.emojiSelected]}>
                        {emoji}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {config.options.map((option) => (
                <Pressable
                  key={option.label}
                  onPress={() => {
                    close();
                    option.onPress();
                  }}
                  style={[styles.optionRow, { borderTopColor: theme.border }]}>
                  <ThemedText type="default" themeColor={option.destructive ? 'danger' : 'text'}>
                    {option.label}
                  </ThemedText>
                </Pressable>
              ))}
            </>
          ) : null}

          <Pressable onPress={close} style={[styles.cancelRow, { backgroundColor: theme.surfaceSelected }]}>
            <ThemedText type="smallBold">Cancel</ThemedText>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  sheetWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    margin: Spacing.three,
    borderRadius: Radius.large,
    borderWidth: 1,
    overflow: 'hidden',
    gap: Spacing.two,
  },
  header: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
    gap: 2,
  },
  emojiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  emojiButton: {
    padding: 2,
  },
  emoji: {
    // See the story viewer's reactionConfirmEmoji note — an emoji at a
    // fontSize taller than ThemedText's default lineHeight gets
    // clipped, so the lineHeight has to be overridden alongside.
    fontSize: 26,
    lineHeight: 32,
  },
  emojiSelected: {
    transform: [{ scale: 1.25 }],
  },
  optionRow: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  cancelRow: {
    marginTop: Spacing.two,
    marginHorizontal: Spacing.two,
    marginBottom: Spacing.two,
    borderRadius: Radius.medium,
    paddingVertical: Spacing.three,
    alignItems: 'center',
  },
});
