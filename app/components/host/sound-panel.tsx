import { Check, ExternalLink, Loader2, Play, RefreshCw, Smartphone, Volume2 } from "lucide-react";
import { useState } from "react";

import { CatMascot } from "~/components/game/cat-mascot";
import { Equalizer } from "~/components/game/game-layout";
import { useHostAudio } from "~/components/host/host-audio";
import { Button } from "~/components/ui/button";
import { isChronoJamDevice } from "~/lib/audio-output";
import { cn } from "~/lib/utils";

function OpenSpotifyButton({ className }: { className?: string }) {
  const { onOpenPhoneApp } = useHostAudio();
  return (
    <Button asChild variant="success" className={className}>
      <a href="spotify:" onClick={onOpenPhoneApp}>
        <ExternalLink className="h-5 w-5" aria-hidden="true" />
        Open Spotify
      </a>
    </Button>
  );
}

function PhoneAppSteps() {
  return (
    <ol className="list-decimal space-y-1 pl-5 font-medium">
      <li>Open Spotify and press play on any song.</li>
      <li>Come straight back here. ChronoJam takes over from there.</li>
    </ol>
  );
}

/** Where the music comes out, plus a test that proves it can be heard. */
export function SoundPanel() {
  const audio = useHostAudio();
  const { player, isIos, soundCheck, phoneAppStatus, usesPhoneApp } = audio;
  const [phoneAppOpen, setPhoneAppOpen] = useState(false);
  const showPhoneApp = isIos && (phoneAppOpen || usesPhoneApp || phoneAppStatus !== "idle");
  const otherDevices = player.availableDevices.filter((device) => !isChronoJamDevice(device));
  const browserReady = player.ready || Boolean(player.preferredDeviceId);

  return (
    <div className="flex flex-col gap-4">
      {isIos ? (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Play music through">
          {[
            { label: "This page", icon: Volume2, active: !showPhoneApp },
            { label: "Spotify app", icon: Smartphone, active: showPhoneApp },
          ].map(({ label, icon: Icon, active }, index) => (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setPhoneAppOpen(index === 1);
                if (index === 0) {
                  audio.selectDevice(null);
                }
              }}
              className={cn(
                "press flex min-h-12 items-center justify-center gap-2 rounded-2xl border-[3px] border-ink px-3 font-bold",
                active ? "bg-butter" : "bg-white",
              )}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {showPhoneApp ? (
        usesPhoneApp ? (
          <p className="flex items-center gap-2 rounded-2xl bg-mint px-4 py-3 font-bold">
            <Check className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" />
            Connected. Leave Spotify playing until you start.
          </p>
        ) : (
          <>
            <PhoneAppSteps />
            <div className="flex flex-wrap gap-2">
              <OpenSpotifyButton />
              <Button variant="outline" onClick={() => void audio.findPhoneApp()} disabled={phoneAppStatus === "searching"}>
                {phoneAppStatus === "searching" ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-5 w-5" aria-hidden="true" />
                )}
                {phoneAppStatus === "searching" ? "Looking…" : "Find it"}
              </Button>
            </div>
            {phoneAppStatus === "not-found" ? (
              <p role="alert" className="font-semibold text-destructive">
                Spotify isn't showing up. Make sure a song is playing in the app and that it uses the same account.
              </p>
            ) : null}
          </>
        )
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Button
              variant={soundCheck === "ok" ? "success" : "accent"}
              size="lg"
              onClick={() => void audio.runSoundCheck()}
              disabled={!audio.hasToken || !browserReady || soundCheck === "starting"}
            >
              {soundCheck === "starting" || (audio.hasToken && !browserReady) ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : soundCheck === "ok" ? (
                <Check className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
              ) : (
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              )}
              {audio.hasToken && !browserReady ? "Connecting…" : soundCheck === "ok" ? "Sound works" : "Test sound"}
            </Button>
            {soundCheck === "ok" ? <Equalizer className="h-8 w-16" /> : null}
          </div>
          {soundCheck === "failed" ? (
            <p role="alert" className="font-semibold text-destructive">
              {isIos
                ? "Nothing played. Tap the button once more, or switch to the Spotify app."
                : "Nothing played. Try again, or pick another speaker below."}
            </p>
          ) : isIos && soundCheck === "idle" ? (
            <p className="font-medium text-ink-soft">
              Test this before you start. iPhones stay silent until you tap something.
            </p>
          ) : null}
        </>
      )}

      {otherDevices.length > 0 && !showPhoneApp ? (
        <label className="grid gap-1 font-semibold">
          Speaker
          <select
            className="h-12 rounded-2xl border-[3px] border-ink bg-white px-3 text-base font-semibold"
            value={player.preferredDeviceId ?? ""}
            onChange={(event) => audio.selectDevice(event.target.value || null)}
          >
            <option value="">This device</option>
            {otherDevices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name} ({device.type})
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {player.error ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {player.error}
        </p>
      ) : null}

      <details className="text-sm text-ink-soft">
        <summary className="w-fit cursor-pointer font-semibold">Playback log</summary>
        <div className="mt-2 max-h-40 overflow-auto rounded-xl bg-muted p-3 font-mono text-xs leading-5">
          {player.debugMessages.length === 0
            ? "Nothing yet."
            : player.debugMessages.map((line, index) => <p key={`${index}:${line}`}>{line}</p>)}
        </div>
      </details>
    </div>
  );
}

/** Takes over the screen when the room is silent, with the one action that fixes it. */
export function AudioRescue() {
  const audio = useHostAudio();
  const [starting, setStarting] = useState(false);

  if (!audio.playbackIssue) {
    return null;
  }

  const asleep = audio.playbackIssue === "device-asleep";
  const suggestApp = audio.isIos && audio.failedRetries > 0;

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-ink/[0.97] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audio-rescue-title"
    >
      <div className="animate-pop relative flex w-full max-w-sm flex-col items-center gap-5 text-center text-white">
        <CatMascot mood={asleep ? "sleep" : "thinking"} size="lg" />
        {asleep ? (
          <>
            <h2 id="audio-rescue-title" className="font-display text-3xl leading-none">
              Spotify dozed off
            </h2>
            <p className="text-lg font-medium">Open it, press play on any song, then come right back.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <OpenSpotifyButton className="h-14 px-6 text-lg" />
              <Button size="lg" variant="outline" onClick={() => audio.selectDevice(null)}>
                Use this page
              </Button>
            </div>
            {audio.phoneAppStatus === "searching" ? <p className="font-semibold">Looking for Spotify…</p> : null}
            {audio.phoneAppStatus === "not-found" ? (
              <p role="alert" className="font-semibold text-butter">
                Still can't see it. Make sure a song is playing.
              </p>
            ) : null}
          </>
        ) : (
          <>
            <button
              type="button"
              className="group relative grid h-40 w-40 place-items-center"
              disabled={starting}
              onClick={() => {
                // retryPlayback has to start inside this tap, so nothing may be awaited before it.
                const retry = audio.retryPlayback();
                setStarting(true);
                void retry.finally(() => setStarting(false));
              }}
            >
              <span className="animate-ping-ring absolute inset-0 rounded-full bg-butter" aria-hidden="true" />
              <span className="press relative grid h-full w-full place-items-center rounded-full border-4 border-ink bg-butter text-ink shadow-[0_8px_0_#000]">
                {starting ? (
                  <Loader2 className="h-16 w-16 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="ml-2 h-20 w-20 fill-current" aria-hidden="true" />
                )}
              </span>
              <span className="sr-only">Start the music</span>
            </button>
            <h2 id="audio-rescue-title" className="font-display text-3xl leading-none">
              Tap to start the music
            </h2>
            <p className="text-lg font-medium">
              {suggestApp ? "Still quiet? Play through the Spotify app instead." : "Your browser needs a tap before it plays."}
            </p>
            {suggestApp ? (
              <>
                <OpenSpotifyButton className="h-14 px-6 text-lg" />
                <p className="font-medium">Press play on any song there, then come right back.</p>
              </>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
