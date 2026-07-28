import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

interface WordmarkProps {
  size?: number;
  color?: string;
}

// The reference logo is a thin geometric sans with a bold, custom-drawn
// macron over the O — much thicker and wider than any font's built-in
// "Ō" glyph. Rather than rely on the Unicode character, the bar is its
// own absolutely-positioned View sized off the font size, so its
// width/thickness/gap stay under control regardless of which system
// font actually renders the letters.
export function Wordmark({ size = 22, color }: WordmarkProps) {
  const theme = useTheme();
  const tint = color ?? theme.text;
  const barWidth = size * 0.6;
  const barHeight = Math.max(size * 0.08, 2);
  const barGap = size * 0.14;

  const letterStyle = {
    fontSize: size,
    lineHeight: size,
    fontWeight: '300' as const,
    color: tint,
    letterSpacing: size * 0.06,
  };

  return (
    <View style={styles.row}>
      <Text style={letterStyle}>KU</Text>
      <View style={styles.oWrap}>
        <View
          style={[
            styles.macron,
            {
              width: barWidth,
              height: barHeight,
              backgroundColor: tint,
              borderRadius: barHeight / 2,
              top: -(barGap + barHeight),
            },
          ]}
        />
        <Text style={letterStyle}>O</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  oWrap: {
    position: 'relative',
  },
  macron: {
    position: 'absolute',
    alignSelf: 'center',
  },
});
