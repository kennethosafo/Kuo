// expo-audio exposes live metering while recording, but nothing to
// analyze the amplitude shape of an already-recorded file during
// playback — real waveform extraction there would mean decoding and
// running RMS analysis on the audio ourselves, a genuinely heavy lift
// for a chat bubble. This generates a deterministic (seeded by the
// note's own id/url, not random-per-render) bar pattern instead — the
// same practical shortcut most chat apps' "waveform" bubbles actually
// use. It still scrubs and fills correctly; the bar heights just
// aren't derived from the real audio.
export function generateWaveformBars(seed: string, barCount: number): number[] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }

  let state = hash || 1;
  function next(): number {
    // mulberry32
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const bars: number[] = [];
  for (let i = 0; i < barCount; i++) {
    bars.push(0.25 + next() * 0.75);
  }
  return bars;
}
