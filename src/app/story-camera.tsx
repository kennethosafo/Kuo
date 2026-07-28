import { Ionicons } from '@expo/vector-icons';
import { CameraType, CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { useEventListener } from 'expo';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/ui/toast';
import { Radius, Spacing } from '@/constants/theme';
import { useStories } from '@/hooks/use-stories';
import { safeBack } from '@/lib/navigation';

// Instagram/Snapchat-standard cap for a Story clip — long enough to
// say something, short enough to stay skimmable at the 5s-per-story
// pace the viewer already advances at (StoryViewerScreen's
// STORY_DURATION_MS). Chose the middle of the 15-30s range rather than
// the top end, on the assumption most Stories here will be quick
// campus moments, not mini-vlogs. Applies identically whether the clip
// was just recorded or picked from the gallery — a Story stays a
// Story regardless of where the file came from.
const MAX_VIDEO_SECONDS = 20;
// How long a press has to be held before it's treated as "recording"
// rather than "tap for a photo" — mirrors the same shutter-button
// convention every mainstream camera app uses.
const HOLD_THRESHOLD_MS = 300;
// CameraView needs to actually apply mode="video" before recordAsync
// works reliably (confirmed as a real, not just theoretical, prop —
// see expo-camera v57 docs); this is a small buffer for that
// reconfiguration to land before recording starts. Only paid on the
// hold path, never on a plain tap-for-photo.
const VIDEO_MODE_SWITCH_MS = 120;
// Kept safely under Storage's 50MiB bucket limit (supabase/config.toml)
// rather than matching it exactly — same reasoning as create-event.tsx's
// identical cap: decimal MB vs binary MiB plus upload overhead means a
// file sitting right at 50MiB could still bounce off the real ceiling
// even after passing this check. A freshly recorded clip never hits
// this (the camera's own bitrate keeps a 20s clip well under it), but a
// gallery-picked video easily could.
const MAX_GALLERY_VIDEO_BYTES = 50 * 1000 * 1000;

type Captured = { uri: string; type: 'image' | 'video'; isFrontCamera: boolean };

export default function StoryCameraScreen() {
  const { addStory } = useStories();
  const [permission, requestPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();

  const cameraRef = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>('back');
  const [mode, setMode] = useState<'picture' | 'video'>('picture');
  const [flashOn, setFlashOn] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const isRecordingRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [captured, setCaptured] = useState<Captured | null>(null);
  const [caption, setCaption] = useState('');
  const [isEditingCaption, setIsEditingCaption] = useState(false);
  const [isPosting, setIsPosting] = useState(false);

  // This screen is a fullScreenModal, and safe-area-context measures
  // the nested SafeAreaProvider's own frame (see _layout.tsx) — inside
  // a modal that frame reads as a ZERO top inset, which left the
  // close/flash buttons jammed under the Dynamic Island where touches
  // get swallowed (reported live 2026-07-28). Fall back to the window
  // metrics captured at app start; the app is portrait-locked
  // (app.json), so those are stable.
  const insets = useSafeAreaInsets();
  const topInset = insets.top > 0 ? insets.top : (initialWindowMetrics?.insets.top ?? 0);
  const bottomInset = insets.bottom > 0 ? insets.bottom : (initialWindowMetrics?.insets.bottom ?? 0);

  const needsPermission = !permission?.granted || !micPermission?.granted;

  function close() {
    safeBack('/');
  }

  async function takePhoto() {
    if (!cameraRef.current) return;
    const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
    if (photo?.uri) setCaptured({ uri: photo.uri, type: 'image', isFrontCamera: facing === 'front' });
  }

  async function startRecording() {
    if (!cameraRef.current) return;
    setMode('video');
    await new Promise((resolve) => setTimeout(resolve, VIDEO_MODE_SWITCH_MS));
    isRecordingRef.current = true;
    setIsRecording(true);
    try {
      const video = await cameraRef.current.recordAsync({ maxDuration: MAX_VIDEO_SECONDS });
      if (video?.uri) setCaptured({ uri: video.uri, type: 'video', isFrontCamera: facing === 'front' });
    } finally {
      isRecordingRef.current = false;
      setIsRecording(false);
      setMode('picture');
    }
  }

  function onShutterPressIn() {
    holdTimerRef.current = setTimeout(startRecording, HOLD_THRESHOLD_MS);
  }

  function onShutterPressOut() {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (isRecordingRef.current) {
      cameraRef.current?.stopRecording();
    } else {
      takePhoto();
    }
  }

  async function pickFromGallery() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showToast({ message: 'Photo library access is needed to post from your gallery', tone: 'danger' });
      return;
    }

    // videoMaxDuration only constrains a fresh recording via the
    // camera, not an existing file picked from the library — so the
    // duration check below (after the fact) is the real enforcement
    // for a gallery pick, not an option on this call.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.7,
    });

    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const type: Captured['type'] = asset.type === 'video' ? 'video' : 'image';

    if (type === 'video' && asset.duration && asset.duration > MAX_VIDEO_SECONDS * 1000) {
      showToast({ message: `Videos must be ${MAX_VIDEO_SECONDS}s or shorter`, tone: 'danger' });
      return;
    }

    // fileSize is sometimes missing (e.g. an iCloud-only asset not yet
    // downloaded locally) — when that happens this just can't catch it
    // here, and the upload itself is the backstop, same caveat as
    // create-event.tsx's identical check.
    if (asset.fileSize && asset.fileSize > MAX_GALLERY_VIDEO_BYTES) {
      showToast({ message: 'That file is too large — try a shorter or lower-resolution video', tone: 'danger' });
      return;
    }

    setCaptured({ uri: asset.uri, type, isFrontCamera: false });
  }

  function handleDiscard() {
    setCaptured(null);
    setCaption('');
    setIsEditingCaption(false);
  }

  async function handlePost() {
    if (!captured || isPosting) return;
    setIsPosting(true);
    const success = await addStory(captured.uri, captured.type, caption, captured.isFrontCamera);
    setIsPosting(false);
    if (success) close();
  }

  if (captured) {
    return (
      <View style={styles.screen}>
        <StatusBar style="light" />
        {captured.type === 'video' ? (
          <LocalVideoPreview uri={captured.uri} mirrored={captured.isFrontCamera} />
        ) : (
          <Image
            source={{ uri: captured.uri }}
            style={[StyleSheet.absoluteFill, captured.isFrontCamera && styles.mirrored]}
            contentFit="cover"
          />
        )}

        {caption.trim() && !isEditingCaption ? (
          <View style={styles.captionOverlayWrap} pointerEvents="none">
            <ThemedText type="heading" style={styles.captionOverlayText}>
              {caption.trim()}
            </ThemedText>
          </View>
        ) : null}

        {isEditingCaption ? (
          // 'position' (not 'padding') deliberately — this shifts just
          // this one absolutely-positioned wrap up and out from under
          // the keyboard on smaller phones, without also padding (and
          // so squashing) the full-bleed camera/media background
          // behind it the way wrapping the whole screen would.
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'position' : undefined}
            style={styles.captionInputWrap}>
            <TextInput
              autoFocus
              value={caption}
              onChangeText={setCaption}
              onBlur={() => setIsEditingCaption(false)}
              onSubmitEditing={() => setIsEditingCaption(false)}
              returnKeyType="done"
              placeholder="Add text"
              placeholderTextColor="rgba(255,255,255,0.6)"
              maxLength={200}
              style={styles.captionInput}
            />
          </KeyboardAvoidingView>
        ) : null}

        <View style={[styles.topBar, { paddingTop: topInset + Spacing.two }]} pointerEvents="box-none">
          <Pressable onPress={handleDiscard} hitSlop={12} style={styles.iconButton}>
            <Ionicons name="close" size={24} color="#ffffff" />
          </Pressable>
          {!isEditingCaption ? (
            <Pressable onPress={() => setIsEditingCaption(true)} hitSlop={12} style={styles.iconButton}>
              <Ionicons name="text" size={22} color="#ffffff" />
            </Pressable>
          ) : null}
        </View>

        <View style={[styles.previewBottomBar, { paddingBottom: bottomInset + Spacing.four }]}>
          <Pressable onPress={handlePost} disabled={isPosting} style={styles.postButton}>
            {isPosting ? (
              <View style={styles.postButtonLoadingRow}>
                <ActivityIndicator color="#14232E" />
                <ThemedText type="smallBold" style={styles.postButtonText}>
                  {captured.type === 'video' ? 'Uploading video…' : 'Uploading…'}
                </ThemedText>
              </View>
            ) : (
              <ThemedText type="smallBold" style={styles.postButtonText}>
                Share to Story
              </ThemedText>
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  if (needsPermission) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <StatusBar style="light" />
        <Ionicons name="camera-outline" size={40} color="#ffffff" />
        <ThemedText type="default" style={styles.permissionText}>
          Kuo needs camera and microphone access to capture Stories.
        </ThemedText>
        <Pressable
          onPress={async () => {
            await requestPermission();
            await requestMicPermission();
          }}
          style={styles.postButton}>
          <ThemedText type="smallBold" style={styles.postButtonText}>
            Grant access
          </ThemedText>
        </Pressable>
        <Pressable onPress={close} hitSlop={12} style={{ marginTop: Spacing.three }}>
          <ThemedText type="default" style={{ color: 'rgba(255,255,255,0.7)' }}>
            Cancel
          </ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} flash={flashOn ? 'on' : 'off'} mode={mode} />

      <View style={[styles.topBar, { paddingTop: topInset + Spacing.two }]} pointerEvents="box-none">
        <Pressable onPress={close} hitSlop={12} style={styles.iconButton}>
          <Ionicons name="close" size={24} color="#ffffff" />
        </Pressable>
        <Pressable onPress={() => setFlashOn((v) => !v)} hitSlop={12} style={styles.iconButton}>
          <Ionicons name={flashOn ? 'flash' : 'flash-off'} size={22} color="#ffffff" />
        </Pressable>
      </View>

      <View style={[styles.captureBottomBar, { paddingBottom: bottomInset + Spacing.four }]} pointerEvents="box-none">
        <Pressable onPress={pickFromGallery} hitSlop={12} style={styles.sideButtonSpacer}>
          <Ionicons name="images-outline" size={26} color="#ffffff" />
        </Pressable>
        <Pressable
          onPressIn={onShutterPressIn}
          onPressOut={onShutterPressOut}
          style={[styles.shutterOuter, isRecording && styles.shutterOuterRecording]}>
          <View style={[styles.shutterInner, isRecording && styles.shutterInnerRecording]} />
        </Pressable>
        <Pressable
          onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
          hitSlop={12}
          style={styles.sideButtonSpacer}>
          <Ionicons name="camera-reverse-outline" size={26} color="#ffffff" />
        </Pressable>
      </View>
    </View>
  );
}

// Mirrors media-viewer.tsx's deferred-require pattern for expo-video —
// this screen only ever plays a just-recorded local file, not a
// remote signed url, but the same native-module-missing risk applies,
// so it gets the same try/catch containment rather than a static
// top-level import.
function LocalVideoPreview({ uri, mirrored }: { uri: string; mirrored: boolean }) {
  let videoModule: typeof import('expo-video') | null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    videoModule = require('expo-video');
  } catch {
    videoModule = null;
  }

  if (!videoModule) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.centered, { backgroundColor: '#000000' }]}>
        <ThemedText type="default" style={styles.permissionText}>
          Video preview isn’t available in this build.
        </ThemedText>
      </View>
    );
  }

  return <LocalVideoPlayer uri={uri} mirrored={mirrored} videoModule={videoModule} />;
}

function LocalVideoPlayer({
  uri,
  mirrored,
  videoModule,
}: {
  uri: string;
  mirrored: boolean;
  videoModule: typeof import('expo-video');
}) {
  const { useVideoPlayer, VideoView } = videoModule;
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });

  useEventListener(player, 'playToEnd', () => player.play());

  return (
    <VideoView
      player={player}
      style={[StyleSheet.absoluteFill, mirrored && styles.mirrored]}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000000',
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.five,
  },
  permissionText: {
    color: '#ffffff',
    textAlign: 'center',
  },
  mirrored: {
    transform: [{ scaleX: -1 }],
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  captureBottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.five,
  },
  sideButtonSpacer: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: Radius.pill,
    borderWidth: 4,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuterRecording: {
    borderColor: '#D97A6C',
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: Radius.pill,
    backgroundColor: '#ffffff',
  },
  shutterInnerRecording: {
    width: 30,
    height: 30,
    borderRadius: Radius.small,
    backgroundColor: '#D97A6C',
  },
  previewBottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  postButton: {
    backgroundColor: '#ffffff',
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postButtonText: {
    color: '#14232E',
  },
  postButtonLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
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
  captionInputWrap: {
    position: 'absolute',
    left: Spacing.four,
    right: Spacing.four,
    top: '45%',
  },
  captionInput: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
