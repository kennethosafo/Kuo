// Ports src/components/wordmark.tsx from the mobile app: a thin
// geometric sans with a bold, custom-drawn macron over the O — wider/
// thicker than any font's built-in Ō glyph, sized as a positioned bar
// rather than relying on a Unicode character.
//
// Deliberately NOT flexbox (an earlier version used inline-flex and
// rendered "O" stacked above "KU" instead of beside it — confirmed
// live 2026-07-21). Plain text is inline by default with zero
// ambiguity, so "KUO" just flows left-to-right on its own; the bar is
// anchored from the right edge of the whole word (via `right: 0`)
// since O is always the last character, which sidesteps needing to
// measure "KU"'s width at all.
export function Wordmark({ size = 22, color = "#222222" }: { size?: number; color?: string }) {
  const barWidth = size * 0.6;
  const barHeight = Math.max(size * 0.08, 2);
  const barGap = size * 0.14;

  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        whiteSpace: "nowrap",
        fontFamily: "var(--font-sans)",
        fontSize: size,
        lineHeight: 1,
        fontWeight: 300,
        letterSpacing: size * 0.06,
        color,
      }}
    >
      KUO
      <span
        style={{
          position: "absolute",
          right: 0,
          top: -(barGap + barHeight),
          width: barWidth,
          height: barHeight,
          borderRadius: barHeight / 2,
          backgroundColor: color,
        }}
      />
    </span>
  );
}
