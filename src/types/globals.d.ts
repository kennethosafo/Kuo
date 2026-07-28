/// <reference types="expo/types" />

// Tracked stand-in for the gitignored expo-env.d.ts — Expo generates
// that file locally and instructs you to keep it out of git, but a
// fresh CI checkout then has no expo/types reference at all, and tsc
// fails on the side-effect import of '@/global.css' in
// src/constants/theme.ts (caught by the first GitHub Actions run).
// This file lives in src/ so tsconfig's **/*.ts include picks it up
// in every environment.
