// Deferred require, same pattern as story/[authorId].tsx's StoryVideo
// for expo-video: expo-haptics is a native module, and the dev build
// currently installed on the simulator predates it being added to the
// app. A static `import * as Haptics from 'expo-haptics'` would throw
// "Cannot find native module 'ExpoHaptics'" at bundle load and take
// the whole app down on fast refresh; this contains the failure to
// "no haptics until the next native rebuild", after which they just
// start working.
type HapticsModule = typeof import('expo-haptics');

let haptics: HapticsModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  haptics = require('expo-haptics');
} catch {
  haptics = null;
}

// Light, tasteful feedback only — engagement actions (like, save,
// vote, react, send) get a light impact; discrete selection changes
// (tab bar, pull-to-refresh trigger) get the selection tick. No
// haptics on scroll, typing, or plain navigation. Fire-and-forget:
// haptics must never block or break the handler they accompany.
export function lightHaptic() {
  if (!haptics) return;
  try {
    void haptics.impactAsync(haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // Native module missing in this build — stay silent.
  }
}

export function selectionHaptic() {
  if (!haptics) return;
  try {
    void haptics.selectionAsync().catch(() => {});
  } catch {
    // Native module missing in this build — stay silent.
  }
}
