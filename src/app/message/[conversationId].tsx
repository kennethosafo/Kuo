import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ChatBackground } from '@/components/chat-background';
import { ChatComposer } from '@/components/chat-composer';
import { MediaViewer } from '@/components/media-viewer';
import { OfficialBadge } from '@/components/official-badge';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { VoiceNoteBubble } from '@/components/voice-note-bubble';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { isRecentlyActive, useConversationPartnerStatus } from '@/hooks/use-conversation-partner-status';
import { useMessages, type LocalMessage } from '@/hooks/use-messages';
import { useTheme } from '@/hooks/use-theme';
import { hexToRgba } from '@/lib/color-utils';
import { primaryCardImageUrl } from '@/lib/event-media';
import { formatClockTime, formatEventDateTime, formatRelativeTime } from '@/lib/format-time';
import { MESSAGE_REACTION_EMOJIS, type MessageReactionEmoji } from '@/lib/message-reactions';
import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import type { Event, FeedPost, Message, MessageReaction } from '@/types/database';

// One-line stand-in for a message wherever a full bubble doesn't fit —
// the quote block, the composer reply banner, and the long-press
// sheet's title. Shared messages already carry exactly these strings
// as their fallback content (see lib/messages.ts), so this matches
// what the inbox preview shows for the same rows.
function describeMessage(message: Message): string {
  if (message.audio_url) return 'Voice note';
  if (message.shared_post_id) return 'Shared a Kasa';
  if (message.shared_event_id) return 'Shared an event';
  if (message.media_path) return message.media_type === 'video' ? 'Video' : 'Photo';
  return message.content?.trim() ? message.content : 'Message';
}

// A message groups with the one before it (tighter spacing, no
// repeated chrome) when it's the same sender within a few minutes —
// same "don't repeat what's obvious" grouping every mainstream chat
// app uses instead of treating every message as a standalone block.
const GROUP_WINDOW_MS = 5 * 60_000;

function isGrouped(current: Message, previous: Message | undefined): boolean {
  if (!previous) return false;
  if (previous.sender_id !== current.sender_id) return false;
  return new Date(current.created_at).getTime() - new Date(previous.created_at).getTime() < GROUP_WINDOW_MS;
}

export default function MessageThreadScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useAuth();
  const { conversationId, otherUserId, otherUserName, otherUserAvatarUrl } = useLocalSearchParams<{
    conversationId: string;
    otherUserId?: string;
    otherUserName?: string;
    otherUserAvatarUrl?: string;
  }>();

  const {
    messages,
    isLoadingMore,
    error: messagesError,
    loadOlder,
    sendMessage,
    sendMedia,
    sendVoice,
    retryMessage,
    discardMessage,
    markViewed,
    reactions,
    toggleReaction,
  } = useMessages(conversationId);
  const partnerStatus = useConversationPartnerStatus(conversationId);
  const [viewingMessage, setViewingMessage] = useState<Message | null>(null);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  // Not threaded through route params like otherUserName/otherUserAvatarUrl
  // — every call site pushing here would need updating for one badge,
  // so this fetches it directly instead, same shape as the partner
  // presence lookup just above.
  const [otherUserIsOfficial, setOtherUserIsOfficial] = useState(false);

  useEffect(() => {
    supabase
      .from('conversations_with_preview')
      .select('other_user_is_official')
      .eq('conversation_id', conversationId)
      .maybeSingle()
      .then(({ data }) => setOtherUserIsOfficial(data?.other_user_is_official ?? false));
  }, [conversationId]);

  const isPartnerOnline = isRecentlyActive(partnerStatus?.lastActiveAt ?? null);
  // Null lastActiveAt means they've never opened the app since presence
  // shipped — show "Offline" rather than nothing, so the status line is
  // always present on a real conversation (Telegram-style).
  const partnerStatusLabel = !partnerStatus
    ? null
    : isPartnerOnline
      ? 'Online'
      : partnerStatus.lastActiveAt
        ? `Active ${formatRelativeTime(partnerStatus.lastActiveAt)} ago`
        : 'Offline';

  // The hook keeps messages ascending (oldest first); the inverted
  // list wants them newest-first. Inverted also replaces the old
  // setTimeout scroll-to-end hack — it anchors the viewport to the
  // latest message by default, which is where a chat opens.
  const listData = useMemo(() => [...messages].reverse(), [messages]);
  const messagesById = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages]);

  function handleOpenMedia(message: Message) {
    setViewingMessage(message);
  }

  function handleDiscard(localId: string) {
    showActionSheet({
      title: 'Remove this message?',
      message: 'It was never delivered — this only removes it from your screen.',
      options: [{ label: 'Remove', destructive: true, onPress: () => discardMessage(localId) }],
    });
  }

  function handleMessageLongPress(message: LocalMessage) {
    if (message.localStatus) return;
    const selectedReaction = reactions[message.id]?.find((reaction) => reaction.user_id === session?.user.id)?.emoji;
    showActionSheet({
      title: message.sender_id === session?.user.id ? 'You' : otherUserName ?? 'Message',
      message: describeMessage(message),
      emojiRow: {
        emojis: MESSAGE_REACTION_EMOJIS,
        selected: selectedReaction,
        onSelect: (emoji) => toggleReaction(message.id, emoji as MessageReactionEmoji),
      },
      options: [{ label: 'Reply', onPress: () => setReplyingTo(message) }],
    });
  }

  async function sendReplyText(text: string) {
    const sent = await sendMessage(text, replyingTo?.id);
    if (sent) setReplyingTo(null);
    return sent;
  }

  async function sendReplyMedia(path: string, type: 'image' | 'video') {
    const sent = await sendMedia(path, type, replyingTo?.id);
    if (sent) setReplyingTo(null);
    return sent;
  }

  async function sendReplyVoice(url: string, durationSeconds: number) {
    const sent = await sendVoice(url, durationSeconds, replyingTo?.id);
    if (sent) setReplyingTo(null);
    return sent;
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ChatBackground />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={[styles.topBar, { backgroundColor: hexToRgba(theme.surface, 0.85) }]}>
          <Pressable
            onPress={() => safeBack('/(tabs)/messages')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Back to messages">
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={() => otherUserId && router.push(`/user/${otherUserId}`)}
            disabled={!otherUserId}
            style={styles.topBarTitle}>
            <Avatar url={otherUserAvatarUrl} label={(otherUserName ?? 'S').charAt(0).toUpperCase()} size={28} />
            <View>
              <View style={styles.titleNameRow}>
                <ThemedText type="heading" numberOfLines={1}>
                  {otherUserName ?? 'Message'}
                </ThemedText>
                {otherUserIsOfficial ? <OfficialBadge size={15} /> : null}
              </View>
              {partnerStatusLabel ? (
                <ThemedText type="small" themeColor={isPartnerOnline ? 'accent' : 'textSecondary'}>
                  {partnerStatusLabel}
                </ThemedText>
              ) : null}
            </View>
          </Pressable>
          <View style={{ width: 26 }} />
        </View>

        <FlatList
          inverted
          data={listData}
          keyExtractor={(message) => message.id}
          contentContainerStyle={styles.listContent}
          onEndReached={() => loadOlder()}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            // In inverted mode the footer renders at the visual top —
            // exactly where "loading older" feedback belongs.
            isLoadingMore ? (
              <ActivityIndicator color={theme.accent} style={styles.footerSpinner} />
            ) : null
          }
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={[styles.emptyIcon, { backgroundColor: hexToRgba(theme.accent, 0.15) }]}>
                <Ionicons
                  name={messagesError ? 'alert-circle-outline' : 'chatbubble-ellipses-outline'}
                  size={26}
                  color={theme.accent}
                />
              </View>
              <ThemedText type="default" themeColor="textSecondary" style={styles.emptyText}>
                {messagesError ? 'Couldn’t load this conversation.' : 'No messages yet. Say hello.'}
              </ThemedText>
            </View>
          }
          renderItem={({ item, index }) => (
            <MessageBubble
              message={item}
              isMine={item.sender_id === session?.user.id}
              // listData is newest-first, so the message "before" this
              // one (the older bubble it may group with) sits at the
              // next index.
              grouped={isGrouped(item, listData[index + 1])}
              isRead={
                !!partnerStatus?.lastReadAt &&
                new Date(item.created_at).getTime() <= new Date(partnerStatus.lastReadAt).getTime()
              }
              onOpenMedia={() => handleOpenMedia(item)}
              onRetry={() => retryMessage(item.id)}
              onDiscard={() => handleDiscard(item.id)}
              onLongPress={() => handleMessageLongPress(item)}
              reactions={reactions[item.id] ?? []}
              parentMessage={item.parent_message_id ? messagesById.get(item.parent_message_id) : undefined}
              currentUserId={session?.user.id}
            />
          )}
        />

        <ChatComposer
          folderId={conversationId}
          placeholder="Message"
          onSendText={sendReplyText}
          onSendMedia={sendReplyMedia}
          onSendVoice={sendReplyVoice}
          replyTo={
            replyingTo
              ? {
                  authorName: replyingTo.sender_id === session?.user.id ? 'yourself' : otherUserName ?? 'them',
                  snippet: describeMessage(replyingTo),
                }
              : null
          }
          onCancelReply={() => setReplyingTo(null)}
        />
      </KeyboardAvoidingView>

      {viewingMessage && viewingMessage.media_path && viewingMessage.media_type ? (
        <MediaViewer
          path={viewingMessage.media_path}
          mediaType={viewingMessage.media_type}
          // Only marks as viewed once the signed URL has actually been
          // obtained (i.e. access was granted) — calling markViewed any
          // earlier raced the sign request and could revoke access
          // (chat_media_can_view denies once viewed_at is set) before
          // the recipient ever saw the media at all.
          onConsume={
            viewingMessage.sender_id === session?.user.id ? undefined : () => markViewed(viewingMessage.id)
          }
          onClose={() => setViewingMessage(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function MessageBubble({
  message,
  isMine,
  grouped,
  isRead,
  onOpenMedia,
  onRetry,
  onDiscard,
  onLongPress,
  reactions,
  parentMessage,
  currentUserId,
}: {
  message: LocalMessage;
  isMine: boolean;
  grouped: boolean;
  isRead: boolean;
  onOpenMedia: () => void;
  onRetry: () => void;
  onDiscard: () => void;
  onLongPress: () => void;
  reactions: MessageReaction[];
  parentMessage?: Message;
  currentUserId?: string;
}) {
  const theme = useTheme();
  const tailStyle = isMine ? { borderBottomRightRadius: 4 } : { borderBottomLeftRadius: 4 };
  const bubbleStyle = isMine ? { backgroundColor: theme.accent, ...tailStyle } : { backgroundColor: theme.surface, ...tailStyle };
  const textColor = isMine ? theme.accentText : theme.text;
  const timeColor = isMine ? hexToRgba(theme.accentText, 0.65) : theme.textSecondary;
  // Optimistic local state (text sends only — see use-messages.ts):
  // pending dims the bubble and swaps the read ticks for a clock;
  // failed tints it danger and turns the whole bubble into the retry
  // target (long-press removes it).
  const isPending = message.localStatus === 'pending';
  const isFailed = message.localStatus === 'failed';
  const reactionSummary = reactions.length ? (
    <View style={styles.reactionRow}>
      {Array.from(new Set(reactions.map((reaction) => reaction.emoji))).map((emoji) => (
        <View key={emoji} style={[styles.reactionChip, { backgroundColor: theme.surfaceSelected }]}>
          <ThemedText type="small">{emoji}</ThemedText>
          {reactions.filter((reaction) => reaction.emoji === emoji).length > 1 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {reactions.filter((reaction) => reaction.emoji === emoji).length}
            </ThemedText>
          ) : null}
        </View>
      ))}
    </View>
  ) : null;
  const quote = message.parent_message_id ? (
    <View style={[styles.replyQuote, { borderLeftColor: isMine ? hexToRgba(theme.accentText, 0.75) : theme.accent }]}>
      <ThemedText type="smallBold" style={{ color: textColor }} numberOfLines={1}>
        {parentMessage?.sender_id === currentUserId ? 'You' : 'Reply'}
      </ThemedText>
      <ThemedText type="small" style={{ color: textColor, opacity: 0.78 }} numberOfLines={1}>
        {parentMessage ? describeMessage(parentMessage) : 'Original message unavailable'}
      </ThemedText>
    </View>
  ) : null;

  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      style={[styles.bubbleRow, { justifyContent: isMine ? 'flex-end' : 'flex-start', marginTop: grouped ? 4 : Spacing.three }]}>
      {message.audio_url ? (
        <View style={{ alignItems: isMine ? 'flex-end' : 'flex-start' }}>
          {quote}
          <Pressable onLongPress={onLongPress} delayLongPress={350}>
            <VoiceNoteBubble
              path={message.audio_url}
              durationSeconds={message.audio_duration_seconds ?? 0}
              tone={isMine ? 'mine' : 'theirs'}
            />
          </Pressable>
          <View style={styles.timestampRow}>
            <ThemedText type="small" style={{ color: theme.textSecondary, fontSize: 10 }}>
              {formatClockTime(message.created_at)}
            </ThemedText>
            {isMine ? (
              <Ionicons name={isRead ? 'checkmark-done' : 'checkmark'} size={12} color={theme.textSecondary} />
            ) : null}
          </View>
          {reactionSummary}
        </View>
      ) : message.shared_post_id ? (
        <View style={{ alignItems: isMine ? 'flex-end' : 'flex-start' }}>
          {quote}
          <SharedPostPreview
            postId={message.shared_post_id}
            timestamp={message.created_at}
            isMine={isMine}
            isRead={isRead}
            onLongPress={onLongPress}
          />
          {reactionSummary}
        </View>
      ) : message.shared_event_id ? (
        <View style={{ alignItems: isMine ? 'flex-end' : 'flex-start' }}>
          {quote}
          <SharedEventPreview
            eventId={message.shared_event_id}
            timestamp={message.created_at}
            isMine={isMine}
            isRead={isRead}
            onLongPress={onLongPress}
          />
          {reactionSummary}
        </View>
      ) : message.media_path ? (
        <View style={{ alignItems: isMine ? 'flex-end' : 'flex-start' }}>
          <Pressable
            onPress={onOpenMedia}
            onLongPress={onLongPress}
            delayLongPress={350}
            disabled={!!message.viewed_at}
            accessibilityRole="button"
            accessibilityLabel={
              message.viewed_at
                ? `${message.media_type === 'video' ? 'Video' : 'Photo'} message, opened`
                : `${message.media_type === 'video' ? 'Video' : 'Photo'} message, tap to view`
            }
            style={[styles.bubble, styles.mediaBubble, bubbleStyle, CardShadow, { opacity: message.viewed_at ? 0.6 : 1 }]}>
            {quote}
            <Ionicons
              name={message.viewed_at ? 'checkmark-circle-outline' : message.media_type === 'video' ? 'videocam' : 'image'}
              size={16}
              color={textColor}
            />
            <ThemedText type="small" style={{ color: textColor, fontWeight: '600' }}>
              {message.viewed_at ? 'Opened' : `${message.media_type === 'video' ? 'Video' : 'Photo'} · tap to view`}
            </ThemedText>
          </Pressable>
          {reactionSummary}
        </View>
      ) : (
        <View style={{ alignItems: isMine ? 'flex-end' : 'flex-start' }}>
          <Pressable
            onPress={isFailed ? onRetry : undefined}
            onLongPress={isFailed ? onDiscard : onLongPress}
            delayLongPress={350}
            disabled={false}
            // Non-failed bubbles stay accessibility-transparent so the
            // message text reads plainly; a failed bubble is one
            // actionable element.
            accessible={isFailed}
            accessibilityRole={isFailed ? 'button' : undefined}
            accessibilityLabel={
              isFailed ? `Message not delivered: ${message.content ?? ''}. Activate to retry, hold to remove.` : undefined
            }
            style={[
              styles.bubble,
              bubbleStyle,
              CardShadow,
              isPending && { opacity: 0.55 },
              isFailed && { backgroundColor: hexToRgba(theme.danger, 0.15) },
            ]}>
            {quote}
            <ThemedText type="default" style={{ color: textColor }}>
              {message.content}
            </ThemedText>
            <View style={styles.timestampRow}>
              <ThemedText type="small" style={{ color: timeColor, fontSize: 10 }}>
                {formatClockTime(message.created_at)}
              </ThemedText>
              {isMine && !isPending && !isFailed ? (
                <Ionicons name={isRead ? 'checkmark-done' : 'checkmark'} size={12} color={timeColor} />
              ) : null}
              {isPending ? <Ionicons name="time-outline" size={12} color={timeColor} /> : null}
            </View>
          </Pressable>
          {isFailed ? (
            <View style={styles.failedRow}>
              <Ionicons name="alert-circle-outline" size={12} color={theme.danger} />
              <ThemedText type="small" style={{ color: theme.danger, fontSize: 10 }}>
                Not delivered · Tap to retry
              </ThemedText>
            </View>
          ) : null}
          {reactionSummary}
        </View>
      )}
    </Animated.View>
  );
}

type SharedPostData = Pick<FeedPost, 'id' | 'content' | 'image_url' | 'is_anonymous' | 'author_display_name' | 'author_avatar_url'>;

// Fetched per-bubble (not eager-joined into the message list) so the
// preview is always read through the viewer's own feed_posts — the
// same author-redaction/blocking rules that apply everywhere else a
// post is shown apply here too, and it degrades gracefully if the
// post was since deleted.
function SharedPostPreview({
  postId,
  timestamp,
  isMine,
  isRead,
  onLongPress,
}: {
  postId: string;
  timestamp: string;
  isMine: boolean;
  isRead: boolean;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const [post, setPost] = useState<SharedPostData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    supabase
      .from('feed_posts')
      .select('id, content, image_url, is_anonymous, author_display_name, author_avatar_url')
      .eq('id', postId)
      .maybeSingle()
      .then(({ data }) => {
        if (!isMounted) return;
        setPost(data);
        setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [postId]);

  if (isLoading) {
    return (
      <View style={[styles.sharedPostBubble, styles.sharedPostLoading, { backgroundColor: theme.surface }]}>
        <ActivityIndicator size="small" color={theme.textSecondary} />
      </View>
    );
  }

  if (!post) {
    return (
      <View style={[styles.sharedPostBubble, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ThemedText type="small" themeColor="textSecondary">
          This Kasa is no longer available
        </ThemedText>
      </View>
    );
  }

  const authorLabel = post.is_anonymous ? 'Anonymous' : (post.author_display_name ?? 'Someone');

  return (
    <Pressable
      onPress={() => router.push(`/post/${post.id}`)}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.sharedPostBubble, CardShadow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.sharedPostHeader}>
        <Avatar
          url={post.is_anonymous ? null : post.author_avatar_url}
          label={authorLabel.charAt(0).toUpperCase()}
          size={22}
        />
        <ThemedText type="small" style={styles.sharedPostAuthor}>
          {authorLabel}
        </ThemedText>
      </View>

      {post.content ? (
        <ThemedText type="small" numberOfLines={3} style={{ color: theme.text }}>
          {post.content}
        </ThemedText>
      ) : null}

      {post.image_url ? (
        <Image source={{ uri: post.image_url }} style={styles.sharedPostImage} contentFit="cover" />
      ) : null}

      <View style={styles.timestampRow}>
        <ThemedText type="small" style={{ color: theme.textSecondary, fontSize: 10 }}>
          {formatClockTime(timestamp)}
        </ThemedText>
        {isMine ? (
          <Ionicons name={isRead ? 'checkmark-done' : 'checkmark'} size={12} color={theme.textSecondary} />
        ) : null}
      </View>
    </Pressable>
  );
}

type SharedEventData = Pick<
  Event,
  'id' | 'title' | 'location' | 'start_time' | 'primary_media_url' | 'primary_media_type' | 'primary_media_thumbnail_url'
>;

// Same per-bubble fetch posture as SharedPostPreview: the preview is
// read through the viewer's own events_feed, which is school-scoped
// (0030) — a recipient at a different school gets zero rows and sees
// the same "no longer available" fallback as a deleted event, matching
// how event visibility works everywhere else.
function SharedEventPreview({
  eventId,
  timestamp,
  isMine,
  isRead,
  onLongPress,
}: {
  eventId: string;
  timestamp: string;
  isMine: boolean;
  isRead: boolean;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const [event, setEvent] = useState<SharedEventData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    supabase
      .from('events_feed')
      .select('id, title, location, start_time, primary_media_url, primary_media_type, primary_media_thumbnail_url')
      .eq('id', eventId)
      .maybeSingle()
      .then(({ data }) => {
        if (!isMounted) return;
        setEvent(data);
        setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [eventId]);

  if (isLoading) {
    return (
      <View style={[styles.sharedPostBubble, styles.sharedPostLoading, { backgroundColor: theme.surface }]}>
        <ActivityIndicator size="small" color={theme.textSecondary} />
      </View>
    );
  }

  if (!event) {
    return (
      <View style={[styles.sharedPostBubble, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ThemedText type="small" themeColor="textSecondary">
          This event is no longer available
        </ThemedText>
      </View>
    );
  }

  const imageUrl = primaryCardImageUrl(event);

  return (
    <Pressable
      onPress={() => router.push(`/events/${event.id}`)}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.sharedPostBubble, CardShadow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={styles.sharedPostImage} contentFit="cover" />
      ) : (
        <View style={[styles.sharedPostImage, styles.sharedEventImagePlaceholder, { backgroundColor: theme.surfaceSelected }]}>
          <Ionicons name="ticket-outline" size={28} color={theme.textSecondary} />
        </View>
      )}

      <ThemedText type="smallBold" numberOfLines={2} style={{ color: theme.text }}>
        {event.title}
      </ThemedText>

      <View style={styles.sharedEventMetaRow}>
        <Ionicons name="calendar-outline" size={12} color={theme.textSecondary} />
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {formatEventDateTime(event.start_time)}
        </ThemedText>
      </View>

      {event.location ? (
        <View style={styles.sharedEventMetaRow}>
          <Ionicons name="location-outline" size={12} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {event.location}
          </ThemedText>
        </View>
      ) : null}

      <View style={styles.timestampRow}>
        <ThemedText type="small" style={{ color: theme.textSecondary, fontSize: 10 }}>
          {formatClockTime(timestamp)}
        </ThemedText>
        {isMine ? (
          <Ionicons name={isRead ? 'checkmark-done' : 'checkmark'} size={12} color={theme.textSecondary} />
        ) : null}
      </View>
    </Pressable>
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
  },
  topBarTitle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  titleNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    flexGrow: 1,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.six,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    textAlign: 'center',
  },
  footerSpinner: {
    paddingVertical: Spacing.three,
  },
  bubbleRow: {
    flexDirection: 'row',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  mediaBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  timestampRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 3,
    marginTop: 2,
  },
  failedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
    paddingHorizontal: Spacing.one,
  },
  replyQuote: {
    borderLeftWidth: 3,
    paddingLeft: Spacing.two,
    marginBottom: Spacing.one,
    maxWidth: 230,
  },
  reactionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
    paddingHorizontal: Spacing.one,
  },
  reactionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: Radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  sharedPostBubble: {
    maxWidth: '78%',
    width: 240,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  sharedPostLoading: {
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sharedPostHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  sharedPostAuthor: {
    fontWeight: '700',
  },
  sharedPostImage: {
    width: '100%',
    height: 140,
    borderRadius: Radius.small,
    marginTop: 2,
  },
  sharedEventImagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sharedEventMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
