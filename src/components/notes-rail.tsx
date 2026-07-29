import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useNotes } from '@/hooks/use-notes';
import { useTheme } from '@/hooks/use-theme';
import { getOrCreateDm } from '@/lib/messages';
import { deleteNoteRequest, setNoteRequest } from '@/lib/notes';
import type { Note } from '@/types/database';

const RING_SIZE = 60;
const MAX_NOTE_LENGTH = 60;

// Instagram Notes-style rail above the DM inbox. Visual language
// mirrors stories-rail.tsx (ring + label rows), but shares no logic
// with stories: one active note per user, visibility is the
// accepted-connections graph, and tapping a note opens a DM rather
// than a viewer.
export function NotesRail() {
  const theme = useTheme();
  const router = useRouter();
  const { profile } = useAuth();
  const { notes, isLoading, refresh } = useNotes();
  const [composerVisible, setComposerVisible] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const myNote = notes.find((note) => note.user_id === profile?.id) ?? null;
  const otherNotes = notes.filter((note) => note.user_id !== profile?.id);

  async function handleOpenDm(note: Note) {
    if (openingId) return;
    setOpeningId(note.user_id);

    const { data: conversationId, error } = await getOrCreateDm(note.user_id);

    setOpeningId(null);
    if (error || !conversationId) return;

    router.push({
      pathname: '/message/[conversationId]',
      params: {
        conversationId,
        otherUserId: note.user_id,
        otherUserName: note.author_full_name,
        otherUserAvatarUrl: note.author_avatar_url ?? '',
      },
    });
  }

  if (isLoading) return null;

  const myInitial = (profile?.full_name ?? 'S').charAt(0).toUpperCase();

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.row}>
        <View style={styles.item}>
          <Pressable
            onPress={() => setComposerVisible(true)}
            style={[
              styles.ring,
              {
                borderColor: myNote ? theme.accent : theme.border,
                borderStyle: myNote ? 'solid' : 'dashed',
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={myNote ? 'Edit your note' : 'Leave a note'}>
            <Avatar url={profile?.avatar_url} label={myInitial} size={RING_SIZE - 8} />
            {myNote ? null : (
              <View style={[styles.addBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
                <Ionicons name="add" size={12} color={theme.accentText} />
              </View>
            )}
          </Pressable>
          {myNote ? (
            <ThemedText type="small" numberOfLines={2} style={styles.noteText}>
              {myNote.content}
            </ThemedText>
          ) : (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.label}>
              Leave a note
            </ThemedText>
          )}
        </View>

        {otherNotes.map((note) => (
          <NoteBubble key={note.id} note={note} disabled={!!openingId} onPress={() => handleOpenDm(note)} />
        ))}
      </ScrollView>

      <NoteComposer
        visible={composerVisible}
        existingNote={myNote}
        onClose={() => setComposerVisible(false)}
        onSaved={() => {
          setComposerVisible(false);
          refresh();
        }}
      />
    </>
  );
}

function NoteBubble({ note, disabled, onPress }: { note: Note; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  const initial = note.author_full_name.charAt(0).toUpperCase();
  const firstName = note.author_full_name.split(' ')[0];

  return (
    <View style={styles.item}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        style={[styles.ring, { borderColor: theme.border }]}
        accessibilityRole="button"
        accessibilityLabel={`Message ${note.author_full_name} about their note`}>
        <Avatar url={note.author_avatar_url} label={initial} size={RING_SIZE - 8} />
      </Pressable>
      <ThemedText type="small" numberOfLines={2} style={styles.noteText}>
        {note.content}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.label}>
        {firstName}
      </ThemedText>
    </View>
  );
}

function NoteComposer({
  visible,
  existingNote,
  onClose,
  onSaved,
}: {
  visible: boolean;
  existingNote: Note | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const { profile } = useAuth();
  const [draft, setDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Seed the draft from the existing note each time the composer opens,
  // so "edit" starts from what's live rather than a blank box.
  function handleShow() {
    setDraft(existingNote?.content ?? '');
    setError(null);
  }

  async function handleSave() {
    if (!profile || isSaving) return;
    const content = draft.trim();
    if (!content) return;
    setIsSaving(true);
    const { error: saveError } = await setNoteRequest(profile.id, content);
    setIsSaving(false);
    if (saveError) {
      setError('Couldn’t save your note — try again.');
      return;
    }
    setDraft('');
    onSaved();
  }

  async function handleClear() {
    if (!profile || isSaving) return;
    setIsSaving(true);
    const { error: deleteError } = await deleteNoteRequest(profile.id);
    setIsSaving(false);
    if (deleteError) {
      setError('Couldn’t clear your note — try again.');
      return;
    }
    setDraft('');
    onSaved();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onShow={handleShow} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <ThemedText type="subtitle">{existingNote ? 'Edit your note' : 'Leave a note'}</ThemedText>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            maxLength={MAX_NOTE_LENGTH}
            placeholder="Share a thought…"
            placeholderTextColor={theme.textSecondary}
            autoFocus
            multiline
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
          />
          <View style={styles.counterRow}>
            <ThemedText type="small" themeColor="textSecondary">
              {MAX_NOTE_LENGTH - draft.length}
            </ThemedText>
          </View>
          {error ? (
            <ThemedText type="small" themeColor="textSecondary">
              {error}
            </ThemedText>
          ) : null}
          <View style={styles.cardButtons}>
            <Button label="Save note" onPress={handleSave} loading={isSaving} disabled={!draft.trim()} />
            {existingNote ? (
              <Button label="Clear note" variant="secondary" onPress={handleClear} disabled={isSaving} />
            ) : null}
            <Pressable onPress={onClose} hitSlop={8} disabled={isSaving}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                Cancel
              </ThemedText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  item: {
    alignItems: 'center',
    gap: 4,
    width: RING_SIZE + 8,
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: Radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteText: {
    textAlign: 'center',
  },
  label: {
    textAlign: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  card: {
    alignSelf: 'stretch',
    borderRadius: Radius.large,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  input: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  counterRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: -Spacing.two,
  },
  cardButtons: {
    gap: Spacing.three,
    alignItems: 'center',
  },
});
