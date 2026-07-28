import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IMAGE_BLURHASH } from '@/constants/images';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface AvatarProps {
  url?: string | null;
  label: string;
  size?: number;
  spotlight?: boolean;
  fallbackBackgroundColor?: string;
  fallbackTextColor?: string;
}

// Shared everywhere a person's avatar shows up. `url` must already be
// the caller's responsibility to have redacted for anonymity where it
// matters (feed_posts only returns author_avatar_url for non-anonymous
// posts) — this component just renders whatever it's given, it has no
// anonymity awareness of its own.
export function Avatar({ url, label, size = 36, spotlight, fallbackBackgroundColor, fallbackTextColor }: AvatarProps) {
  const theme = useTheme();
  const dimensionStyle = { width: size, height: size, borderRadius: Radius.pill };

  if (url) {
    return (
      <Image
        source={{ uri: url }}
        style={dimensionStyle}
        contentFit="cover"
        placeholder={{ blurhash: IMAGE_BLURHASH }}
        transition={200}
      />
    );
  }

  const backgroundColor = fallbackBackgroundColor ?? (spotlight ? theme.spotlightAccent : theme.surfaceSelected);
  const textColor = fallbackTextColor ?? (spotlight ? theme.accentText : theme.text);

  return (
    <View style={[styles.fallback, dimensionStyle, { backgroundColor }]}>
      <ThemedText type="smallBold" style={{ color: textColor, fontSize: size * 0.4 }}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
