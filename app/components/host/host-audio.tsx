import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { pickPhoneAppDevice } from "~/lib/audio-output";
import { useSpotifyHostPlayer } from "~/lib/spotify-host";
import {
  clearStoredSpotifyToken,
  getStoredSpotifyTokenStatus,
  spotifyTokenChangedEvent,
} from "~/lib/spotify-token";
import { useWakeLock } from "~/lib/use-wake-lock";

const PHONE_APP_DEVICE_KEY = "chronojam:phone-app-device";
const SOUND_CHECK_URI = "spotify:track:6GxhckZeqoWNF9n9XS91HS";
const SOUND_CHECK_MS = 8_000;
const DEVICE_REFRESH_MS = 60_000;
const PHONE_APP_SEARCH_ATTEMPTS = 5;
const PHONE_APP_SEARCH_INTERVAL_MS = 1_500;

export type SoundCheck = "idle" | "starting" | "ok" | "failed";
export type PhoneAppStatus = "idle" | "searching" | "connected" | "not-found";

type HostAudio = ReturnType<typeof useHostAudioState>;

const HostAudioContext = createContext<HostAudio | null>(null);

/**
 * Owns the Spotify player for the whole hosting session. It lives above the lobby and game routes
 * on purpose: iOS only plays audio from a player that already existed when the host tapped, so the
 * player created in the lobby has to be the very same one that plays in the game.
 */
function useHostAudioState() {
  const [token, setToken] = useState("");
  const player = useSpotifyHostPlayer(token);
  const {
    connected,
    initialize,
    isIos,
    isOnWantedDevice,
    pause,
    playTrack: playOnSpotify,
    playbackIssue,
    preferredDeviceId,
    refreshDevices,
    retryFromGesture,
    setPreferredDeviceId,
    unlockFromGesture,
  } = player;

  const [soundCheck, setSoundCheck] = useState<SoundCheck>("idle");
  const [phoneAppStatus, setPhoneAppStatus] = useState<PhoneAppStatus>("idle");
  const [failedRetries, setFailedRetries] = useState(0);
  const usesPhoneApp = phoneAppStatus === "connected" && Boolean(preferredDeviceId);
  const unlockedRef = useRef(false);
  const nowPlayingRef = useRef<"game" | "check" | null>(null);
  const lastTrackRef = useRef<{ uri: string; startMs: number } | null>(null);
  const startedTrackRef = useRef<{ uri: string; startMs: number } | null>(null);
  const awaitingPhoneAppRef = useRef(false);
  const searchingRef = useRef(false);
  const autoInitTokenRef = useRef("");

  useWakeLock();

  useEffect(() => {
    const syncToken = () => {
      const status = getStoredSpotifyTokenStatus(0);
      if (status.expired) {
        clearStoredSpotifyToken();
      }
      setToken(status.missing || status.expired ? "" : status.accessToken);
    };

    syncToken();
    const timer = window.setInterval(syncToken, 20_000);
    window.addEventListener(spotifyTokenChangedEvent, syncToken);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(spotifyTokenChangedEvent, syncToken);
    };
  }, []);

  useEffect(() => {
    const rememberedDevice = window.localStorage.getItem(PHONE_APP_DEVICE_KEY);
    if (rememberedDevice) {
      setPreferredDeviceId(rememberedDevice);
      setPhoneAppStatus("connected");
    }
  }, [setPreferredDeviceId]);

  // Create the player as early as possible so it is ready before the host's first tap.
  useEffect(() => {
    if (!token || connected || autoInitTokenRef.current === token) {
      return;
    }

    autoInitTokenRef.current = token;
    void initialize();
  }, [connected, initialize, token]);

  useEffect(() => {
    if (!token) {
      return;
    }

    void refreshDevices();
    const timer = window.setInterval(() => void refreshDevices(), DEVICE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refreshDevices, token]);

  // Any click on a button unlocks audio, so for most hosts "Start game" is all it takes.
  // "click" matters: iOS does not accept pointerdown or touchstart as permission to play.
  useEffect(() => {
    if (!connected) {
      unlockedRef.current = false;
    }

    const unlock = () => {
      if (!unlockedRef.current) {
        unlockedRef.current = unlockFromGesture();
      }
    };

    document.addEventListener("click", unlock, true);
    document.addEventListener("keydown", unlock, true);
    return () => {
      document.removeEventListener("click", unlock, true);
      document.removeEventListener("keydown", unlock, true);
    };
  }, [connected, unlockFromGesture]);

  useEffect(() => {
    if (playbackIssue === null) {
      setFailedRetries(0);
    }
  }, [playbackIssue]);

  /** Starts a song unless it already plays in the right place: the game's retry loop and a
   *  reconnecting device can both ask for the same one. */
  const startGameTrack = useCallback(
    async (track: { uri: string; startMs: number }) => {
      const started = startedTrackRef.current;
      if (started?.uri === track.uri && started.startMs === track.startMs && isOnWantedDevice()) {
        return true;
      }

      const ok = await playOnSpotify(track.uri, track.startMs);
      if (ok && lastTrackRef.current?.uri === track.uri) {
        startedTrackRef.current = track;
      }
      if (ok && nowPlayingRef.current === null && !usesPhoneApp) {
        // The game was ended while the song was on its way.
        void pause();
      }
      return ok;
    },
    [isOnWantedDevice, pause, playOnSpotify, usesPhoneApp],
  );

  const playTrack = useCallback(
    (uri: string, startMs: number) => {
      const track = { uri, startMs };
      lastTrackRef.current = track;
      nowPlayingRef.current = "game";
      return startGameTrack(track);
    },
    [startGameTrack],
  );

  /** Moves the song that should be playing right now to the newly chosen device. */
  const rerouteGameMusic = useCallback(async () => {
    const track = lastTrackRef.current;
    if (nowPlayingRef.current !== "game" || !track) {
      return;
    }

    // The first call may only have joined a request already on its way to the old device.
    if ((await startGameTrack(track)) && !isOnWantedDevice()) {
      await startGameTrack(track);
    }
  }, [isOnWantedDevice, startGameTrack]);

  /** Stops music left over from a game. The phone app keeps playing, or iOS would suspend it. */
  const stopGameMusic = useCallback(() => {
    if (nowPlayingRef.current !== "game") {
      return;
    }

    nowPlayingRef.current = null;
    lastTrackRef.current = null;
    startedTrackRef.current = null;
    if (!usesPhoneApp) {
      void pause();
    }
  }, [pause, usesPhoneApp]);

  /** Call straight from a click handler. */
  const retryPlayback = useCallback(async () => {
    const track = lastTrackRef.current ?? { uri: SOUND_CHECK_URI, startMs: 0 };
    const ok = await retryFromGesture(track.uri, track.startMs);
    if (ok) {
      startedTrackRef.current = lastTrackRef.current;
    }
    setFailedRetries((current) => (ok ? 0 : current + 1));
    return ok;
  }, [retryFromGesture]);

  /** Call straight from a click handler. */
  const runSoundCheck = useCallback(async () => {
    setSoundCheck("starting");
    if (nowPlayingRef.current === "game" && lastTrackRef.current) {
      // Mid-game the round's own song is the test; another track would spoil the round.
      setSoundCheck((await retryPlayback()) ? "ok" : "failed");
      return;
    }

    nowPlayingRef.current = "check";
    const playing = await retryFromGesture(SOUND_CHECK_URI, 0);
    setSoundCheck(playing ? "ok" : "failed");

    if (playing && !usesPhoneApp) {
      window.setTimeout(() => {
        if (nowPlayingRef.current === "check") {
          nowPlayingRef.current = null;
          void pause();
        }
      }, SOUND_CHECK_MS);
    }
  }, [pause, retryFromGesture, retryPlayback, usesPhoneApp]);

  const findPhoneApp = useCallback(async () => {
    if (searchingRef.current) {
      return;
    }

    searchingRef.current = true;
    setPhoneAppStatus("searching");
    try {
      for (let attempt = 0; attempt < PHONE_APP_SEARCH_ATTEMPTS; attempt += 1) {
        const device = pickPhoneAppDevice(await refreshDevices());
        if (device) {
          window.localStorage.setItem(PHONE_APP_DEVICE_KEY, device.id);
          setPreferredDeviceId(device.id);
          setPhoneAppStatus("connected");
          setSoundCheck("ok");
          void rerouteGameMusic();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, PHONE_APP_SEARCH_INTERVAL_MS));
      }
      setPhoneAppStatus("not-found");
    } finally {
      searchingRef.current = false;
    }
  }, [refreshDevices, rerouteGameMusic, setPreferredDeviceId]);

  const onOpenPhoneApp = useCallback(() => {
    awaitingPhoneAppRef.current = true;
  }, []);

  // Coming back from the Spotify app, or from a locked screen where iOS dropped the connection.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !token) {
        return;
      }

      if (awaitingPhoneAppRef.current) {
        awaitingPhoneAppRef.current = false;
        void findPhoneApp();
      } else if (!connected) {
        void initialize();
      }
    };

    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [connected, findPhoneApp, initialize, token]);

  const selectDevice = useCallback(
    (deviceId: string | null) => {
      window.localStorage.removeItem(PHONE_APP_DEVICE_KEY);
      setPreferredDeviceId(deviceId);
      setPhoneAppStatus("idle");
      setSoundCheck("idle");
      void rerouteGameMusic();
    },
    [rerouteGameMusic, setPreferredDeviceId],
  );

  return useMemo(
    () => ({
      player,
      hasToken: Boolean(token),
      isIos,
      playbackIssue,
      soundCheck,
      phoneAppStatus,
      usesPhoneApp,
      failedRetries,
      playTrack,
      stopGameMusic,
      retryPlayback,
      runSoundCheck,
      findPhoneApp,
      onOpenPhoneApp,
      selectDevice,
    }),
    [
      failedRetries,
      findPhoneApp,
      isIos,
      onOpenPhoneApp,
      phoneAppStatus,
      playTrack,
      playbackIssue,
      player,
      retryPlayback,
      runSoundCheck,
      selectDevice,
      soundCheck,
      stopGameMusic,
      token,
      usesPhoneApp,
    ],
  );
}

export function HostAudioProvider({ children }: { children: ReactNode }) {
  const audio = useHostAudioState();
  return <HostAudioContext.Provider value={audio}>{children}</HostAudioContext.Provider>;
}

export function useHostAudio() {
  const audio = useContext(HostAudioContext);
  if (!audio) {
    throw new Error("useHostAudio must be used inside HostAudioProvider.");
  }
  return audio;
}
