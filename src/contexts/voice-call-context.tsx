import { AudioSession, LiveKitRoom } from '@livekit/react-native';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

import { showToast } from '@/components/ui/toast';
import { joinVoiceChannelRequest, leaveVoiceChannelRequest, requestLiveKitToken } from '@/lib/voice-channels';

type ActiveCall = {
  channelId: string;
  channelName: string | null;
  token: string;
  url: string;
};

type VoiceCallContextValue = {
  activeCall: ActiveCall | null;
  isExpanded: boolean;
  isConnecting: boolean;
  error: string | null;
  // Idempotent: calling this again for the channel you're already in
  // just brings the full-screen UI back (used both for the initial
  // join and for re-opening from the minimized pill). Calling it for
  // a DIFFERENT channel leaves the old one first — a person only has
  // one microphone, so this app never holds two calls at once.
  joinChannel: (channelId: string, channelName: string | null) => void;
  leaveChannel: () => void;
  expand: () => void;
  minimize: () => void;
};

const VoiceCallContext = createContext<VoiceCallContextValue | null>(null);

export function useVoiceCall() {
  const ctx = useContext(VoiceCallContext);
  if (!ctx) throw new Error('useVoiceCall must be used within a VoiceCallProvider');
  return ctx;
}

export function VoiceCallProvider({ children }: { children: ReactNode }) {
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mirrors `activeCall` synchronously (state updates are async, and
  // joinChannel needs to read the CURRENT channel the instant it's
  // called, e.g. when re-tapping the same channel you're already in).
  const activeCallRef = useRef<ActiveCall | null>(null);

  // Guards against a stale async join resolving after a newer one
  // started (rapid channel switching) — only the most recent call's
  // result is allowed to land in state.
  const requestIdRef = useRef(0);

  const joinChannel = useCallback(
    (channelId: string, channelName: string | null) => {
      if (activeCallRef.current?.channelId === channelId) {
        setIsExpanded(true);
        return;
      }

      const requestId = ++requestIdRef.current;
      const isFirstJoin = activeCallRef.current === null;

      activeCallRef.current = null;
      setActiveCall(null);
      setError(null);
      setIsConnecting(true);
      setIsExpanded(true);

      (async () => {
        try {
          // join_voice_channel itself closes any other session this
          // user has open (see 0045_voice_channels.sql) — a person
          // only has one microphone — so switching channels needs no
          // explicit leave call here. The audio session just keeps
          // running across the switch; only starting it fresh on a
          // genuinely first join.
          if (isFirstJoin) await AudioSession.startAudioSession();

          const { error: joinError } = await joinVoiceChannelRequest(channelId);
          if (joinError) throw joinError;
          const result = await requestLiveKitToken(channelId);

          if (requestIdRef.current !== requestId) return;
          const call = { channelId, channelName, token: result.token, url: result.url };
          activeCallRef.current = call;
          setActiveCall(call);
          setIsConnecting(false);
        } catch {
          if (requestIdRef.current !== requestId) return;
          setError("Couldn't join this voice channel. Try again.");
          setIsConnecting(false);
        }
      })();
    },
    []
  );

  const leaveChannel = useCallback(() => {
    const current = activeCallRef.current;
    // Nothing to leave — e.g. LiveKitRoom's onDisconnected firing as a
    // side effect of joinChannel already having cleared the ref while
    // switching to a different channel. Bailing here (rather than
    // still bumping requestIdRef/clearing isExpanded below) keeps that
    // in-flight switch from getting silently cancelled by its own
    // room's teardown event.
    if (!current) return;

    AudioSession.stopAudioSession();
    activeCallRef.current = null;
    requestIdRef.current++;
    setActiveCall(null);
    setIsConnecting(false);
    setError(null);
    setIsExpanded(false);

    // Local teardown above is immediate — the mic/connection must stop
    // the instant the user taps hang up, not wait on a network round
    // trip. This just confirms the server agrees the session ended;
    // if it didn't, other participants may still see this user as
    // "in" the channel, so that's worth surfacing rather than
    // swallowing silently.
    leaveVoiceChannelRequest(current.channelId).then(({ error }) => {
      if (error) {
        showToast({ message: "Couldn't confirm you left the voice channel", tone: 'danger' });
      }
    });
  }, []);

  const expand = useCallback(() => setIsExpanded(true), []);
  const minimize = useCallback(() => setIsExpanded(false), []);

  const value: VoiceCallContextValue = {
    activeCall,
    isExpanded,
    isConnecting,
    error,
    joinChannel,
    leaveChannel,
    expand,
    minimize,
  };

  // LiveKitRoom is ALWAYS mounted here, above the navigator — never
  // conditionally swapped in/out around `children`. Toggling a
  // wrapper component around a subtree makes React treat it as a
  // different tree shape and remounts everything inside, which is
  // exactly what happened when this used to be
  // `{activeCall ? <LiveKitRoom>{children}</LiveKitRoom> : children}`:
  // the instant a call connected, the entire <Stack> (every screen,
  // all navigation history) got torn down and remounted fresh at its
  // initial route — the app "returning to Home" right after joining a
  // channel was that remount, not anything to do with dismissing the
  // voice screen. `connect`/serverUrl/token below are what actually
  // start and stop the call now; the room itself (and everything
  // nested in it) never unmounts.
  return (
    <VoiceCallContext.Provider value={value}>
      <LiveKitRoom
        serverUrl={activeCall?.url}
        token={activeCall?.token}
        connect={!!activeCall}
        audio
        video={false}
        onDisconnected={leaveChannel}>
        {children}
      </LiveKitRoom>
    </VoiceCallContext.Provider>
  );
}
