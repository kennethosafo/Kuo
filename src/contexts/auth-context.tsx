import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { supabase } from '@/lib/supabase';
import { registerPushToken, unregisterPushToken } from '@/lib/push';
import { captureException } from '@/lib/sentry';
import type { Profile } from '@/types/database';

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  // Distinct from "profile is null because this is a genuinely new
  // user" — set only when the profile fetch itself failed (network
  // blip, RLS hiccup, etc.). An existing user must never be routed to
  // complete-profile.tsx on account of this: that screen does a plain
  // INSERT, which would fail outright against their real, already-
  // existing row. See RootNavigator in src/app/_layout.tsx.
  profileError: string | null;
  isLoading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Simple last-active-timestamp presence, not true real-time presence
// — no persistent connection, just a periodic bump while the app is
// open, read back through conversations_with_preview elsewhere (see
// 0037_dm_read_receipts_and_presence.sql). 60s cadence: frequent
// enough that "Online" (use-conversation-partner-status.ts's 2min
// threshold) stays accurate through normal use, infrequent enough to
// be negligible write traffic.
const HEARTBEAT_INTERVAL_MS = 60_000;

async function fetchProfile(userId: string): Promise<{ profile: Profile | null; error: string | null }> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();

  if (error) {
    console.error('Failed to load profile', error);
    // Crash reporting: a profile-load failure is otherwise only ever
    // logged locally. No-op when Sentry has no DSN — see lib/sentry.ts.
    captureException(error);
    return { profile: null, error: error.message };
  }
  return { profile: data, error: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // On failure, deliberately does NOT clear `profile` — a transient
  // fetch error must never look identical to "this user has no
  // profile yet" (see the profileError field's own doc comment). Only
  // a genuinely successful fetch is allowed to overwrite it, in
  // either direction.
  async function loadAndApplyProfile(userId: string) {
    const { profile: fetched, error } = await fetchProfile(userId);
    if (error) {
      setProfileError(error);
    } else {
      setProfileError(null);
      setProfile(fetched);
    }
  }

  useEffect(() => {
    let isMounted = true;

    async function loadInitialSession() {
      const {
        data: { session: initialSession },
      } = await supabase.auth.getSession();

      if (!isMounted) return;

      setSession(initialSession);
      if (initialSession) {
        await loadAndApplyProfile(initialSession.user.id);
      }
      setIsLoading(false);
    }

    loadInitialSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!isMounted) return;

      setSession(nextSession);
      if (nextSession) {
        await loadAndApplyProfile(nextSession.user.id);
      } else {
        setProfile(null);
        setProfileError(null);
      }
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) return;

    // Push token registration rides on the session effect: it runs on
    // cold start and on every sign-in, after the profile fetch that
    // gates the signed-in UI. Deliberately fire-and-forget — a push
    // failure (simulator, denied permission, missing APNs key) must
    // never hold up or break auth. registerPushToken no-ops in all of
    // those cases; see src/lib/push.ts.
    registerPushToken(session);

    async function bump() {
      // Piggybacks this same request to also catch a ban issued
      // mid-session — without this, a banned user's local profile
      // stays stale (banned_at still looks null here) until they
      // force-quit and reopen the app, since the suspended-account
      // screen in _layout.tsx only ever checks whatever's already in
      // this context. Worst case this is HEARTBEAT_INTERVAL_MS behind
      // reality, same bounded-delay tradeoff already accepted for
      // presence above.
      const { data } = await supabase
        .from('profiles')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', session!.user.id)
        .select('banned_at, ban_reason')
        .single();

      if (data) {
        setProfile((current) =>
          current && (current.banned_at !== data.banned_at || current.ban_reason !== data.ban_reason)
            ? { ...current, banned_at: data.banned_at, ban_reason: data.ban_reason }
            : current
        );
      }
    }

    bump();
    const interval = setInterval(bump, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [session]);

  async function refreshProfile() {
    if (!session) return;
    await loadAndApplyProfile(session.user.id);
  }

  async function signOut() {
    // Delete this device's push token row first, while the session is
    // still valid for the delete-own RLS — otherwise pushes for this
    // account keep arriving on the device after sign-out.
    await unregisterPushToken();
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider value={{ session, profile, profileError, isLoading, refreshProfile, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
