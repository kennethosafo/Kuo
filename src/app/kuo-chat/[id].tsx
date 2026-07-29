import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ChatBackground } from '@/components/chat-background';
import { ChatComposer } from '@/components/chat-composer';
import { MediaViewer } from '@/components/media-viewer';
import { QaShareCard } from '@/components/qa-share-card';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { showPrompt } from '@/components/ui/prompt';
import { showToast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { VoiceNoteBubble } from '@/components/voice-note-bubble';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useKuoChannel } from '@/hooks/use-kuo-channel';
import { useKuoChannels } from '@/hooks/use-kuo-channels';
import { useKuoPinnedMessages } from '@/hooks/use-kuo-pinned-messages';
import { useKuoThread } from '@/hooks/use-kuo-thread';
import { useTheme } from '@/hooks/use-theme';
import { getSenderColor } from '@/lib/chat-colors';
import { hexToRgba } from '@/lib/color-utils';
import { formatClockTime } from '@/lib/format-time';
import type { KuoChannelType } from '@/lib/kuo-channels';
import { pinKuoMessageRequest, unpinKuoMessageRequest } from '@/lib/kuo-pins';
import { KUO_MESSAGE_REACTION_EMOJIS, type KuoMessageReactionEmoji } from '@/lib/kuo-message-reactions';
import { safeBack } from '@/lib/navigation';
import { setKuoMentionsOnlyRequest, toggleKuoMuteRequest } from '@/lib/notifications';
import { reportCommunity, reportKuoMessage } from '@/lib/reports';
import { supabase } from '@/lib/supabase';
import { startTriviaGameRequest } from '@/lib/trivia';
import type { KuoChannel, KuoMessage, KuoMessageReaction, KuoPinnedMessage } from '@/types/database';

const REPORT_REASONS = ['Spam', 'Harassment', 'Inappropriate content', 'Other'];

// Same window as the DM screen's grouping — consecutive messages from
// the same person within a few minutes collapse avatar/name chrome
// and tighten spacing, WhatsApp/Telegram-group style.
const GROUP_WINDOW_MS = 5 * 60_000;

function isGrouped(current: KuoMessage, previous: KuoMessage | undefined): boolean {
  if (!previous) return false;
  if (previous.sender_id !== current.sender_id) return false;
  return new Date(current.created_at).getTime() - new Date(previous.created_at).getTime() < GROUP_WINDOW_MS;
}

function reportMessage(messageId: string) {
  showActionSheet({
    title: 'Report message',
    message: 'Why are you reporting this?',
    options: REPORT_REASONS.map((reason) => ({
      label: reason,
      onPress: () =>
        reason === 'Other'
          ? showPrompt({
              title: 'Tell us more',
              placeholder: "What's the issue?",
              submitLabel: 'Report',
              onSubmit: (detail) => reportKuoMessage(messageId, detail),
            })
          : reportKuoMessage(messageId, reason),
    })),
  });
}

// Own messages read right-aligned with no avatar (like the DM
// screen); everyone else's read left-aligned with an avatar and a
// per-sender colored name — same visual convention WhatsApp/Telegram
// use to make a busy group scannable, rather than every message
// looking identical regardless of who sent it.
function MessageRow({
  message,
  grouped,
  canPin,
  onOpenThread,
  onOpenMedia,
  onLongPressMessage,
  reactions = [],
}: {
  message: KuoMessage;
  grouped: boolean;
  canPin?: boolean;
  onOpenThread?: (id: string) => void;
  onOpenMedia: (message: KuoMessage) => void;
  onLongPressMessage?: (message: KuoMessage) => void;
  reactions?: KuoMessageReaction[];
}) {
  const theme = useTheme();
  const isConsumed = !message.is_mine && message.viewed_by_me;
  const bubbleTone = message.is_mine
    ? { backgroundColor: theme.accent, borderBottomRightRadius: 4 }
    : { backgroundColor: theme.surface, borderBottomLeftRadius: 4 };
  const textColor = message.is_mine ? theme.accentText : theme.text;
  const timeColor = message.is_mine ? hexToRgba(theme.accentText, 0.65) : theme.textSecondary;
  const reactionRows = reactions;

  const innerBubble = message.audio_url ? (
    <VoiceNoteBubble
      path={message.audio_url}
      durationSeconds={message.audio_duration_seconds ?? 0}
      tone={message.is_mine ? 'mine' : 'theirs'}
    />
  ) : message.shared_profile_id ? (
    <QaShareCard profileId={message.shared_profile_id} />
  ) : message.media_path ? (
    <Pressable
      onPress={() => onOpenMedia(message)}
      disabled={isConsumed}
      style={[styles.bubble, styles.mediaBubble, bubbleTone, CardShadow, { opacity: isConsumed ? 0.6 : 1 }]}>
      <Ionicons
        name={isConsumed ? 'checkmark-circle-outline' : message.media_type === 'video' ? 'videocam' : 'image'}
        size={16}
        color={textColor}
      />
      <ThemedText type="small" style={{ color: textColor, fontWeight: '600' }}>
        {isConsumed ? 'Opened' : `${message.media_type === 'video' ? 'Video' : 'Photo'} · tap to view`}
      </ThemedText>
    </Pressable>
  ) : (
    <View style={[styles.bubble, bubbleTone, CardShadow]}>
      <ThemedText type="default" style={{ color: textColor }}>
        {message.content}
      </ThemedText>
      <ThemedText type="small" style={[styles.timestamp, { color: timeColor }]}>
        {formatClockTime(message.created_at)}
      </ThemedText>
    </View>
  );

  // Long-press to pin/unpin, owner/admin only — layered on top of
  // whichever bubble variant this message is, rather than each variant
  // needing its own copy of the same gesture.
  const bubbleContent = (
    <Pressable
      onLongPress={() => onLongPressMessage?.(message)}
      disabled={!onLongPressMessage}
      style={styles.bubbleLongPressWrap}>
      {message.pinned_at ? (
        <View style={[styles.pinIndicator, message.is_mine ? { right: 6 } : { left: 6 }]}>
          <Ionicons name="pin" size={11} color={theme.textSecondary} />
        </View>
      ) : null}
      {innerBubble}
      {reactionRows.length ? (
        <View style={styles.reactionRow}>
          {Array.from(new Set(reactionRows.map((reaction) => reaction.emoji))).map((emoji) => (
            <View key={emoji} style={[styles.reactionChip, { backgroundColor: theme.surfaceSelected }]}>
              <ThemedText type="small">{emoji}</ThemedText>
              {reactionRows.filter((reaction) => reaction.emoji === emoji).length > 1 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {reactionRows.filter((reaction) => reaction.emoji === emoji).length}
                </ThemedText>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );

  const footer = (
    <View style={styles.messageFooter}>
      {onOpenThread ? (
        <Pressable onPress={() => onOpenThread(message.id)} hitSlop={8}>
          <ThemedText type="small" themeColor="accentStrong" style={styles.replyLabel}>
            {message.reply_count > 0
              ? `${message.reply_count} ${message.reply_count === 1 ? 'reply' : 'replies'}`
              : 'Reply'}
          </ThemedText>
        </Pressable>
      ) : null}
      {!message.is_mine ? (
        <Pressable onPress={() => reportMessage(message.id)} hitSlop={8} style={styles.messageKebab}>
          <Ionicons name="ellipsis-horizontal" size={14} color={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );

  if (message.is_mine) {
    return (
      <Animated.View
        entering={FadeInUp.duration(220)}
        style={[styles.rowMine, { marginTop: grouped ? 4 : Spacing.three }]}>
        {bubbleContent}
        {footer}
      </Animated.View>
    );
  }

  const initial = (message.sender_display_name ?? 'S').charAt(0).toUpperCase();
  const senderColor = getSenderColor(message.sender_id, theme);

  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      style={[styles.rowTheirs, { marginTop: grouped ? 4 : Spacing.three }]}>
      {grouped ? (
        <View style={styles.avatarSlot} />
      ) : (
        <Avatar url={message.sender_avatar_url} label={initial} size={32} />
      )}
      <View style={styles.messageBody}>
        {!grouped ? (
          <ThemedText type="smallBold" style={{ color: senderColor }}>
            {message.sender_display_name ?? 'Someone'}
          </ThemedText>
        ) : null}
        {bubbleContent}
        {footer}
      </View>
    </Animated.View>
  );
}

function KuoThreadView({
  communityId,
  channelId,
  parentMessageId,
  currentUserId,
  onBack,
}: {
  communityId: string;
  channelId: string;
  parentMessageId: string;
  currentUserId?: string;
  onBack: () => void;
}) {
  const theme = useTheme();
  const { parent, replies, isLoading, sendReply, sendMediaReply, sendVoiceReply, markViewed } = useKuoThread(
    communityId,
    channelId,
    parentMessageId,
    currentUserId
  );
  const listRef = useRef<FlatList<KuoMessage>>(null);
  const [viewingMessage, setViewingMessage] = useState<KuoMessage | null>(null);

  function handleOpenMedia(message: KuoMessage) {
    setViewingMessage(message);
  }

  return (
    <View style={styles.flex}>
      <View style={[styles.topBar, { backgroundColor: hexToRgba(theme.surface, 0.85) }]}>
        <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Thread</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading || !parent ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          ref={listRef}
          style={styles.flex}
          data={replies}
          keyExtractor={(m) => m.id}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListHeaderComponent={
            <View style={[styles.parentWrap, { borderBottomColor: theme.border }]}>
              <MessageRow message={parent} grouped={false} onOpenMedia={handleOpenMedia} />
            </View>
          }
          ListEmptyComponent={
            <ThemedText type="default" themeColor="textSecondary" style={styles.emptyState}>
              No replies yet.
            </ThemedText>
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item, index }) => (
            <MessageRow message={item} grouped={isGrouped(item, replies[index - 1])} onOpenMedia={handleOpenMedia} />
          )}
        />
      )}

      <ChatComposer
        folderId={communityId}
        placeholder="Reply in thread"
        onSendText={sendReply}
        onSendMedia={sendMediaReply}
        onSendVoice={sendVoiceReply}
      />

      {viewingMessage && viewingMessage.media_path && viewingMessage.media_type ? (
        <MediaViewer
          path={viewingMessage.media_path}
          mediaType={viewingMessage.media_type}
          // Marks viewed only once the signed URL is actually obtained —
          // see the identical note in message/[conversationId].tsx.
          onConsume={viewingMessage.is_mine ? undefined : () => markViewed(viewingMessage.id)}
          onClose={() => setViewingMessage(null)}
        />
      ) : null}
    </View>
  );
}

function KuoChannelView({
  communityId,
  communityName,
  communityAvatarUrl,
  currentUserId,
  isMuted,
  myMentionsOnly,
  canPin,
  canManageChannels,
  channels,
  activeChannelId,
  onSwitchChannel,
  onCreateChannel,
  onRenameChannel,
  onDeleteChannel,
  onNotificationSettingsChanged,
  onOpenThread,
  onBack,
}: {
  communityId: string;
  communityName: string;
  communityAvatarUrl: string | null;
  currentUserId?: string;
  isMuted: boolean;
  myMentionsOnly: boolean;
  canPin: boolean;
  canManageChannels: boolean;
  channels: KuoChannel[];
  activeChannelId: string;
  onSwitchChannel: (channelId: string) => void;
  onCreateChannel: (name: string, description: string | null, type: KuoChannelType) => Promise<boolean>;
  onRenameChannel: (channelId: string, name: string, description: string | null) => Promise<boolean>;
  onDeleteChannel: (channelId: string) => Promise<boolean>;
  onNotificationSettingsChanged: () => void;
  onOpenThread: (id: string) => void;
  onBack: () => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const {
    messages,
    isLoading,
    isLoadingMore,
    hasMore,
    error: messagesError,
    loadOlder,
    sendMessage,
    sendMedia,
    sendVoice,
    markViewed,
    reactions,
    toggleReaction,
  } = useKuoChannel(communityId, activeChannelId);
  const { pinned, isLoading: isLoadingPinned, refresh: refreshPinned } = useKuoPinnedMessages(activeChannelId);
  const listRef = useRef<FlatList<KuoMessage>>(null);
  const [viewingMessage, setViewingMessage] = useState<KuoMessage | null>(null);
  const [viewingPinned, setViewingPinned] = useState(false);
  const [channelModal, setChannelModal] = useState<{ mode: 'create' } | { mode: 'rename'; channel: KuoChannel } | null>(
    null
  );

  function handleOpenMedia(message: KuoMessage) {
    setViewingMessage(message);
  }

  // Scroll to the latest message on open/channel-switch and whenever a
  // NEW message lands at the end — but not when an older page prepends
  // (the list's last id doesn't change then, so this doesn't fire, and
  // maintainVisibleContentPosition below keeps the viewport anchored
  // instead). The old onContentSizeChange scroll couldn't tell the two
  // apart and yanked you to the bottom on every history load.
  const lastMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    listRef.current?.scrollToEnd({ animated: false });
  }, [lastMessageId]);

  async function handlePin(messageId: string) {
    if (!currentUserId) return;
    await pinKuoMessageRequest(messageId, currentUserId);
    refreshPinned();
  }

  async function handleUnpin(messageId: string) {
    await unpinKuoMessageRequest(messageId);
    refreshPinned();
  }

  function handleLongPressMessage(message: KuoMessage) {
    const selectedReaction = reactions[message.id]?.find((reaction) => reaction.user_id === currentUserId)?.emoji;
    showActionSheet({
      title: message.sender_display_name ?? 'Message',
      emojiRow: {
        emojis: KUO_MESSAGE_REACTION_EMOJIS,
        selected: selectedReaction,
        onSelect: (emoji) => toggleReaction(message.id, emoji as KuoMessageReactionEmoji),
      },
      options: canPin
        ? [message.pinned_at ? { label: 'Unpin', onPress: () => handleUnpin(message.id) } : { label: 'Pin', onPress: () => handlePin(message.id) }]
        : [],
    });
  }

  function openReportSheet() {
    showActionSheet({
      title: 'Report Kuo',
      message: 'Why are you reporting this Kuo?',
      options: REPORT_REASONS.map((reason) => ({
        label: reason,
        onPress: () =>
          reason === 'Other'
            ? showPrompt({
                title: 'Tell us more',
                placeholder: "What's the issue?",
                submitLabel: 'Report',
                onSubmit: (detail) => reportCommunity(communityId, detail),
              })
            : reportCommunity(communityId, reason),
      })),
    });
  }

  async function handleToggleMute() {
    if (!currentUserId) return;
    await toggleKuoMuteRequest(communityId, currentUserId, isMuted);
    onNotificationSettingsChanged();
  }

  async function handleToggleMentionsOnly() {
    if (!currentUserId) return;
    await setKuoMentionsOnlyRequest(communityId, currentUserId, !myMentionsOnly);
    onNotificationSettingsChanged();
  }

  // Live-game discovery for NON-hosts: the start RPC drops an
  // announcement message into the channel, but a text message can't
  // carry the game id, so the header icon doubles as the join button —
  // it lights up (accent) for everyone while an unfinished game exists
  // on this channel. Re-checked on channel switch and whenever a new
  // message lands (the announcement itself is what usually triggers
  // it); trivia_game_state is the member-readable view, so this query
  // is safe for non-admins.
  const [liveTriviaGameId, setLiveTriviaGameId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    supabase
      .from('trivia_game_state')
      .select('id')
      .eq('channel_id', activeChannelId)
      .in('status', ['lobby', 'active'])
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setLiveTriviaGameId(data?.id ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeChannelId, messages.length]);

  // Owner/admin only (the start path is hidden otherwise, and the RPC
  // re-checks the role server-side anyway) — starts a lobby and drops
  // the host straight into the game room; everyone else gets there
  // from the announcement message the RPC posts into the channel.
  async function startTrivia() {
    const { data, error: startError } = await startTriviaGameRequest(activeChannelId);
    if (startError || !data) {
      showToast({ message: startError?.message ?? 'Couldn’t start trivia.', tone: 'danger' });
      return;
    }
    router.push({ pathname: '/trivia/[gameId]', params: { gameId: data, channelId: activeChannelId } });
  }

  function handleStartTrivia() {
    showActionSheet({
      title: 'Start trivia?',
      message: 'A live 10-question game for everyone in this channel.',
      options: [{ label: 'Start trivia', onPress: startTrivia }],
    });
  }

  function handleLongPressChannel(channel: KuoChannel) {
    if (!canManageChannels) return;
    showActionSheet({
      title: channel.name,
      options: [
        { label: 'Rename', onPress: () => setChannelModal({ mode: 'rename', channel }) },
        ...(channel.is_default
          ? []
          : [
              {
                label: 'Delete channel',
                destructive: true,
                onPress: () => {
                  showActionSheet({
                    title: `Delete #${channel.name}?`,
                    message: 'Its message history goes with it — this can’t be undone.',
                    options: [
                      {
                        label: 'Delete',
                        destructive: true,
                        onPress: async () => {
                          const wasActive = activeChannelId === channel.id;
                          const succeeded = await onDeleteChannel(channel.id);
                          if (succeeded && wasActive) {
                            const fallback = channels.find((c) => c.id !== channel.id && c.is_default);
                            if (fallback) onSwitchChannel(fallback.id);
                          }
                        },
                      },
                    ],
                  });
                },
              },
            ]),
      ],
    });
  }

  function openMenu() {
    showActionSheet({
      title: communityName || 'Kuo',
      options: [
        {
          label: isMuted ? 'Unmute notifications' : 'Mute notifications',
          onPress: handleToggleMute,
        },
        {
          label: myMentionsOnly ? 'Notify me for all activity' : 'Notify me for mentions only',
          onPress: handleToggleMentionsOnly,
        },
        { label: 'Report Kuo', destructive: true, onPress: openReportSheet },
      ],
    });
  }

  return (
    <View style={styles.flex}>
      <View style={[styles.topBar, { backgroundColor: hexToRgba(theme.surface, 0.85) }]}>
        <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={styles.topBarTitleRow}>
          <Avatar url={communityAvatarUrl} label={(communityName || 'K').charAt(0).toUpperCase()} size={28} />
          <ThemedText type="heading" numberOfLines={1} style={styles.topBarTitle}>
            {communityName || 'Chat'}
          </ThemedText>
        </View>
        <View style={styles.topBarIcons}>
          {canManageChannels || liveTriviaGameId ? (
            <Pressable
              onPress={() =>
                liveTriviaGameId
                  ? router.push({
                      pathname: '/trivia/[gameId]',
                      params: { gameId: liveTriviaGameId, channelId: activeChannelId },
                    })
                  : handleStartTrivia()
              }
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={liveTriviaGameId ? 'Join trivia game' : 'Start trivia'}>
              <Ionicons
                name="game-controller-outline"
                size={22}
                color={liveTriviaGameId ? theme.accent : theme.text}
              />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() =>
              router.push({ pathname: '/search-messages', params: { communityId, communityName } })
            }
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Search messages">
            <Ionicons name="search-outline" size={22} color={theme.text} />
          </Pressable>
          <Pressable onPress={openMenu} hitSlop={8} accessibilityRole="button" accessibilityLabel="Chat options">
            <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.channelSwitcher, { borderBottomColor: theme.border }]}
        contentContainerStyle={styles.channelSwitcherContent}>
        {channels.map((channel) => {
          const isVoice = channel.type === 'voice';
          // A voice channel isn't something you "switch into" the way
          // a text channel is — there's no message list to render for
          // it, so tapping one opens the join screen instead of
          // changing activeChannelId.
          const selected = !isVoice && channel.id === activeChannelId;
          return (
            <Pressable
              key={channel.id}
              onPress={() =>
                isVoice
                  ? router.push({
                      pathname: '/voice-channel/[channelId]',
                      params: { channelId: channel.id, communityId, channelName: channel.name },
                    })
                  : onSwitchChannel(channel.id)
              }
              onLongPress={() => handleLongPressChannel(channel)}
              style={[
                styles.channelChip,
                { backgroundColor: selected ? theme.accent : theme.surfaceSelected },
              ]}>
              {isVoice ? (
                <Ionicons name="mic" size={13} color={selected ? theme.accentText : theme.text} />
              ) : null}
              <ThemedText
                type="small"
                style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                {isVoice ? channel.name : `#${channel.name}`}
              </ThemedText>
              {!isVoice && channel.unread_count > 0 ? (
                <View style={[styles.channelUnreadDot, { backgroundColor: selected ? theme.accentText : theme.accent }]} />
              ) : null}
            </Pressable>
          );
        })}
        {canManageChannels ? (
          <Pressable
            onPress={() => setChannelModal({ mode: 'create' })}
            style={[styles.channelChip, { backgroundColor: theme.surfaceSelected }]}>
            <Ionicons name="add" size={16} color={theme.text} />
          </Pressable>
        ) : null}
      </ScrollView>

      {!isLoadingPinned && pinned.length > 0 ? (
        <Pressable
          onPress={() => setViewingPinned(true)}
          style={[styles.pinnedBanner, { backgroundColor: hexToRgba(theme.accent, 0.1) }]}>
          <Ionicons name="pin" size={14} color={theme.accent} />
          <ThemedText type="small" themeColor="accentStrong" style={{ fontWeight: '600' }}>
            {pinned.length} pinned {pinned.length === 1 ? 'message' : 'messages'}
          </ThemedText>
        </Pressable>
      ) : null}

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          ref={listRef}
          style={styles.flex}
          data={messages}
          keyExtractor={(m) => m.id}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListHeaderComponent={
            // Orientation deliberately stays non-inverted here (unlike
            // the DM thread) — this screen juggles pinned banners,
            // threads and channel switching around the same list, so
            // pagination rides on a manual header button instead of an
            // inverted conversion.
            hasMore ? (
              <Pressable onPress={loadOlder} disabled={isLoadingMore} style={styles.loadEarlier}>
                {isLoadingMore ? (
                  <ActivityIndicator size="small" color={theme.accent} />
                ) : (
                  <ThemedText type="small" themeColor="accentStrong">
                    Load earlier messages
                  </ThemedText>
                )}
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={[styles.emptyIcon, { backgroundColor: hexToRgba(theme.accent, 0.15) }]}>
                <Ionicons
                  name={messagesError ? 'alert-circle-outline' : 'chatbubbles-outline'}
                  size={26}
                  color={theme.accent}
                />
              </View>
              <ThemedText type="default" themeColor="textSecondary">
                {messagesError ? 'Couldn’t load this Kuo’s messages.' : 'No messages yet. Say hello.'}
              </ThemedText>
            </View>
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item, index }) => (
            <MessageRow
              message={item}
              grouped={isGrouped(item, messages[index - 1])}
              canPin={canPin}
              onOpenThread={onOpenThread}
              onOpenMedia={handleOpenMedia}
              onLongPressMessage={handleLongPressMessage}
              reactions={reactions[item.id] ?? []}
            />
          )}
        />
      )}

      <ChatComposer
        folderId={communityId}
        placeholder="Message the Kuo"
        onSendText={sendMessage}
        onSendMedia={sendMedia}
        onSendVoice={sendVoice}
      />

      {viewingMessage && viewingMessage.media_path && viewingMessage.media_type ? (
        <MediaViewer
          path={viewingMessage.media_path}
          mediaType={viewingMessage.media_type}
          onConsume={viewingMessage.is_mine ? undefined : () => markViewed(viewingMessage.id)}
          onClose={() => setViewingMessage(null)}
        />
      ) : null}

      {viewingPinned ? (
        <View style={[styles.pinnedOverlay, { backgroundColor: theme.background }]}>
          <View style={[styles.topBar, { backgroundColor: hexToRgba(theme.surface, 0.85) }]}>
            <Pressable onPress={() => setViewingPinned(false)} hitSlop={8}>
              <Ionicons name="chevron-back" size={26} color={theme.text} />
            </Pressable>
            <ThemedText type="heading">Pinned messages</ThemedText>
            <View style={{ width: 26 }} />
          </View>
          <FlatList
            data={pinned}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <PinnedMessageRow message={item} canUnpin={canPin} onUnpin={() => handleUnpin(item.id)} />
            )}
            ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
          />
        </View>
      ) : null}

      {channelModal ? (
        <ChannelModal
          initial={channelModal.mode === 'rename' ? channelModal.channel : null}
          onCancel={() => setChannelModal(null)}
          onSubmit={async (name, description, type) => {
            const succeeded =
              channelModal.mode === 'create'
                ? await onCreateChannel(name, description, type)
                : await onRenameChannel(channelModal.channel.id, name, description);
            if (succeeded) setChannelModal(null);
            return succeeded;
          }}
        />
      ) : null}
    </View>
  );
}

// Shared by both "create a channel" and "rename a channel" — same
// two fields either way, just pre-filled and re-labeled for rename.
function ChannelModal({
  initial,
  onCancel,
  onSubmit,
}: {
  initial: KuoChannel | null;
  onCancel: () => void;
  onSubmit: (name: string, description: string | null, type: KuoChannelType) => Promise<boolean>;
}) {
  const theme = useTheme();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  // Type is fixed at creation (guard trigger rejects changing it on
  // rename anyway) — only offered when there's no `initial` channel.
  const [type, setType] = useState<KuoChannelType>('text');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const descriptionRef = useRef<TextInput>(null);

  async function handleSubmit() {
    if (!name.trim()) return;
    setIsSubmitting(true);
    setError(null);
    const succeeded = await onSubmit(name.trim(), description.trim() || null, initial?.type ?? type);
    setIsSubmitting(false);
    if (!succeeded) setError('Could not save, please try again');
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.modalBackdrop} onPress={onCancel} />
      <View style={styles.modalWrap} pointerEvents="box-none">
        <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <ThemedText type="heading">{initial ? 'Rename channel' : 'New channel'}</ThemedText>
          <TextField
            label="Name"
            value={name}
            onChangeText={setName}
            autoCapitalize="none"
            autoFocus
            returnKeyType="next"
            onSubmitEditing={() => descriptionRef.current?.focus()}
            blurOnSubmit={false}
          />
          <TextField
            ref={descriptionRef}
            label="Description (optional)"
            value={description}
            onChangeText={setDescription}
            placeholder="What's this channel for?"
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
          />
          {!initial ? (
            <View style={styles.channelTypeRow}>
              {(['text', 'voice'] as const).map((option) => {
                const selected = type === option;
                return (
                  <Pressable
                    key={option}
                    onPress={() => setType(option)}
                    style={[
                      styles.channelTypeChip,
                      { backgroundColor: selected ? theme.accent : theme.surfaceSelected },
                    ]}>
                    <Ionicons
                      name={option === 'voice' ? 'mic' : 'chatbubble-outline'}
                      size={14}
                      color={selected ? theme.accentText : theme.text}
                    />
                    <ThemedText
                      type="small"
                      style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                      {option === 'voice' ? 'Voice' : 'Text'}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {error ? (
            <ThemedText type="small" themeColor="danger">
              {error}
            </ThemedText>
          ) : null}
          <View style={styles.modalActions}>
            <Pressable onPress={onCancel} hitSlop={8} style={styles.modalCancel}>
              <ThemedText type="default" themeColor="textSecondary">
                Cancel
              </ThemedText>
            </Pressable>
            <Button label={initial ? 'Save' : 'Create'} onPress={handleSubmit} loading={isSubmitting} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function PinnedMessageRow({
  message,
  canUnpin,
  onUnpin,
}: {
  message: KuoPinnedMessage;
  canUnpin: boolean;
  onUnpin: () => void;
}) {
  const theme = useTheme();
  const initial = (message.sender_display_name ?? 'S').charAt(0).toUpperCase();

  return (
    <View style={styles.pinnedRow}>
      <Avatar url={message.sender_avatar_url} label={initial} size={36} />
      <View style={styles.pinnedRowText}>
        <ThemedText type="smallBold">{message.sender_display_name ?? 'Someone'}</ThemedText>
        <ThemedText type="default" numberOfLines={3}>
          {message.content ?? (message.audio_url ? 'Voice note' : message.media_path ? 'Photo/video' : '')}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Pinned by {message.pinned_by_name ?? 'Someone'}
        </ThemedText>
      </View>
      {canUnpin ? (
        <Pressable onPress={onUnpin} hitSlop={8}>
          <Ionicons name="pin" size={18} color={theme.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

export default function KuoChatScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { id: communityId } = useLocalSearchParams<{ id: string }>();

  const [communityName, setCommunityName] = useState('');
  const [communityAvatarUrl, setCommunityAvatarUrl] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [myMentionsOnly, setMyMentionsOnly] = useState(false);
  const [myRole, setMyRole] = useState<'owner' | 'admin' | 'member' | null>(null);
  const [viewingThreadId, setViewingThreadId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);

  const { channels, createChannel, renameChannel, deleteChannel } = useKuoChannels(communityId);

  const loadCommunityMeta = useCallback(() => {
    supabase
      .from('communities_with_membership')
      .select('name, avatar_url, is_muted, my_mentions_only, my_role')
      .eq('id', communityId)
      .single()
      .then(({ data }) => {
        setCommunityName(data?.name ?? '');
        setCommunityAvatarUrl(data?.avatar_url ?? null);
        setIsMuted(data?.is_muted ?? false);
        setMyMentionsOnly(data?.my_mentions_only ?? false);
        setMyRole(data?.my_role ?? null);
      });
  }, [communityId]);

  useFocusEffect(loadCommunityMeta);

  // Land in the default channel (#general) the first time channels
  // load — after that, activeChannelId is left alone even as
  // channels/unread counts refresh, so switching channels doesn't get
  // silently reset out from under the user.
  useEffect(() => {
    if (activeChannelId || channels.length === 0) return;
    setActiveChannelId(channels.find((c) => c.is_default)?.id ?? channels[0].id);
  }, [channels, activeChannelId]);

  const canManageChannels = myRole === 'owner' || myRole === 'admin';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <ChatBackground />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        {!activeChannelId ? (
          <ActivityIndicator color={theme.accent} style={styles.loading} />
        ) : viewingThreadId ? (
          <KuoThreadView
            communityId={communityId}
            channelId={activeChannelId}
            parentMessageId={viewingThreadId}
            currentUserId={session?.user.id}
            onBack={() => setViewingThreadId(null)}
          />
        ) : (
          <KuoChannelView
            communityId={communityId}
            communityName={communityName}
            communityAvatarUrl={communityAvatarUrl}
            currentUserId={session?.user.id}
            isMuted={isMuted}
            myMentionsOnly={myMentionsOnly}
            canPin={canManageChannels}
            canManageChannels={canManageChannels}
            channels={channels}
            activeChannelId={activeChannelId}
            onSwitchChannel={setActiveChannelId}
            onCreateChannel={(name, description, type) => {
              if (!session) return Promise.resolve(false);
              return createChannel(name, description, session.user.id, type);
            }}
            onRenameChannel={renameChannel}
            onDeleteChannel={deleteChannel}
            onNotificationSettingsChanged={loadCommunityMeta}
            onOpenThread={setViewingThreadId}
            onBack={() => safeBack(`/community/${communityId}`)}
          />
        )}
      </KeyboardAvoidingView>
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
    gap: Spacing.three,
  },
  topBarTitle: {
    flexShrink: 1,
  },
  topBarTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  topBarIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  loading: {
    marginTop: Spacing.six,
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
  loadEarlier: {
    alignItems: 'center',
    paddingVertical: Spacing.three,
  },
  parentWrap: {
    paddingBottom: Spacing.three,
    marginBottom: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowMine: {
    alignItems: 'flex-end',
    gap: 2,
  },
  rowTheirs: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  avatarSlot: {
    width: 32,
  },
  messageBody: {
    flex: 1,
    gap: 2,
    alignItems: 'flex-start',
  },
  messageFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    marginTop: 2,
  },
  replyLabel: {
    fontWeight: '600',
  },
  messageKebab: {
    padding: 2,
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
  timestamp: {
    fontSize: 10,
    alignSelf: 'flex-end',
    marginTop: 2,
  },
  bubbleLongPressWrap: {
    position: 'relative',
  },
  reactionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  reactionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: Radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pinIndicator: {
    position: 'absolute',
    top: -6,
    zIndex: 1,
  },
  pinnedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pinnedOverlay: {
    ...StyleSheet.absoluteFill,
  },
  pinnedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  pinnedRowText: {
    flex: 1,
    gap: 2,
  },
  channelSwitcher: {
    flexGrow: 0,
    flexShrink: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  channelSwitcherContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  channelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  channelUnreadDot: {
    width: 6,
    height: 6,
    borderRadius: Radius.pill,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  modalWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.five,
  },
  modalCard: {
    width: '100%',
    borderRadius: Radius.large,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  channelTypeRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  channelTypeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.three,
    marginTop: Spacing.one,
  },
  modalCancel: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
  },
});
