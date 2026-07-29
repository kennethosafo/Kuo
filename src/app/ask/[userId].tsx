import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { showToast } from '@/components/ui/toast';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { safeBack } from '@/lib/navigation';
import { askQuestionRequest } from '@/lib/qa';
import { captureException } from '@/lib/sentry';
import { formatQaLinkShareText } from '@/lib/share-text';
import { supabase } from '@/lib/supabase';
import type { ProfileView } from '@/types/database';

// Deep-link target for the Q&A share link (kuo://ask/<userId>, opened
// from web/app/q/[userId]). profiles has no username, so the link
// carries the profile id and the recipient is looked up through
// profile_view — the same view user/[id].tsx uses.
export default function AskScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { userId } = useLocalSearchParams<{ userId: string }>();

  const [recipient, setRecipient] = useState<ProfileView | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    supabase
      .from('profile_view')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        setRecipient(data);
        setIsLoading(false);
      });
  }, [userId]);

  async function handleSend() {
    if (!recipient || !draft.trim() || isSending) return;
    setIsSending(true);
    const { error } = await askQuestionRequest(recipient.id, draft);
    setIsSending(false);
    if (error) {
      // The server message is surfaced verbatim on purpose (beta
      // phase): a generic toast hid a real RLS rejection once already
      // (live 2026-07-29 — self-ask hit the no-self-questions policy
      // and read as a random failure). Sentry gets it too.
      captureException(error);
      showToast({ message: error.message || 'Couldn’t send your question, please try again.', tone: 'danger' });
    } else {
      setSent(true);
    }
  }

  const firstName = recipient?.full_name.trim().split(/\s+/)[0] ?? '';
  // Opening your OWN Q&A link — the database rejects self-questions
  // (0098's insert policy), so instead of a doomed composer show the
  // "this is yours, share it" state (the case every developer hits
  // first when testing their own link).
  const isSelf = !!recipient && recipient.id === session?.user.id;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Ask anonymously</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : !recipient ? (
        <View style={styles.emptyState}>
          <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            This Q&amp;A link doesn’t point at anyone on Kuo.
          </ThemedText>
        </View>
      ) : isSelf ? (
        <View style={styles.emptyState}>
          <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
            This is your own Q&amp;A link
          </ThemedText>
          <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            Share it with friends — their questions land in your Q&amp;A inbox. (You can’t ask yourself, that would be cheating.)
          </ThemedText>
          <Button
            label="Share your Q&A link"
            compact
            onPress={() => Share.share({ message: formatQaLinkShareText(recipient.id, recipient.full_name) })}
          />
        </View>
      ) : sent ? (
        <View style={styles.emptyState}>
          <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
            Sent!
          </ThemedText>
          <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {firstName} won’t know it was you. Get Kuo to get your own link.
          </ThemedText>
        </View>
      ) : (
        <View style={styles.content}>
          <View style={styles.recipientRow}>
            <Avatar url={recipient.avatar_url} label={recipient.full_name.charAt(0).toUpperCase()} size={44} />
            <ThemedText type="smallBold">Ask {firstName} anything</ThemedText>
          </View>

          <TextInput
            placeholder="Ask me anything…"
            placeholderTextColor={theme.textSecondary}
            value={draft}
            onChangeText={setDraft}
            multiline
            maxLength={500}
            autoFocus
            style={[styles.input, { backgroundColor: theme.surface, color: theme.text }]}
          />

          <ThemedText type="small" themeColor="textSecondary">
            Completely anonymous — {firstName} never sees who asked.
          </ThemedText>

          <Button label="Send" onPress={handleSend} loading={isSending} disabled={!draft.trim()} />
        </View>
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
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  recipientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  input: {
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    fontSize: 16,
    minHeight: 120,
    textAlignVertical: 'top',
  },
  emptyState: {
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.six,
    alignItems: 'center',
    gap: Spacing.two,
  },
});
