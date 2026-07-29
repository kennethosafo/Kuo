import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

// Push registration + tap routing. Everything here is
// physical-device-only: Device.isDevice is false on the iOS simulator
// (which can't receive push at all) and on emulators without Play
// services, and in those cases every export silently no-ops — push is
// a nice-to-have layered over the in-app notifications list, never
// something a sign-in or sign-out should fail over.
//
// iOS note: registration code is platform-agnostic and already asks
// for the APNs-backed Expo token; it just won't yield a deliverable
// token until an APNs key is uploaded to the Expo project. The
// expo-notifications config plugin (app.json) wires the entitlement at
// prebuild time, so the day the key exists, iOS starts working with no
// code change.

// Foreground behavior: show a banner (and list entry) instead of
// swallowing the notification silently — Expo's default when no
// handler is set is to show nothing while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function getExpoToken(): Promise<string | null> {
  if (!Device.isDevice) return null;

  const { status: existing } = await Notifications.getPermissionsAsync();
  const status = existing === 'granted' ? existing : (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;

  // getExpoPushTokenAsync needs the EAS project id — without it the
  // call throws, so treat a missing id as "push not configured yet"
  // rather than an error.
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn('Push registration skipped: no EAS projectId configured');
    return null;
  }

  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch (err) {
    // Offline, FCM/APNs not configured yet, etc. — never fatal.
    console.warn('Could not get Expo push token', err);
    return null;
  }
}

// Registers (or refreshes) this device's Expo push token against the
// signed-in account. Called from auth-context after every successful
// profile load, so the row's updated_at doubles as a last-seen. The
// upsert keys on `token` (UNIQUE — see 0097_push_tokens.sql): re-opens
// of the same install update the existing row instead of piling up.
export async function registerPushToken(session: Session): Promise<void> {
  const token = await getExpoToken();
  if (!token) return;

  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const { error } = await supabase.from('push_tokens').upsert(
    { user_id: session.user.id, token, platform, updated_at: new Date().toISOString() },
    { onConflict: 'token' }
  );
  if (error) {
    console.warn('Could not register push token', error);
  }
}

// Sign-out cleanup: drop this device's token row so pushes for the
// signed-out account stop reaching the device (and so a different
// account signing in later can claim the token — see the re-home note
// in 0097_push_tokens.sql). Must be called BEFORE supabase.auth.signOut()
// while the session (and therefore RLS delete-own) is still valid.
export async function unregisterPushToken(): Promise<void> {
  const token = await getExpoToken();
  if (!token) return;
  const { error } = await supabase.from('push_tokens').delete().eq('token', token);
  if (error) {
    console.warn('Could not unregister push token', error);
  }
}

export interface PushRoute {
  pathname: string;
  params?: Record<string, string>;
}

// Maps a push payload's data (composed by the send-push edge function)
// to an in-app destination. Returns null for anything unrecognized —
// a tap on an unknown payload should do nothing, not crash routing.
export function routeForPushData(data: Record<string, unknown>): PushRoute | null {
  if (data.type === 'dm' && typeof data.conversationId === 'string') {
    // The thread screen takes conversationId plus optional other-user
    // display params (it fetches anything missing itself), so a push
    // can deep-link straight into the conversation. If the payload
    // lacks a conversationId we fall through to the inbox below.
    return {
      pathname: '/message/[conversationId]',
      params: {
        conversationId: data.conversationId,
        ...(typeof data.otherUserId === 'string' ? { otherUserId: data.otherUserId } : {}),
        ...(typeof data.otherUserName === 'string' ? { otherUserName: data.otherUserName } : {}),
      },
    };
  }
  if (data.type === 'dm') {
    return { pathname: '/(tabs)/messages' };
  }
  if (typeof data.type === 'string') {
    // Every notifications-table type lands on the in-app list, which
    // already renders the full context for the row.
    return { pathname: '/notifications' };
  }
  return null;
}
