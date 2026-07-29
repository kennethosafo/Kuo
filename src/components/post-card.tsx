import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { ImageViewer } from '@/components/image-viewer';
import { OfficialBadge } from '@/components/official-badge';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { showToast } from '@/components/ui/toast';
import { VoiceNoteBubble } from '@/components/voice-note-bubble';
import { IMAGE_BLURHASH } from '@/constants/images';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { getCategoryMeta } from '@/constants/post-categories';
import { useRelativeTime } from '@/hooks/use-relative-time';
import { useTheme } from '@/hooks/use-theme';
import { formatExactTimestamp } from '@/lib/format-time';
import { lightHaptic } from '@/lib/haptics';
import { formatPostShareText } from '@/lib/share-text';
import type { FeedPost } from '@/types/database';

interface PostCardProps {
  post: FeedPost;
  onLikePress: () => void;
  onCommentPress: () => void;
  onSharePress: () => void;
  onBookmarkPress: () => void;
  onMenuPress: () => void;
  onVotePress: (optionIndex: number) => void;
}

function IconAction({
  iconName,
  color,
  tintColor,
  onPress,
  scaleStyle,
  accessibilityLabel,
  accessibilityState,
}: {
  iconName: keyof typeof Ionicons.glyphMap;
  color: string;
  tintColor: string;
  onPress: () => void;
  scaleStyle?: object;
  accessibilityLabel: string;
  accessibilityState?: { selected?: boolean };
}) {
  const backdropOpacity = useSharedValue(0);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        backdropOpacity.value = withTiming(0.16, { duration: 100 });
      }}
      onPressOut={() => {
        backdropOpacity.value = withTiming(0, { duration: 220 });
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={styles.iconBackdropWrap}
      hitSlop={8}>
      <Animated.View style={[styles.iconBackdrop, { backgroundColor: tintColor }, backdropStyle]} />
      <Animated.View style={scaleStyle}>
        <Ionicons name={iconName} size={19} color={color} />
      </Animated.View>
    </Pressable>
  );
}

// Icon + inline count, tap target covers both (matches the reference
// layout: icon immediately followed by its number, not a separate
// text row below).
function EngagementIcon({
  iconName,
  color,
  tintColor,
  onPress,
  scaleStyle,
  count,
  accessibilityLabel,
}: {
  iconName: keyof typeof Ionicons.glyphMap;
  color: string;
  tintColor: string;
  onPress: () => void;
  scaleStyle?: object;
  count: number;
  accessibilityLabel: string;
}) {
  const backdropOpacity = useSharedValue(0);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        backdropOpacity.value = withTiming(0.16, { duration: 100 });
      }}
      onPressOut={() => {
        backdropOpacity.value = withTiming(0, { duration: 220 });
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={styles.engagementWrap}
      hitSlop={8}>
      <View style={styles.iconBackdropWrap}>
        <Animated.View style={[styles.iconBackdrop, { backgroundColor: tintColor }, backdropStyle]} />
        <Animated.View style={scaleStyle}>
          <Ionicons name={iconName} size={19} color={color} />
        </Animated.View>
      </View>
      {count > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          {count}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

// Non-sensitive posts show a compact stack of recent liker badges
// (tap to see everyone). Sensitive/anonymous posts never get
// `recent_likers` from the view (server-side gated, see migration
// 0008), so they fall back to a plain count — the same privacy
// boundary the schema already enforces, reflected in the UI.
function LikeAction({
  post,
  onPress,
  scaleStyle,
}: {
  post: FeedPost;
  onPress: () => void;
  scaleStyle?: object;
}) {
  const theme = useTheme();
  const router = useRouter();
  const backdropOpacity = useSharedValue(0);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  // Defensive fallback: recent_likers/share_count are only present once
  // migration 0008 has actually run — until then (or on stale cached
  // data from before it), the view won't return these fields.
  const likers = post.recent_likers ?? [];
  const visibleLikers = likers.slice(0, 2);

  return (
    <View style={styles.engagementWrap}>
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          backdropOpacity.value = withTiming(0.16, { duration: 100 });
        }}
        onPressOut={() => {
          backdropOpacity.value = withTiming(0, { duration: 220 });
        }}
        accessibilityRole="button"
        accessibilityLabel={
          post.liked_by_me
            ? `Liked, ${post.like_count} ${post.like_count === 1 ? 'like' : 'likes'}`
            : `Like, ${post.like_count} ${post.like_count === 1 ? 'like' : 'likes'}`
        }
        accessibilityState={{ selected: post.liked_by_me }}
        style={styles.iconBackdropWrap}
        hitSlop={8}>
        <Animated.View style={[styles.iconBackdrop, { backgroundColor: theme.like }, backdropStyle]} />
        <Animated.View style={scaleStyle}>
          <Ionicons
            name={post.liked_by_me ? 'heart' : 'heart-outline'}
            size={19}
            color={post.liked_by_me ? theme.like : theme.textSecondary}
          />
        </Animated.View>
      </Pressable>

      {likers.length > 0 ? (
        <Pressable
          onPress={() => router.push({ pathname: '/post/likers', params: { postId: post.id } })}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`Liked by ${post.like_count} ${post.like_count === 1 ? 'person' : 'people'}, view all`}
          style={styles.likerSummary}>
          <View style={styles.likerStack}>
            {visibleLikers.map((liker, index) => (
              <View
                key={`${liker.full_name}-${index}`}
                style={[
                  styles.likerAvatar,
                  {
                    backgroundColor: theme.surfaceSelected,
                    borderColor: theme.surface,
                    marginLeft: index === 0 ? 0 : -8,
                  },
                ]}>
                <ThemedText type="small" style={styles.likerInitial}>
                  {liker.full_name.charAt(0).toUpperCase()}
                </ThemedText>
              </View>
            ))}
          </View>
          {post.like_count > 2 ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              and others
            </ThemedText>
          ) : null}
        </Pressable>
      ) : post.like_count > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          {post.like_count}
        </ThemedText>
      ) : null}
    </View>
  );
}

// Tappable option buttons before a vote, a muted percentage-bar
// results view after — the bar fill and checkmark are the only
// color used here, matching the "muted semantic color" direction
// rather than introducing new decorative colors for polls.
function PollOptions({
  options,
  counts,
  myVote,
  onVote,
}: {
  options: string[];
  counts: number[] | null;
  myVote: number | null;
  onVote: (index: number) => void;
}) {
  const theme = useTheme();
  const hasVoted = myVote !== null;
  const total = counts ? counts.reduce((sum, count) => sum + count, 0) : 0;

  return (
    <View style={styles.pollWrap}>
      {options.map((option, index) => {
        if (!hasVoted) {
          return (
            <Pressable
              key={index}
              onPress={() => {
                lightHaptic();
                onVote(index);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Vote for ${option}`}
              style={[styles.pollOptionButton, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <ThemedText type="default">{option}</ThemedText>
            </Pressable>
          );
        }

        const count = counts?.[index] ?? 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const isMine = myVote === index;

        return (
          <View key={index} style={[styles.pollResultTrack, { backgroundColor: theme.surfaceSelected }]}>
            <View
              style={[
                styles.pollResultFill,
                { width: `${pct}%`, backgroundColor: isMine ? theme.accent : theme.border },
              ]}
            />
            <View style={styles.pollResultLabel}>
              <View style={styles.pollResultLabelLeft}>
                {isMine ? <Ionicons name="checkmark-circle" size={14} color={theme.accent} /> : null}
                <ThemedText type="small" style={{ fontWeight: isMine ? '700' : '500' }}>
                  {option}
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {pct}%
              </ThemedText>
            </View>
          </View>
        );
      })}
      {hasVoted ? (
        <ThemedText type="small" themeColor="textSecondary">
          {total} {total === 1 ? 'vote' : 'votes'}
        </ThemedText>
      ) : null}
    </View>
  );
}


export function PostCard({
  post,
  onLikePress,
  onCommentPress,
  onSharePress,
  onBookmarkPress,
  onMenuPress,
  onVotePress,
}: PostCardProps) {
  const theme = useTheme();
  const router = useRouter();
  const likeScale = useSharedValue(1);
  const burstScale = useSharedValue(0);
  const burstOpacity = useSharedValue(0);
  const lastTap = useRef(0);
  const singleTapTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isViewingImage, setIsViewingImage] = useState(false);

  const authorLabel = post.is_anonymous ? 'Anonymous' : post.author_display_name ?? 'Someone';
  const initial = authorLabel.charAt(0).toUpperCase();

  const metaParts = post.is_anonymous
    ? ['Hidden identity']
    : [post.school, post.author_year_level].filter((part): part is string => !!part);
  const metaPrefix = metaParts.length > 0 ? `${metaParts.join(' · ')} · ` : '';
  const relativeTime = useRelativeTime(post.created_at);

  function handleTimePress() {
    showToast({ message: formatExactTimestamp(post.created_at) });
  }

  const categoryMeta = getCategoryMeta(post.category);
  const categoryLabel =
    post.category === 'lost_and_found' && post.lost_or_found
      ? `${categoryMeta.label} · ${post.lost_or_found === 'lost' ? 'Lost' : 'Found'}`
      : categoryMeta.label;

  const likeAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: likeScale.value }],
  }));

  const burstAnimatedStyle = useAnimatedStyle(() => ({
    opacity: burstOpacity.value,
    transform: [{ scale: burstScale.value }],
  }));

  function playLikeBounce() {
    likeScale.value = withSequence(withTiming(1.3, { duration: 90 }), withSpring(1, { damping: 8 }));
  }

  function handleLikePress() {
    lightHaptic();
    playLikeBounce();
    onLikePress();
  }

  async function handleNativeShare() {
    const result = await Share.share({ message: formatPostShareText(post) });
    if (result.action === Share.sharedAction) {
      onSharePress();
    }
  }

  function handleSharePress() {
    showActionSheet({
      title: 'Share Kasa',
      options: [
        {
          label: 'Send to a Kuo DM',
          onPress: () => router.push({ pathname: '/share-to-dm', params: { postId: post.id } }),
        },
        {
          label: 'Share via…',
          onPress: handleNativeShare,
        },
      ],
    });
  }

  // Double tap still likes (Instagram-standard); a single tap now
  // opens the full-screen viewer instead of doing nothing, so it has
  // to wait out the double-tap window before committing to "this was
  // just one tap" rather than acting immediately.
  function handleImageTap() {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (singleTapTimeout.current) {
        clearTimeout(singleTapTimeout.current);
        singleTapTimeout.current = null;
      }
      if (!post.liked_by_me) {
        onLikePress();
      }
      lightHaptic();
      burstScale.value = 0.6;
      burstOpacity.value = 1;
      burstScale.value = withTiming(1.3, { duration: 220 });
      burstOpacity.value = withTiming(0, { duration: 320 });
      playLikeBounce();
      lastTap.current = 0;
    } else {
      lastTap.current = now;
      singleTapTimeout.current = setTimeout(() => {
        setIsViewingImage(true);
      }, 280);
    }
  }

  const cardStyle = post.is_spotlight
    ? { backgroundColor: theme.spotlightBg, borderColor: theme.spotlightBorder, borderWidth: 1.5 }
    : { backgroundColor: theme.surface, borderWidth: 0 };

  return (
    <>
      {/* Shadow lives on this outer wrapper — a view with overflow:hidden
          (needed on the inner view to clip the full-bleed image to the
          rounded corners) can't also cast a shadow, so the two are split. */}
      <View style={[styles.cardShadowWrap, cardStyle]}>
      <View style={styles.card}>
        <View style={styles.padded}>
          {post.is_spotlight || post.category !== 'general' ? (
            <View style={styles.chipRow}>
              {post.is_spotlight ? (
                <View style={styles.spotlightLabel}>
                  <View style={[styles.spotlightMark, { backgroundColor: theme.spotlightAccent }]} />
                  <ThemedText style={[styles.spotlightLabelText, { color: theme.spotlightAccent }]}>
                    Spotlight
                  </ThemedText>
                </View>
              ) : null}

              {post.category !== 'general' ? (
                <View style={[styles.categoryChip, { backgroundColor: theme.surfaceSelected }]}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.categoryChipText}>
                    {categoryLabel}
                  </ThemedText>
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.header}>
            <Pressable
              style={styles.headerIdentity}
              disabled={post.is_anonymous || !post.author_id}
              onPress={() => router.push(`/user/${post.author_id}`)}>
              {/* Never pass a real photo through for an anonymous post —
                  the view already redacts author_avatar_url to null
                  server-side, but this guard is cheap insurance against
                  exactly that class of bug given what's at stake if it's
                  ever wrong. */}
              <Avatar
                url={post.is_anonymous ? null : post.author_avatar_url}
                label={initial}
                spotlight={post.is_spotlight}
              />
              <View style={styles.headerText}>
                <View style={styles.nameRow}>
                  <ThemedText type="smallBold">{authorLabel}</ThemedText>
                  {post.author_is_official ? <OfficialBadge /> : null}
                </View>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {metaPrefix}
                  <ThemedText type="small" themeColor="textSecondary" onPress={handleTimePress} suppressHighlighting>
                    {relativeTime}
                  </ThemedText>
                </ThemedText>
              </View>
            </Pressable>

            <Pressable
              onPress={onMenuPress}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Post options"
              style={styles.kebab}>
              <Ionicons name="ellipsis-horizontal" size={18} color={theme.textSecondary} />
            </Pressable>
          </View>

          {post.answer_question_text ? (
            // Q&A answer (0098): the question this Kasa answers,
            // rendered as a dimmed quote above the answer itself. The
            // asker is anonymous by construction — the view only ever
            // exposes the question text, never an identity.
            <View
              style={[
                styles.questionQuote,
                { backgroundColor: theme.surfaceSelected, borderLeftColor: theme.accent },
              ]}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                Q:
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.questionQuoteText}>
                {post.answer_question_text}
              </ThemedText>
            </View>
          ) : null}

          {post.content ? (
            <ThemedText type={post.is_spotlight ? 'heading' : 'default'} style={styles.content}>
              {post.content}
            </ThemedText>
          ) : null}

          {post.poll_options ? (
            <PollOptions
              options={post.poll_options}
              counts={post.poll_vote_counts}
              myVote={post.my_poll_vote}
              onVote={onVotePress}
            />
          ) : null}

          {post.audio_url ? (
            <VoiceNoteBubble path={post.audio_url} durationSeconds={post.audio_duration_seconds ?? 0} tone="neutral" />
          ) : null}
        </View>

        {post.image_url ? (
          <View style={styles.imagePadding}>
            <Pressable
              onPress={handleImageTap}
              accessibilityRole="imagebutton"
              accessibilityLabel="Post image, tap to view"
              style={styles.imageWrap}>
              <Image
                source={{ uri: post.image_url }}
                style={styles.image}
                contentFit="cover"
                placeholder={{ blurhash: IMAGE_BLURHASH }}
                transition={200}
              />
              <Animated.View pointerEvents="none" style={[styles.burstOverlay, burstAnimatedStyle]}>
                <Ionicons name="heart" size={72} color="#ffffff" />
              </Animated.View>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.padded}>
          <View style={styles.footer}>
            <LikeAction post={post} onPress={handleLikePress} scaleStyle={likeAnimatedStyle} />

            <EngagementIcon
              iconName="chatbubble-outline"
              color={theme.textSecondary}
              tintColor={theme.accent}
              onPress={onCommentPress}
              count={post.comment_count}
              accessibilityLabel={`Comment, ${post.comment_count} ${post.comment_count === 1 ? 'comment' : 'comments'}`}
            />

            <EngagementIcon
              iconName="paper-plane-outline"
              color={theme.textSecondary}
              tintColor={theme.textSecondary}
              onPress={handleSharePress}
              count={post.share_count}
              accessibilityLabel={`Share, ${post.share_count} ${post.share_count === 1 ? 'share' : 'shares'}`}
            />

            <View style={styles.spacer} />

            <IconAction
              iconName={post.bookmarked_by_me ? 'bookmark' : 'bookmark-outline'}
              color={post.bookmarked_by_me ? theme.accent : theme.textSecondary}
              tintColor={theme.accent}
              accessibilityLabel={post.bookmarked_by_me ? 'Remove bookmark' : 'Bookmark'}
              accessibilityState={{ selected: post.bookmarked_by_me }}
              onPress={() => {
                lightHaptic();
                onBookmarkPress();
              }}
            />
          </View>
        </View>
      </View>
      </View>
      <ImageViewer url={isViewingImage ? post.image_url : null} onClose={() => setIsViewingImage(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  cardShadowWrap: {
    borderRadius: Radius.large,
    ...CardShadow,
  },
  card: {
    borderRadius: Radius.large,
    overflow: 'hidden',
  },
  padded: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.three,
    marginTop: Spacing.three,
  },
  // A quiet typographic marker (small mark + letter-spaced caps) reads
  // as "editorially featured" — the way a magazine kicker or Medium's
  // "Staff Pick" label works — rather than a colored badge shouting
  // for attention. Deliberately no icon: a sparkle/star glyph here is
  // exactly the visual shorthand every "AI-generated" UI reaches for,
  // which is the opposite of the premium, considered feeling this is
  // supposed to signal.
  spotlightLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one,
  },
  spotlightMark: {
    width: 3,
    height: 12,
    borderRadius: 1.5,
  },
  spotlightLabelText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  categoryChip: {
    alignSelf: 'flex-start',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
  },
  categoryChipText: {
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.three,
  },
  headerIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headerText: {
    flex: 1,
    gap: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  kebab: {
    padding: Spacing.one,
  },
  content: {
    lineHeight: 22,
    paddingBottom: Spacing.two,
  },
  questionQuote: {
    flexDirection: 'row',
    gap: Spacing.one,
    borderLeftWidth: 3,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
  },
  questionQuoteText: {
    flex: 1,
  },
  pollWrap: {
    gap: Spacing.two,
    paddingBottom: Spacing.two,
  },
  pollOptionButton: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  pollResultTrack: {
    borderRadius: Radius.medium,
    overflow: 'hidden',
  },
  pollResultFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  pollResultLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  pollResultLabelLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  imagePadding: {
    paddingHorizontal: Spacing.three,
  },
  imageWrap: {
    width: '100%',
    borderRadius: Radius.medium,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: 280,
  },
  burstOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
    paddingVertical: Spacing.two,
  },
  spacer: {
    flex: 1,
  },
  engagementWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconBackdropWrap: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBackdrop: {
    ...StyleSheet.absoluteFill,
    borderRadius: Radius.pill,
  },
  likerSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  likerStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  likerAvatar: {
    width: 20,
    height: 20,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likerInitial: {
    fontSize: 9,
    fontWeight: '700',
  },
});
