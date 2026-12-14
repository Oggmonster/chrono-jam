import { useEffect, useMemo, useRef, useState } from "react";
import type { Route } from "./+types/host-game";
import { Link, useNavigate } from "react-router";
import { ArrowLeft, FastForward, Home, Loader2, RotateCcw, Volume2 } from "lucide-react";

import { CatMascot } from "~/components/game/cat-mascot";
import {
  Equalizer,
  GameCard,
  GameLayout,
  GameTitle,
  RoundSting,
  type Scene,
} from "~/components/game/game-layout";
import { Podium, SetList, Standings } from "~/components/game/standings";
import { AlbumSleeve, VinylTimer } from "~/components/game/vinyl";
import { useHostAudio } from "~/components/host/host-audio";
import { AudioRescue, SoundPanel } from "~/components/host/sound-panel";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { phaseDurations, useRoomState } from "~/lib/game-engine";
import { buildLeaderboard } from "~/lib/leaderboard";

export function meta({}: Route.MetaArgs) {
  return [{ title: "ChronoJam | Host Game" }];
}

const FINAL_STANDINGS_ANTHEM_URI = "spotify:track:6GxhckZeqoWNF9n9XS91HS";
const SPOTIFY_PLAY_RETRY_MS = 5_000;
const HURRY_SECONDS = 10;

export default function HostGame({ params }: Route.ComponentProps) {
  const roomId = params.roomId;
  const navigate = useNavigate();
  const room = useRoomState(roomId, "host");
  const { state, round, remainingMs, controls, synced } = room;
  const { playTrack } = useHostAudio();
  const autoPlayedRef = useRef("");

  const running = state.lifecycle === "running";
  const finished = state.lifecycle === "finished";
  const listening = running && state.phase === "LISTEN";

  // One song to keep playing right now: the round's track, or the anthem once the game is over.
  const target = useMemo(() => {
    if (finished) {
      return { key: `finished:${roomId}:${state.roundIndex}`, uri: FINAL_STANDINGS_ANTHEM_URI, startMs: 0 };
    }
    if (listening) {
      return {
        key: `${state.roundIndex}:${round.id}:${state.phaseStartedAt}`,
        uri: round.spotifyUri,
        startMs: round.startMs,
      };
    }
    return null;
  }, [finished, listening, roomId, round.id, round.spotifyUri, round.startMs, state.phaseStartedAt, state.roundIndex]);

  useEffect(() => {
    if (!target) {
      return;
    }

    let disposed = false;
    let nextAttemptAt = 0;

    const attemptPlay = async () => {
      if (disposed || autoPlayedRef.current === target.key || Date.now() < nextAttemptAt) {
        return;
      }

      const played = await playTrack(target.uri, target.startMs);
      if (disposed) {
        return;
      }
      if (played) {
        autoPlayedRef.current = target.key;
      } else {
        nextAttemptAt = Date.now() + SPOTIFY_PLAY_RETRY_MS;
      }
    };

    void attemptPlay();
    const retryTimer = window.setInterval(() => void attemptPlay(), 1_000);
    return () => {
      disposed = true;
      window.clearInterval(retryTimer);
    };
  }, [playTrack, target]);

  // The game was ended, here or elsewhere. The lobby silences the music.
  useEffect(() => {
    if (synced && !running && !finished) {
      navigate(`/host/lobby/${roomId}`, { replace: true, viewTransition: true });
    }
  }, [finished, navigate, roomId, running, synced]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [state.phase, state.lifecycle]);

  const leaderboard = useMemo(
    () => buildLeaderboard(state.participants, state.scores),
    [state.participants, state.scores],
  );
  const lockedInIds = useMemo(
    () =>
      new Set(
        Object.values(state.guessSubmissions)
          .filter((guess) => guess.roundId === round.id)
          .map((guess) => guess.playerId),
      ),
    [round.id, state.guessSubmissions],
  );
  const gains = useMemo(
    () =>
      Object.fromEntries(
        Object.values(state.roundBreakdowns[round.id]?.players ?? {}).map((player) => [
          player.playerId,
          player.points.total,
        ]),
      ),
    [round.id, state.roundBreakdowns],
  );

  const seconds = Math.ceil(remainingMs / 1000);
  const progress = running ? (remainingMs / phaseDurations[state.phase]) * 100 : 0;
  const urgent = listening && seconds <= HURRY_SECONDS;
  const lockedInCount = leaderboard.filter((entry) => lockedInIds.has(entry.id)).length;
  const isLastRound = state.roundIndex >= state.rounds.length - 1;
  const scene: Scene = finished
    ? "finale"
    : listening
      ? urgent
        ? "hurry"
        : "listen"
      : state.phase === "REVEAL" && running
        ? "reveal"
        : "lobby";

  if (finished) {
    return (
      <GameLayout scene={scene} className="max-w-2xl">
        <AudioRescue />
        <div className="flex flex-col gap-6">
          <GameTitle className="animate-pop pt-2">That's a wrap!</GameTitle>
          <Podium entries={leaderboard} />
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild variant="accent" size="lg">
              <Link to={`/host/lobby/${roomId}`} viewTransition>
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
                Play again
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to="/" viewTransition>
                <Home className="h-5 w-5" aria-hidden="true" />
                Home
              </Link>
            </Button>
          </div>
          <GameCard className="p-5">
            <h2 className="mb-2 font-display text-2xl">Tonight's set list</h2>
            <SetList rounds={state.rounds} />
          </GameCard>
        </div>
      </GameLayout>
    );
  }

  return (
    <GameLayout scene={scene} className="max-w-6xl">
      <AudioRescue />
      {listening ? <RoundSting key={state.roundIndex} round={state.roundIndex + 1} total={state.rounds.length} /> : null}

      <div className="flex flex-col gap-5">
        <header className="flex items-center justify-between gap-3">
          <Badge className="text-base">
            Song {state.roundIndex + 1} of {state.rounds.length}
          </Badge>
          <Badge className="text-base">Room {roomId}</Badge>
        </header>

        <div className="grid items-center gap-6 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
          <section className="flex flex-col items-center gap-4 lg:min-h-[78dvh] lg:justify-center">
            {listening ? (
              <>
                <div className="relative w-[min(78vw,50dvh)] lg:w-[min(42vw,62dvh)]">
                  <VinylTimer progress={progress} seconds={seconds} playing urgent={urgent} className="w-full" />
                  <CatMascot mood={urgent ? "panic" : "groove"} className="absolute -bottom-[4%] -left-[8%] h-[42%]" />
                </div>
                <div className="flex items-center gap-5">
                  <Equalizer bars={7} className={urgent ? "h-12 w-20 text-white" : "h-12 w-20 text-mint"} />
                  <p key={urgent ? seconds : "steady"} className="animate-tick font-display text-7xl leading-none tabular-nums">
                    {seconds}
                  </p>
                  <Equalizer bars={7} className={urgent ? "h-12 w-20 text-white" : "h-12 w-20 text-mint"} />
                </div>
              </>
            ) : (
              <>
                <AlbumSleeve
                  key={round.id}
                  coverUrl={round.coverUrl}
                  title={round.title}
                  cat={Object.values(gains).some((points) => points > 0) ? "celebrate" : "sad"}
                  className="mt-[min(16vw,11dvh)] w-[min(58vw,38dvh)] lg:mt-[min(5vw,8dvh)] lg:w-[min(24vw,38dvh)]"
                />
                <div className="animate-slide-up max-w-xl text-center">
                  <h1 className="text-balance font-display text-4xl leading-[0.95] lg:text-6xl">{round.title}</h1>
                  <p className="mt-2 text-balance text-2xl font-bold">
                    {round.artist}, {round.year}
                  </p>
                </div>
                {state.phase === "INTERMISSION" ? (
                  <p className="text-lg font-bold">
                    {isLastRound ? "Final results" : "Next song"} in{" "}
                    <span key={seconds} className="animate-tick inline-block font-display text-2xl">
                      {seconds}
                    </span>
                  </p>
                ) : null}
              </>
            )}

            <Button variant={listening ? "accent" : "outline"} size="lg" onClick={controls.skipPhase}>
              <FastForward className="h-5 w-5 fill-current" aria-hidden="true" />
              {listening
                ? "Reveal now"
                : state.phase === "REVEAL"
                  ? "Keep going"
                  : isLastRound
                    ? "Show results"
                    : "Next song"}
            </Button>
          </section>

          <section className="flex flex-col gap-5">
            <GameCard className="p-4 lg:p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="font-display text-2xl leading-none">{listening ? "Who knows it?" : "Standings"}</h2>
                {listening && leaderboard.length > 0 ? (
                  <Badge variant={lockedInCount === leaderboard.length ? "success" : "warning"}>
                    {lockedInCount}/{leaderboard.length} locked in
                  </Badge>
                ) : null}
              </div>
              <Standings
                entries={leaderboard}
                lockedInIds={listening ? lockedInIds : undefined}
                gains={listening ? undefined : gains}
              />
            </GameCard>

            <details className="sticker group rounded-3xl">
              <summary className="flex cursor-pointer list-none items-center gap-2 p-4 font-bold [&::-webkit-details-marker]:hidden">
                <Volume2 className="h-5 w-5" aria-hidden="true" />
                Sound
                <CatMascot mood="groove" className="ml-auto h-9" />
              </summary>
              <div className="p-4 pt-0">
                <SoundPanel />
              </div>
            </details>

            <EndGameButton onEnd={controls.endGame} />
          </section>
        </div>
      </div>
    </GameLayout>
  );
}

/** Ends the game for the whole room, so it asks once before doing it. */
function EndGameButton({ onEnd }: { onEnd: () => Promise<boolean> }) {
  const [step, setStep] = useState<"idle" | "confirm" | "ending" | "failed">("idle");

  if (step === "idle") {
    return (
      <Button variant="ghost" className="self-center" onClick={() => setStep("confirm")}>
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        Back to lobby
      </Button>
    );
  }

  const end = async () => {
    setStep("ending");
    // On success the room turns into a lobby and this page follows it.
    if (!(await onEnd())) {
      setStep("failed");
    }
  };

  return (
    <GameCard className="animate-pop flex flex-col gap-3 p-4 text-center" role="alertdialog" aria-label="End the game?">
      <p className="text-balance text-lg font-bold">
        {step === "failed" ? "Couldn't reach the room. Try again?" : "End the game for everyone? Scores are cleared."}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button autoFocus onClick={() => void end()} disabled={step === "ending"}>
          {step === "ending" ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Ending" /> : "End game"}
        </Button>
        <Button variant="outline" onClick={() => setStep("idle")} disabled={step === "ending"}>
          Keep playing
        </Button>
      </div>
    </GameCard>
  );
}
