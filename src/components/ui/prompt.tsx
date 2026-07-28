import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface PromptConfig {
  title: string;
  message?: string;
  placeholder?: string;
  submitLabel?: string;
  onSubmit: (value: string) => void;
}

// Same imperative-API pattern as showActionSheet — a free text prompt
// with no built-in cross-platform equivalent (Alert.prompt is
// iOS-only, and this app targets Android too).
let setConfig: ((config: PromptConfig | null) => void) | null = null;

export function showPrompt(config: PromptConfig) {
  setConfig?.(config);
}

export function PromptHost() {
  const theme = useTheme();
  const [config, _setConfig] = useState<PromptConfig | null>(null);
  const [value, setValue] = useState('');

  useEffect(() => {
    setConfig = (next) => {
      setValue('');
      _setConfig(next);
    };
    return () => {
      setConfig = null;
    };
  }, []);

  function close() {
    _setConfig(null);
  }

  function handleSubmit() {
    const trimmed = value.trim();
    if (!trimmed || !config) return;
    const onSubmit = config.onSubmit;
    close();
    onSubmit(trimmed);
  }

  return (
    <Modal visible={!!config} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap} pointerEvents="box-none">
        <SafeAreaView style={styles.wrap} pointerEvents="box-none">
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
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

                <TextInput
                  autoFocus
                  multiline
                  placeholder={config.placeholder}
                  placeholderTextColor={theme.textSecondary}
                  value={value}
                  onChangeText={(text) => setValue(text.slice(0, 500))}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                />

                <View style={styles.actions}>
                  <Pressable onPress={close} style={[styles.actionButton, { backgroundColor: theme.surfaceSelected }]}>
                    <ThemedText type="smallBold">Cancel</ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={handleSubmit}
                    disabled={!value.trim()}
                    style={[styles.actionButton, { backgroundColor: theme.accent, opacity: value.trim() ? 1 : 0.5 }]}>
                    <ThemedText type="smallBold" style={{ color: theme.accentText }}>
                      {config.submitLabel ?? 'Submit'}
                    </ThemedText>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  wrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: '86%',
    borderRadius: Radius.large,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  header: {
    gap: 2,
  },
  input: {
    minHeight: 90,
    borderWidth: 1,
    borderRadius: Radius.medium,
    padding: Spacing.three,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  actionButton: {
    flex: 1,
    borderRadius: Radius.medium,
    paddingVertical: Spacing.three,
    alignItems: 'center',
  },
});
