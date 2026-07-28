import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { GHANA_UNIVERSITIES, OTHER_SCHOOL_OPTION } from '@/constants/ghana-universities';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface SchoolPickerProps {
  value: string | null;
  onChange: (school: string) => void;
}

// The list itself is a fixed starter set (see ghana-universities.ts),
// but the stored value is always free text — "Other" opens a text
// field rather than being a dead end, so a school missing from the
// list never blocks signup.
export function SchoolPicker({ value, onChange }: SchoolPickerProps) {
  const theme = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [showOtherInput, setShowOtherInput] = useState(false);
  const [otherText, setOtherText] = useState('');

  const filtered = GHANA_UNIVERSITIES.filter((school) =>
    school.toLowerCase().includes(query.trim().toLowerCase())
  );

  function openPicker() {
    setQuery('');
    setShowOtherInput(false);
    setOtherText('');
    setIsOpen(true);
  }

  function selectSchool(school: string) {
    onChange(school);
    setIsOpen(false);
  }

  function confirmOther() {
    if (!otherText.trim()) return;
    onChange(otherText.trim());
    setIsOpen(false);
  }

  return (
    <>
      <Pressable
        onPress={openPicker}
        style={[styles.field, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ThemedText type="default" themeColor={value ? 'text' : 'textSecondary'}>
          {value ?? 'Select your school'}
        </ThemedText>
        <Ionicons name="chevron-down" size={18} color={theme.textSecondary} />
      </Pressable>

      <Modal visible={isOpen} animationType="slide" onRequestClose={() => setIsOpen(false)}>
        <SafeAreaView style={[styles.modalSafeArea, { backgroundColor: theme.background }]}>
          <View style={styles.modalTopBar}>
            <Pressable onPress={() => setIsOpen(false)} hitSlop={8}>
              <Ionicons name="close" size={26} color={theme.text} />
            </Pressable>
            <ThemedText type="heading">Select your school</ThemedText>
            <View style={{ width: 26 }} />
          </View>

          {showOtherInput ? (
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.otherWrap}>
              <TextField
                label="School name"
                placeholder="Type your school"
                value={otherText}
                onChangeText={setOtherText}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={confirmOther}
              />
              <Button label="Use this" onPress={confirmOther} disabled={!otherText.trim()} />
            </KeyboardAvoidingView>
          ) : (
            <>
              <View style={styles.searchWrap}>
                <View style={[styles.searchBar, { backgroundColor: theme.surface }]}>
                  <Ionicons name="search" size={18} color={theme.textSecondary} />
                  <TextInput
                    placeholder="Search schools"
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.searchInput, { color: theme.text }]}
                    value={query}
                    onChangeText={setQuery}
                    autoCapitalize="none"
                  />
                </View>
              </View>

              <FlatList
                data={filtered}
                keyExtractor={(item) => item}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.listContent}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => selectSchool(item)}
                    style={[styles.row, { borderBottomColor: theme.border }]}>
                    <ThemedText type="default">{item}</ThemedText>
                  </Pressable>
                )}
                ListFooterComponent={
                  <Pressable
                    onPress={() => setShowOtherInput(true)}
                    style={[styles.row, { borderBottomColor: theme.border }]}>
                    <ThemedText type="default" themeColor="accentStrong">
                      {OTHER_SCHOOL_OPTION} (not listed)
                    </ThemedText>
                  </Pressable>
                }
              />
            </>
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  modalSafeArea: {
    flex: 1,
  },
  modalTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  searchWrap: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: Spacing.one,
  },
  listContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.six,
  },
  row: {
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  otherWrap: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
});
