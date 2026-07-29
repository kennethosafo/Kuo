import { formatEventDateTime } from '@/lib/format-time';
import type { Event, FeedPost } from '@/types/database';

export function formatPostShareText(post: FeedPost): string {
  const author = post.is_anonymous ? 'an anonymous Kasa' : `a Kasa by ${post.author_display_name}`;
  return `${post.content}\n\n— ${author} on Kuo\nkuo://post/${post.id}`;
}

// The public share page (web/app/events/[id]/page.tsx) is what
// actually makes this link useful to a recipient who doesn't have Kuo
// installed — a bare kuo:// deep link does nothing for them (no app
// registered to catch it, no fallback). Real users open the web page,
// see the event with a real Open Graph preview, and can tap through
// to the app themselves from there if they have it. Falls back to the
// old kuo:// link only if the web URL isn't configured — never send a
// dead custom-scheme link into the world as the primary link once the
// web page exists to replace it.
export function formatEventShareText(event: Event): string {
  const webUrl = process.env.EXPO_PUBLIC_WEB_URL;
  const link = webUrl ? `${webUrl}/events/${event.id}` : `kuo://events/${event.id}`;
  return `${event.title}\n${formatEventDateTime(event.start_time)} · ${event.location}\n\n— via Kuo\n${link}`;
}

// Same web-first rule as formatEventShareText above: the public page
// (web/app/q/[userId]) gives recipients without the app a real OG
// preview and a tap-through into the app; the bare kuo:// link is the
// fallback only when no web URL is configured.
export function formatQaLinkShareText(userId: string, fullName: string): string {
  const webUrl = process.env.EXPO_PUBLIC_WEB_URL;
  const firstName = fullName.trim().split(/\s+/)[0] || 'me';
  const link = webUrl ? `${webUrl}/q/${userId}` : `kuo://ask/${userId}`;
  return `Ask ${firstName} anything, anonymously — on Kuo\n${link}`;
}
