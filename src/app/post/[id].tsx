import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { PostCard } from '@/components/post-card';
import { PostDetailSkeleton, CommentRowSkeleton } from '@/components/skeletons';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { VoiceNoteBubble } from '@/components/voice-note-bubble';
import { VoiceRecorderButton } from '@/components/voice-recorder-button';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useComments } from '@/hooks/use-comments';
import { useTheme } from '@/hooks/use-theme';
import { toggleBookmarkRequest } from '@/lib/bookmarks';
import { formatRelativeTime } from '@/lib/format-time';
import { toggleLikeRequest } from '@/lib/likes';
import { safeBack } from '@/lib/navigation';
import { toggleKasaThreadMuteRequest } from '@/lib/notifications';
import { applyOptimisticVote, submitPollVoteRequest } from '@/lib/polls';
import { showPostMenu } from '@/lib/post-menu';
import { deletePostRequest } from '@/lib/posts';
import { recordShareRequest } from '@/lib/shares';
import { supabase } from '@/lib/supabase';
import { uploadVoiceNote } from '@/lib/voice-note';
import type { Comment, FeedPost } from '@/types/database';

// A comment attachment, same cap as a post's (2 minutes) — shorter
// than chat's 5-minute conversational cap.
const MAX_VOICE_NOTE_SECONDS = 120;

const MAX_VISUAL_DEPTH = 2;

// Top-level comments are always visible; a comment's own replies (and
// any replies-to-replies underneath it) are collapsed behind a "View
// N replies" toggle instead of always rendering inline — same YouTube-
// style pattern, so a busy thread doesn't push everything else off
// screen just because one comment has a long back-and-forth under it.
function getReplies(allComments: Comment[], parentId: string): (Comment & { depth: number })[] {
  const byParent = new Map<string | null, Comment[]>();
  for (const comment of allComments) {
    const key = comment.parent_comment_id;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key)!.push(comment);
  }

  const result: (Comment & { depth: number })[] = [];
  function walk(id: string, depth: number) {
    for (const comment of byParent.get(id) ?? []) {
      result.push({ ...comment, depth: Math.min(depth, MAX_VISUAL_DEPTH) });
      walk(comment.id, depth + 1);
    }
  }
  walk(parentId, 1);
  return result;
}

// Replying to a nested reply still needs to know which top-level
// thread to auto-expand afterward, so the new reply is visible without
// an extra tap.
function findTopLevelAncestorId(allComments: Comment[], commentId: string): string {
  let current = allComments.find((c) => c.id === commentId);
  let topId = commentId;
  while (current?.parent_comment_id) {
    topId = current.parent_comment_id;
    current = allComments.find((c) => c.id === current!.parent_comment_id);
  }
  return topId;
}

function CommentRow({
  comment,
  depth,
  isMine,
  onDelete,
  onReply,
}: {
  comment: Comment;
  depth: number;
  isMine: boolean;
  onDelete: () => void;
  onReply: () => void;
}) {
  const theme = useTheme();
  const initial = (comment.author_display_name ?? 'S').charAt(0).toUpperCase();

  return (
    <View style={[styles.commentRow, { marginLeft: depth * Spacing.five }]}>
      <Avatar url={comment.author_avatar_url} label={initial} size={32} />
      <View style={styles.commentBody}>
        <View style={styles.commentHeader}>
          <ThemedText type="smallBold">{comment.author_display_name ?? 'Someone'}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {comment.author_year_level ? `${comment.author_year_level} · ` : ''}
            {formatRelativeTime(comment.created_at)}
          </ThemedText>
        </View>
        {comment.content ? <ThemedText type="default">{comment.content}</ThemedText> : null}
        {comment.audio_url ? (
          <VoiceNoteBubble path={comment.audio_url} durationSeconds={comment.audio_duration_seconds ?? 0} tone="neutral" />
        ) : null}
        <Pressable onPress={onReply} hitSlop={8}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.replyLabel}>
            Reply
          </ThemedText>
        </Pressable>
      </View>
      {isMine ? (
        <Pressable
          onPress={onDelete}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Comment options"
          style={styles.commentKebab}>
          <Ionicons name="ellipsis-horizontal" size={16} color={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

// A top-level comment plus its (collapsed-by-default) reply subtree —
// tapping "View replies" reveals every descendant flattened together
// rather than each nesting level needing its own toggle, matching how
// YouTube handles arbitrarily deep reply chains.
function CommentThread({
  topComment,
  replies,
  isExpanded,
  onToggleExpand,
  currentUserId,
  onDelete,
  onReply,
}: {
  topComment: Comment;
  replies: (Comment & { depth: number })[];
  isExpanded: boolean;
  onToggleExpand: () => void;
  currentUserId?: string;
  onDelete: (commentId: string) => void;
  onReply: (comment: Comment) => void;
}) {
  return (
    <View style={styles.threadWrap}>
      <CommentRow
        comment={topComment}
        depth={0}
        isMine={topComment.author_id === currentUserId}
        onDelete={() => onDelete(topComment.id)}
        onReply={() => onReply(topComment)}
      />

      {replies.length > 0 ? (
        <Pressable onPress={onToggleExpand} hitSlop={8} style={styles.viewRepliesButton}>
          <ThemedText type="small" themeColor="accentStrong" style={styles.viewRepliesText}>
            {isExpanded ? 'Hide replies' : `View ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`}
          </ThemedText>
        </Pressable>
      ) : null}

      {isExpanded
        ? replies.map((reply) => (
            <CommentRow
              key={reply.id}
              comment={reply}
              depth={reply.depth}
              isMine={reply.author_id === currentUserId}
              onDelete={() => onDelete(reply.id)}
              onReply={() => onReply(reply)}
            />
          ))
        : null}
    </View>
  );
}

export default function PostDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session, profile } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [post, setPost] = useState<FeedPost | null>(null);
  const [isLoadingPost, setIsLoadingPost] = useState(true);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{ id: string; authorName: string } | null>(null);
  const [voiceNote, setVoiceNote] = useState<{ uri: string; durationSeconds: number } | null>(null);
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(new Set());
  // Guards a rapid double-tap from firing two toggle requests off the
  // same stale wasLiked/wasBookmarked snapshot — see use-feed.ts for
  // the full race this closes.
  const isTogglingLikeRef = useRef(false);
  const isTogglingBookmarkRef = useRef(false);

  const { comments, isLoading: isLoadingComments, isLoadingMore, loadMore, addComment, deleteComment } = useComments(id);

  function toggleThreadExpanded(topCommentId: string) {
    setExpandedThreads((current) => {
      const next = new Set(current);
      if (next.has(topCommentId)) next.delete(topCommentId);
      else next.add(topCommentId);
      return next;
    });
  }

  useEffect(() => {
    let isMounted = true;

    supabase
      .from('feed_posts')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        if (isMounted) {
          setPost(data);
          setIsLoadingPost(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [id]);

  async function handleLikePress() {
    if (!session || !post) return;
    if (isTogglingLikeRef.current) return;
    const wasLiked = post.liked_by_me;
    isTogglingLikeRef.current = true;

    setPost({ ...post, liked_by_me: !wasLiked, like_count: post.like_count + (wasLiked ? -1 : 1) });

    const { error } = await toggleLikeRequest(post.id, session.user.id, wasLiked);
    if (error) {
      setPost((current) =>
        current
          ? { ...current, liked_by_me: wasLiked, like_count: current.like_count + (wasLiked ? 1 : -1) }
          : current
      );
    }
    isTogglingLikeRef.current = false;
  }

  async function handleBookmarkPress() {
    if (!session || !post) return;
    if (isTogglingBookmarkRef.current) return;
    const wasBookmarked = post.bookmarked_by_me;
    isTogglingBookmarkRef.current = true;

    setPost({ ...post, bookmarked_by_me: !wasBookmarked });

    const { error } = await toggleBookmarkRequest(post.id, session.user.id, wasBookmarked);
    if (error) {
      setPost((current) => (current ? { ...current, bookmarked_by_me: wasBookmarked } : current));
    }
    isTogglingBookmarkRef.current = false;
  }

  async function handleShare() {
    if (!session || !post) return;
    setPost({ ...post, share_count: post.share_count + 1 });

    const { error } = await recordShareRequest(post.id, session.user.id);
    if (error) {
      setPost((current) => (current ? { ...current, share_count: current.share_count - 1 } : current));
    }
  }

  async function handleVote(optionIndex: number) {
    if (!session || !post || post.my_poll_vote !== null) return;

    const previous = post;
    setPost(applyOptimisticVote(post, optionIndex));

    const { error } = await submitPollVoteRequest(post.id, optionIndex);
    if (error) {
      setPost(previous);
    }
  }

  async function handleToggleMute() {
    if (!session || !post) return;
    const wasMuted = post.is_thread_muted;
    setPost({ ...post, is_thread_muted: !wasMuted });

    const { error } = await toggleKasaThreadMuteRequest(post.id, session.user.id, wasMuted);
    if (error) {
      setPost((current) => (current ? { ...current, is_thread_muted: wasMuted } : current));
    }
  }

  function handleMenuPress() {
    if (!post) return;
    showPostMenu(post, {
      onDelete: async () => {
        await deletePostRequest(post.id);
        safeBack('/');
      },
      onToggleMute: handleToggleMute,
      onEdit: () => router.push({ pathname: '/compose', params: { postId: post.id } }),
    });
  }

  function handleDeleteComment(commentId: string) {
    showActionSheet({
      title: 'Delete comment',
      message: "This can't be undone.",
      options: [
        {
          label: 'Delete',
          destructive: true,
          onPress: async () => {
            await deleteComment(commentId);
            setPost((current) => (current ? { ...current, comment_count: current.comment_count - 1 } : current));
          },
        },
      ],
    });
  }

  function handleVoiceRecorded(uri: string, durationSeconds: number) {
    setVoiceNote({ uri, durationSeconds });
  }

  async function handleSend() {
    // Content is otherwise required, but a voice note can stand alone
    // — same as chat/posts, so recording doesn't force typing a caption.
    if ((!draft.trim() && !voiceNote) || (voiceNote && !profile)) return;
    setIsSending(true);
    const audioNote = voiceNote
      ? { audioUrl: await uploadVoiceNote(profile!.upload_token, voiceNote.uri), durationSeconds: voiceNote.durationSeconds }
      : undefined;
    const succeeded = await addComment(draft.trim() || null, replyTarget?.id, audioNote);
    setIsSending(false);
    if (succeeded) {
      // The new reply lands inside a collapsed thread by default —
      // expand its top-level ancestor so it's actually visible without
      // an extra tap.
      if (replyTarget) {
        const topId = findTopLevelAncestorId(comments, replyTarget.id);
        setExpandedThreads((current) => new Set(current).add(topId));
      }
      setDraft('');
      setReplyTarget(null);
      setVoiceNote(null);
      setPost((current) => (current ? { ...current, comment_count: current.comment_count + 1 } : current));
    }
  }

  const topLevelComments = comments.filter((comment) => comment.parent_comment_id === null);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={styles.topBar}>
          <Pressable onPress={() => safeBack('/')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <ThemedText type="heading">Kasa</ThemedText>
          <View style={{ width: 26 }} />
        </View>

        {isLoadingPost || !post ? (
          <PostDetailSkeleton />
        ) : (
          <FlatList
            data={topLevelComments}
            keyExtractor={(comment) => comment.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onEndReached={() => loadMore()}
            onEndReachedThreshold={0.5}
            ListFooterComponent={
              isLoadingMore ? (
                <ActivityIndicator color={theme.accent} style={styles.footerSpinner} />
              ) : null
            }
            renderItem={({ item }) => (
              <CommentThread
                topComment={item}
                replies={getReplies(comments, item.id)}
                isExpanded={expandedThreads.has(item.id)}
                onToggleExpand={() => toggleThreadExpanded(item.id)}
                currentUserId={session?.user.id}
                onDelete={handleDeleteComment}
                onReply={(comment) =>
                  setReplyTarget({ id: comment.id, authorName: comment.author_display_name ?? 'Someone' })
                }
              />
            )}
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              <View style={styles.postWrap}>
                <PostCard
                  post={post}
                  onLikePress={handleLikePress}
                  onCommentPress={() => {}}
                  onSharePress={handleShare}
                  onBookmarkPress={handleBookmarkPress}
                  onMenuPress={handleMenuPress}
                  onVotePress={handleVote}
                />
                <ThemedText type="smallBold" style={styles.commentsLabel}>
                  Comments
                </ThemedText>
              </View>
            }
            ListEmptyComponent={
              !isLoadingComments ? (
                <ThemedText type="default" themeColor="textSecondary" style={styles.emptyComments}>
                  No comments yet. Start the conversation.
                </ThemedText>
              ) : (
                <View style={styles.commentsSkeleton}>
                  <CommentRowSkeleton />
                  <CommentRowSkeleton />
                  <CommentRowSkeleton />
                </View>
              )
            }
            ItemSeparatorComponent={() => <View style={{ height: Spacing.three }} />}
          />
        )}

        {replyTarget ? (
          <View style={[styles.replyBanner, { backgroundColor: theme.surfaceSelected }]}>
            <ThemedText type="small" themeColor="textSecondary">
              Replying to {replyTarget.authorName}
            </ThemedText>
            <Pressable onPress={() => setReplyTarget(null)} hitSlop={8}>
              <Ionicons name="close" size={16} color={theme.textSecondary} />
            </Pressable>
          </View>
        ) : null}

        {voiceNote ? (
          <View style={[styles.replyBanner, { backgroundColor: theme.surfaceSelected }]}>
            <VoiceNoteBubble url={voiceNote.uri} durationSeconds={voiceNote.durationSeconds} tone="neutral" />
            <Pressable onPress={() => setVoiceNote(null)} hitSlop={8}>
              <Ionicons name="close" size={16} color={theme.textSecondary} />
            </Pressable>
          </View>
        ) : null}

        <View style={[styles.composer, { borderTopColor: theme.border }]}>
          <TextInput
            placeholder={replyTarget ? `Reply to ${replyTarget.authorName}` : 'Add a comment'}
            placeholderTextColor={theme.textSecondary}
            style={[styles.input, { backgroundColor: theme.surface, color: theme.text }]}
            value={draft}
            onChangeText={setDraft}
            multiline
          />
          <VoiceRecorderButton onRecorded={handleVoiceRecorded} maxDurationSeconds={MAX_VOICE_NOTE_SECONDS} />
          <Pressable
            onPress={handleSend}
            disabled={(!draft.trim() && !voiceNote) || isSending}
            accessibilityRole="button"
            accessibilityLabel="Send comment"
            accessibilityState={{ disabled: (!draft.trim() && !voiceNote) || isSending }}
            style={[
              styles.sendButton,
              { backgroundColor: theme.accent, opacity: draft.trim() || voiceNote ? 1 : 0.5 },
            ]}>
            <Ionicons name="arrow-up" size={18} color={theme.accentText} />
          </Pressable>
        </View>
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
  },
  commentsSkeleton: {
    gap: Spacing.four,
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.four,
  },
  postWrap: {
    gap: Spacing.three,
    marginBottom: Spacing.two,
  },
  commentsLabel: {
    paddingHorizontal: Spacing.one,
  },
  footerSpinner: {
    paddingVertical: Spacing.three,
  },
  emptyComments: {
    paddingHorizontal: Spacing.one,
  },
  threadWrap: {
    gap: Spacing.two,
  },
  viewRepliesButton: {
    marginLeft: 32 + Spacing.two,
  },
  viewRepliesText: {
    fontWeight: '600',
  },
  commentRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  commentBody: {
    flex: 1,
    gap: 2,
  },
  commentHeader: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  replyLabel: {
    fontWeight: '600',
    marginTop: 2,
  },
  commentKebab: {
    padding: Spacing.one,
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 15,
    maxHeight: 100,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
