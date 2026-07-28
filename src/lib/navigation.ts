import { router, type Href } from 'expo-router';

// On a cold start directly onto a pushed screen (deep link, dev
// reload restoring mid-stack), that screen is the only entry on the
// navigation stack — router.back() then throws an unhandled GO_BACK.
// Every back button should route through this instead, naming where
// the user would have come from.
export function safeBack(fallback: Href) {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback);
  }
}
