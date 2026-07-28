import { Ionicons } from '@expo/vector-icons';
import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  FadeIn,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ZoomIn,
  type SharedValue,
} from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useStories } from '@/hooks/use-stories';
import { formatRelativeTime } from '@/lib/format-time';
import { lightHaptic } from '@/lib/haptics';
import { getOrCreateDm, sendMessageRequest } from '@/lib/messages';
import { safeBack } from '@/lib/navigation';
import {
  getMyStoryReactionRequest,
  getStoryReactionsForAuthorRequest,
  reactToStoryRequest,
  STORY_REACTION_EMOJIS,
  type StoryReactionEmoji,
  type StoryReactorSummary,
} from '@/lib/story-reactions';

const STORY_DURATION_MS = 5000;

function ProgressBar({ state, progress }: { state: 'done' | 'active' | 'pending'; progress: SharedValue<number> }) {
  const fillStyle = useAnimatedStyle(() => ({
    width: state === 'active' ? `${progress.value * 100}%` : state === 'done' ? '100%' : '0%',
  }));

  return (
    <View style={styles.progressTrack}>
      <Animated.View style={[styles.progressFill, fillStyle]} />
    </View>
  );
}

export default function StoryViewerScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { authorId } = useLocalSearchParams<{ authorId: string }>();
  const { groups, isLoading, markViewed, deleteStory } = useStories();

  const [groupIndex, setGroupIndex] = useState<number | null>(null);
  const [storyIndex, setStoryIndex] = useState(0);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const progress = useSharedValue(0);

  // Reactions — myReaction/reactorCount are per-story, refetched below
  // whenever currentStory changes. confirmedEmoji is purely the brief
  // "you just reacted" burst, cleared on its own timer.
  const [myReaction, setMyReaction] = useState<StoryReactionEmoji | null>(null);
  const [showReactionTray, setShowReactionTray] = useState(false);
  const [confirmedEmoji, setConfirmedEmoji] = useState<StoryReactionEmoji | null>(null);
  const [reactorCount, setReactorCount] = useState(0);
  const [showReactorsSheet, setShowReactorsSheet] = useState(false);
  const [reactors, setReactors] = useState<StoryReactorSummary[]>([]);
  const [isLoadingReactors, setIsLoadingReactors] = useState(false);

  // Locate the tapped author's group once the rail's data has loaded,
  // then leave groupIndex under this screen's own control — groups can
  // refetch (focus effects) without yanking the viewer back to start.
  useEffect(() => {
    if (groups.length > 0 && groupIndex === null) {
      const index = groups.findIndex((group) => group.authorId === authorId);
      setGroupIndex(index >= 0 ? index : 0);
    }
  }, [groups, groupIndex, authorId]);

  const currentGroup = groupIndex !== null ? groups[groupIndex] : null;
  const currentStory = currentGroup?.stories[storyIndex];

  function goNext() {
    if (groupIndex === null || !currentGroup) return;
    if (storyIndex + 1 < currentGroup.stories.length) {
      setStoryIndex((i) => i + 1);
    } else if (groupIndex + 1 < groups.length) {
      setGroupIndex(groupIndex + 1);
      setStoryIndex(0);
    } else {
      safeBack('/');
    }
  }

  function goPrev() {
    if (groupIndex === null) return;
    if (storyIndex > 0) {
      setStoryIndex((i) => i - 1);
    } else if (groupIndex > 0) {
      const prevGroup = groups[groupIndex - 1];
      setGroupIndex(groupIndex - 1);
      setStoryIndex(prevGroup.stories.length - 1);
    }
  }

  useEffect(() => {
    if (!currentStory) return;
    markViewed(currentStory.id);
    progress.value = 0;
    progress.value = withTiming(1, { duration: STORY_DURATION_MS }, (finished) => {
      if (finished) runOnJS(goNext)();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStory?.id]);

  // Own story: how many people reacted (just the count, to decide
  // whether the "who reacted" affordance shows at all — the full list
  // is only fetched on demand when that sheet actually opens). Someone
  // else's story: this viewer's own current reaction, if any, so the
  // tray/badge can show "you reacted with X" instead of asking fresh
  // every time the same story is reopened.
  useEffect(() => {
    if (!currentStory || !session) return;
    setMyReaction(null);
    setReactorCount(0);

    if (currentGroup?.isMine) {
      getStoryReactionsForAuthorRequest(currentStory.id).then(({ data }) => {
        setReactorCount(data?.length ?? 0);
      });
    } else {
      getMyStoryReactionRequest(currentStory.id, session.user.id).then(({ data }) => {
        setMyReaction((data?.emoji as StoryReactionEmoji | undefined) ?? null);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStory?.id]);

  // Shared pause/resume for anything that should freeze the
  // auto-advance timer exactly where it was (cancelAnimation freezes
  // progress.value in place) and pick back up for only the time
  // remaining once dismissed, rather than restarting the full
  // duration — the reply composer, the reaction tray, and the
  // author's reactors sheet all use this the same way.
  function pauseTimer() {
    cancelAnimation(progress);
  }

  function resumeTimer() {
    const remaining = STORY_DURATION_MS * (1 - progress.value);
    progress.value = withTiming(1, { duration: Math.max(remaining, 0) }, (finished) => {
      if (finished) runOnJS(goNext)();
    });
  }

  const handleComposerFocus = pauseTimer;
  const handleComposerBlur = resumeTimer;

  function openReactionTray() {
    if (!currentGroup || currentGroup.isMine) return;
    pauseTimer();
    setShowReactionTray(true);
  }

  function closeReactionTray() {
    setShowReactionTray(false);
    resumeTimer();
  }

  async function handleReact(emoji: StoryReactionEmoji) {
    if (!session || !currentStory) return;
    lightHaptic();
    setMyReaction(emoji);
    setConfirmedEmoji(emoji);
    closeReactionTray();
    await reactToStoryRequest(currentStory.id, session.user.id, emoji);
    setTimeout(() => setConfirmedEmoji(null), 900);
  }

  async function openReactorsSheet() {
    if (!currentStory) return;
    pauseTimer();
    setShowReactorsSheet(true);
    setIsLoadingReactors(true);
    const { data } = await getStoryReactionsForAuthorRequest(currentStory.id);
    setReactors(data ?? []);
    setIsLoadingReactors(false);
  }

  function closeReactorsSheet() {
    setShowReactorsSheet(false);
    resumeTimer();
  }

  // Closes back to the feed on a successful delete rather than trying
  // to advance within the same viewer session — currentStory/groupIndex
  // math is already juggling two levels of index into an array that
  // just changed size, and this isn't a flow anyone repeats back to
  // back, so simple beats clever here.
  function handleDelete() {
    if (!currentStory) return;
    showActionSheet({
      title: 'Delete this story?',
      message: "This can't be undone.",
      options: [
        {
          label: 'Delete',
          destructive: true,
          onPress: async () => {
            cancelAnimation(progress);
            const ok = await deleteStory(currentStory.id);
            if (ok) safeBack('/');
          },
        },
      ],
    });
  }

  async function handleSendReply() {
    if (!draft.trim() || !currentGroup || isSending) return;
    setIsSending(true);

    const { data: conversationId, error } = await getOrCreateDm(currentGroup.authorId);
    if (!error && conversationId) {
      await sendMessageRequest(conversationId, draft.trim());
      setDraft('');
    }
    setIsSending(false);
  }

  const isInvalid = !isLoading && groupIndex !== null && (!currentGroup || !currentStory);

  // Navigation is a side effect and must run outside render — calling
  // safeBack directly in the render body (the previous code did this)
  // risks "cannot update a component while rendering a different
  // component" under concurrent rendering; this effect fires exactly
  // once when the data is confirmed invalid instead.
  useEffect(() => {
    if (isInvalid) safeBack('/');
  }, [isInvalid]);

  // Direct null-checks here (not the `isInvalid` boolean above) so
  // TypeScript can narrow currentGroup/currentStory as non-null for
  // the rest of the render below.
  if (isLoading || groupIndex === null || !currentGroup || !currentStory) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="light" />
        <ActivityIndicator color="#ffffff" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      {currentStory.media_type === 'video' && currentStory.video_url ? (
        <StoryVideo url={currentStory.video_url} mirrored={currentStory.is_front_camera} />
      ) : (
        <Image
          source={{ uri: currentStory.image_url ?? undefined }}
          style={[styles.image, currentStory.is_front_camera && styles.mirrored]}
          contentFit="cover"
        />
      )}

      {currentStory.caption ? (
        <View style={styles.captionOverlayWrap} pointerEvents="none">
          <ThemedText type="heading" style={styles.captionOverlayText}>
            {currentStory.caption}
          </ThemedText>
        </View>
      ) : null}

      {/*
        Rendered BEFORE the header below on purpose — later siblings
        stack on top for touch handling, same as visually, so with
        this order first the full-screen prev/next tap zones would sit
        ON TOP of the header row and silently swallow every tap meant
        for the trash/close buttons underneath them (confirmed live:
        this is exactly why the bin button read as "unresponsive" —
        it likely never received the touch at all). Header now renders
        after, so it correctly wins touches in its own area, while
        these tap zones still catch everything else on the screen.
      */}
      <View style={styles.tapZones} pointerEvents="box-none">
        {/*
          Haptic fires here (the user's tap) rather than inside goNext —
          goNext is also run by the auto-advance timer, which must stay
          silent.
        */}
        <Pressable
          style={styles.tapZoneLeft}
          onPress={goPrev}
          accessibilityRole="button"
          accessibilityLabel="Previous story"
        />
        <Pressable
          style={styles.tapZoneRight}
          onPress={() => {
            lightHaptic();
            goNext();
          }}
          accessibilityRole="button"
          accessibilityLabel="Next story"
        />
      </View>

      <View style={[styles.overlay, { paddingTop: insets.top + Spacing.two }]}>
        <View style={styles.progressRow}>
          {currentGroup.stories.map((story, index) => (
            <ProgressBar
              key={story.id}
              progress={progress}
              state={index < storyIndex ? 'done' : index === storyIndex ? 'active' : 'pending'}
            />
          ))}
        </View>

        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Avatar
              url={currentGroup.authorAvatarUrl}
              label={currentGroup.authorDisplayName.charAt(0).toUpperCase()}
              size={30}
              fallbackBackgroundColor="rgba(255,255,255,0.25)"
              fallbackTextColor="#ffffff"
            />
            <ThemedText type="smallBold" style={styles.headerText}>
              {currentGroup.isMine ? 'Your story' : currentGroup.authorDisplayName}
            </ThemedText>
            <ThemedText type="small" style={styles.headerSubtext}>
              {formatRelativeTime(currentStory.created_at)}
            </ThemedText>
          </View>

          <View style={styles.headerActions}>
            {currentGroup.isMine && reactorCount > 0 ? (
              <Pressable
                onPress={openReactorsSheet}
                style={styles.reactorsButton}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`View reactions, ${reactorCount} ${reactorCount === 1 ? 'reaction' : 'reactions'}`}>
                <ThemedText type="smallBold" style={styles.reactorsButtonText}>
                  ❤️ {reactorCount}
                </ThemedText>
              </Pressable>
            ) : null}
            {currentGroup.isMine ? (
              <Pressable onPress={handleDelete} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete story">
                <Ionicons name="trash-outline" size={22} color="#ffffff" />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => safeBack('/')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close story">
              <Ionicons name="close" size={26} color="#ffffff" />
            </Pressable>
          </View>
        </View>
      </View>

      {confirmedEmoji ? (
        <Animated.View
          entering={ZoomIn.duration(220)}
          exiting={FadeOut.duration(400)}
          style={styles.reactionConfirmWrap}
          pointerEvents="none">
          <ThemedText style={styles.reactionConfirmEmoji}>{confirmedEmoji}</ThemedText>
        </Animated.View>
      ) : null}

      {showReactionTray ? (
        <Pressable style={styles.trayBackdrop} onPress={closeReactionTray}>
          <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={styles.reactionTray}>
            {STORY_REACTION_EMOJIS.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => handleReact(emoji)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`React with ${emoji}`}
                accessibilityState={{ selected: myReaction === emoji }}
                style={styles.reactionTrayButton}>
                <ThemedText style={[styles.reactionTrayEmoji, myReaction === emoji && styles.reactionTraySelected]}>
                  {emoji}
                </ThemedText>
              </Pressable>
            ))}
          </Animated.View>
        </Pressable>
      ) : null}

      {!currentGroup.isMine ? (
        <View style={[styles.replyBar, { paddingBottom: insets.bottom + Spacing.two }]}>
          {/*
            A visible, always-there tap target — same placement
            Instagram/Snapchat use (a reaction icon right next to the
            reply field, not a gesture you have to already know
            about). A long-press-to-reveal tray was the previous
            approach here; discoverability was the actual complaint,
            not the tray itself, so the tray stays, just opened by an
            ordinary tap on this button now.
          */}
          <Pressable
            onPress={openReactionTray}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={myReaction ? `Your reaction ${myReaction}, change reaction` : 'React to story'}
            style={styles.myReactionBadge}>
            {myReaction ? (
              <ThemedText style={styles.myReactionBadgeEmoji}>{myReaction}</ThemedText>
            ) : (
              <Ionicons name="heart-outline" size={20} color="#ffffff" />
            )}
          </Pressable>
          <TextInput
            placeholder={`Reply to ${currentGroup.authorDisplayName}`}
            placeholderTextColor="rgba(255,255,255,0.6)"
            accessibilityLabel={`Reply to ${currentGroup.authorDisplayName}`}
            style={styles.replyInput}
            value={draft}
            onChangeText={setDraft}
            onFocus={handleComposerFocus}
            onBlur={handleComposerBlur}
          />
          <Pressable
            onPress={handleSendReply}
            disabled={!draft.trim() || isSending}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Send reply"
            accessibilityState={{ disabled: !draft.trim() || isSending }}>
            <Ionicons name="paper-plane" size={22} color={draft.trim() ? '#ffffff' : 'rgba(255,255,255,0.4)'} />
          </Pressable>
        </View>
      ) : null}

      <Modal
        visible={showReactorsSheet}
        transparent
        animationType="slide"
        onRequestClose={closeReactorsSheet}>
        <Pressable style={styles.trayBackdrop} onPress={closeReactorsSheet} />
        <View style={[styles.reactorsSheet, { paddingBottom: insets.bottom + Spacing.three }]}>
          <ThemedText type="smallBold" style={styles.reactorsSheetTitle}>
            Reactions
          </ThemedText>
          {isLoadingReactors ? (
            <ActivityIndicator color="#ffffff" style={styles.reactorsLoading} />
          ) : (
            <FlatList
              data={reactors}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <View style={styles.reactorRow}>
                  <Avatar
                    url={item.reactor_avatar_url}
                    label={(item.reactor_display_name ?? 'S').charAt(0).toUpperCase()}
                    size={36}
                    fallbackBackgroundColor="rgba(255,255,255,0.15)"
                    fallbackTextColor="#ffffff"
                  />
                  <ThemedText style={styles.reactorName}>{item.reactor_display_name ?? 'Someone'}</ThemedText>
                  <ThemedText style={styles.reactorEmoji}>{item.emoji}</ThemedText>
                </View>
              )}
            />
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

// Same deferred-require pattern as media-viewer.tsx's VideoContent —
// contains a missing expo-video native module to "this one story
// falls back to black" instead of crashing the whole viewer. Looping
// rather than tied to the fixed 5s auto-advance timer already driving
// every story (photo or video) here, so a short clip doesn't freeze
// on its last frame while the progress bar keeps going.
function StoryVideo({ url, mirrored }: { url: string; mirrored: boolean }) {
  let videoModule: typeof import('expo-video') | null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    videoModule = require('expo-video');
  } catch {
    videoModule = null;
  }

  if (!videoModule) return <View style={[styles.image, { backgroundColor: '#000000' }]} />;

  return <StoryVideoPlayer url={url} mirrored={mirrored} videoModule={videoModule} />;
}

function StoryVideoPlayer({
  url,
  mirrored,
  videoModule,
}: {
  url: string;
  mirrored: boolean;
  videoModule: typeof import('expo-video');
}) {
  const { useVideoPlayer, VideoView } = videoModule;
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.play();
  });

  useEventListener(player, 'playToEnd', () => player.play());

  return (
    <VideoView
      player={player}
      style={[styles.image, mirrored && styles.mirrored]}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  screen: {
    flex: 1,
    backgroundColor: '#000000',
  },
  image: {
    ...StyleSheet.absoluteFill,
  },
  mirrored: {
    transform: [{ scaleX: -1 }],
  },
  captionOverlayWrap: {
    position: 'absolute',
    left: Spacing.four,
    right: Spacing.four,
    top: '45%',
    alignItems: 'center',
  },
  captionOverlayText: {
    color: '#ffffff',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  overlay: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  progressRow: {
    flexDirection: 'row',
    gap: 4,
  },
  progressTrack: {
    flex: 1,
    height: 2.5,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(255,255,255,0.3)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#ffffff',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flex: 1,
  },
  headerText: {
    color: '#ffffff',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  headerSubtext: {
    color: 'rgba(255,255,255,0.7)',
  },
  tapZones: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
  },
  tapZoneLeft: {
    flex: 1,
  },
  tapZoneRight: {
    flex: 2,
  },
  replyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  replyInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    color: '#ffffff',
    fontSize: 14,
  },
  reactorsButton: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: 4,
  },
  reactorsButtonText: {
    color: '#ffffff',
  },
  reactionConfirmWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionConfirmEmoji: {
    // ThemedText's default type sets lineHeight: 24 regardless of the
    // fontSize override here — an emoji glyph rendered at a fontSize
    // taller than its line box gets clipped top/bottom rather than
    // just overflowing visibly, so every emoji-sized override in this
    // file needs its own matching lineHeight, not just a fontSize.
    fontSize: 96,
    lineHeight: 112,
  },
  trayBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  reactionTray: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    backgroundColor: 'rgba(30,30,30,0.95)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    marginBottom: 140,
  },
  reactionTrayButton: {
    padding: 2,
  },
  reactionTrayEmoji: {
    fontSize: 28,
    lineHeight: 34,
  },
  reactionTraySelected: {
    transform: [{ scale: 1.25 }],
  },
  myReactionBadge: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  myReactionBadgeEmoji: {
    fontSize: 18,
    lineHeight: 22,
  },
  reactorsSheet: {
    backgroundColor: '#14171A',
    borderTopLeftRadius: Radius.large,
    borderTopRightRadius: Radius.large,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.four,
    maxHeight: '60%',
    overflow: 'hidden',
    marginTop: 'auto',
  },
  reactorsSheetTitle: {
    color: '#ffffff',
    marginBottom: Spacing.two,
  },
  reactorsLoading: {
    marginVertical: Spacing.four,
  },
  reactorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  reactorName: {
    flex: 1,
    color: '#ffffff',
  },
  reactorEmoji: {
    fontSize: 20,
    lineHeight: 24,
  },
});
