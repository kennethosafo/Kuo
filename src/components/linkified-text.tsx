import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Text, type StyleProp, type TextStyle } from 'react-native';

// Finds URLs in plain message text and makes them tappable. Kuo's own
// links route INTERNALLY (a /q/ link opens the ask screen in-app
// rather than bouncing through a browser — reported live 2026-07-29:
// Q&A links received in DMs were dead text), everything else opens in
// the in-app browser.
//
// The trailing-punctuation strip keeps "check kuo.app/q/abc!" from
// swallowing the "!" into the URL.
const URL_RE = /(https?:\/\/[^\s]+|kuo:\/\/[^\s]+)/g;
const TRAILING_JUNK_RE = /[.,!?;:'")\]]+$/;

export function LinkifiedText({
  text,
  style,
  linkStyle,
}: {
  text: string;
  style?: StyleProp<TextStyle>;
  linkStyle?: StyleProp<TextStyle>;
}) {
  const router = useRouter();
  const webUrl = process.env.EXPO_PUBLIC_WEB_URL;

  function handlePress(rawUrl: string) {
    const url = rawUrl.replace(TRAILING_JUNK_RE, '');

    // kuo://ask/<id> or <webUrl>/q/<id> → the in-app ask screen
    const askMatch = url.match(/^kuo:\/\/ask\/([0-9a-fA-F-]{36})\/?$/)
      ?? (webUrl ? url.match(new RegExp(`^${escapeRegex(webUrl)}/q/([0-9a-fA-F-]{36})/?$`)) : null);
    if (askMatch) {
      router.push({ pathname: '/ask/[userId]', params: { userId: askMatch[1] } });
      return;
    }

    // kuo://events/<id> or <webUrl>/events/<id> → the in-app event page
    const eventMatch = url.match(/^kuo:\/\/events\/([0-9a-fA-F-]{36})\/?$/)
      ?? (webUrl ? url.match(new RegExp(`^${escapeRegex(webUrl)}/events/([0-9a-fA-F-]{36})/?$`)) : null);
    if (eventMatch) {
      router.push({ pathname: '/events/[id]', params: { id: eventMatch[1] } });
      return;
    }

    WebBrowser.openBrowserAsync(url).catch(() => {});
  }

  const segments = text.split(URL_RE);
  return (
    <Text style={style}>
      {segments.map((segment, index) =>
        /^(https?:\/\/|kuo:\/\/)/.test(segment) ? (
          <Text
            key={index}
            style={[{ textDecorationLine: 'underline' }, linkStyle]}
            onPress={() => handlePress(segment)}
            accessibilityRole="link"
            accessibilityLabel={segment}>
            {segment}
          </Text>
        ) : (
          <Text key={index}>{segment}</Text>
        )
      )}
    </Text>
  );
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
