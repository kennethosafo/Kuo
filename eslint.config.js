// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    rules: {
      // react-hooks v7 folded the React Compiler rules into
      // "recommended", both as hard errors. Two of them are
      // structurally incompatible with patterns this codebase uses on
      // purpose everywhere:
      //
      // - immutability: flags every `sharedValue.value = ...` write as
      //   mutating an immutable value. That assignment is Reanimated's
      //   own documented API for updating a shared value — not
      //   accidental mutation of compiler-memoized state — and this
      //   codebase uses it in ~15 places. The compiler has no way to
      //   know Reanimated shared values are exempt from its
      //   immutability assumption, so this is a structural false
      //   positive, not a real defect; downgraded rather than fixed
      //   file-by-file.
      // - set-state-in-effect: flags the standard "load data on mount"
      //   pattern (`useEffect(() => { load() }, [load])`) used by
      //   essentially every data-fetching hook in this codebase. Valid
      //   as a nudge toward a fetching library, but not a runtime
      //   defect worth failing CI over.
      //
      // Kept as warnings rather than fully silenced so real
      // regressions elsewhere are still visible, just not
      // build-blocking.
      'react-hooks/immutability': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      // Same friction, different shape: fires when a useCallback's
      // manual deps are narrower than what the compiler infers (e.g.
      // depending on `profile?.school` instead of the whole `profile`
      // object) — a normal, deliberately-more-precise pattern, not a
      // bug. The compiler safely skips optimizing that one function
      // rather than guessing; downgraded for the same reason as the
      // other two.
      'react-hooks/preserve-manual-memoization': 'warn',
    },
  },
]);
