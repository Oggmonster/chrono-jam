/**
 * Pure helpers for deciding where the host's music comes out and whether it is really audible.
 * Kept free of React/Spotify SDK types so the rules can be unit tested.
 */

export type ConnectDevice = {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
};

type NavigatorLike = {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
};

/**
 * Every iOS browser (Safari, Chrome, Firefox) runs on WebKit and shares its strict autoplay rules.
 * iPadOS reports itself as a Mac, so touch support is what gives it away.
 */
export function isIosDevice(navigatorLike: NavigatorLike) {
  if (/iPad|iPhone|iPod/.test(navigatorLike.userAgent)) {
    return true;
  }

  return navigatorLike.platform === "MacIntel" && (navigatorLike.maxTouchPoints ?? 0) > 1;
}

export function isChronoJamDevice(device: ConnectDevice) {
  return device.name.toLowerCase().includes("chronojam");
}

/** Finds the Spotify app running on a phone or tablet, preferring one that is already playing. */
export function pickPhoneAppDevice(devices: ConnectDevice[]) {
  const phones = devices.filter((device) => {
    const type = device.type.toLowerCase();
    return !isChronoJamDevice(device) && (type === "smartphone" || type === "tablet");
  });

  return phones.find((device) => device.isActive) ?? phones[0] ?? null;
}

export type PlaybackSample = { paused: boolean; position: number } | null;

/**
 * Spotify answers "204 OK" to a play request even when iOS refuses to start the audio, so the API
 * response proves nothing. Playback counts as audible once the position has moved while unpaused.
 */
export function isPlaybackAudible(previous: PlaybackSample, current: PlaybackSample) {
  if (!previous || !current || previous.paused || current.paused) {
    return false;
  }

  return current.position > previous.position;
}
